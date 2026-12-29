/* Tripo Mobile —— 零依赖 Node 服务
 * 职责：静态托管 H5 + 两个轻量代理接口（只传 JSON / 转发 GLB，不做重转换）
 *
 * 代理约定（前端 proxyBase 可配置，默认 /api/）：
 *   GET {base}detail?id=<36位UUID>      -> 官方详情 JSON
 *   GET {base}glb?url=<CDN GLB 直链>    -> 原样转发 GLB 二进制（可选，CDN 本身允许跨域）
 *   GET {base}health                    -> {"ok":true,"proxy":true}
 *
 * 安全：detail 只接受 UUID 并自行拼接官方固定地址；glb 只放行 Tripo3D 域名；
 *       仅支持 GET / HEAD / OPTIONS，且不跟随上游重定向。
 */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8788);
const HOST = process.env.HOST || '0.0.0.0';
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error('启动失败：PORT 必须是 1-65535 的整数');
  process.exit(1);
}

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const DETAIL_API = 'https://api-cn.tripo3d.com/v2/studio/project/detail/v3/';
const ALLOWED_HOSTS = ['tripo3d.com', 'tripo3d.ai', 'tripo3d.cn'];
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
};

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  // 开发期禁用缓存，避免改完代码后手机浏览器仍用旧的 app.js
  res.setHeader('Cache-Control', 'no-store, max-age=0');
}
function json(res, code, obj) {
  const body = Buffer.from(JSON.stringify(obj));
  cors(res);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length });
  res.end(body);
}
function fail(res, code, msg) { json(res, code, { ok: false, error: msg }); }

function isAllowedHost(hostname) {
  const h = (hostname || '').toLowerCase();
  return ALLOWED_HOSTS.some((d) => h === d || h.endsWith('.' + d));
}

async function handleDetail(res, id) {
  if (!UUID_RE.test(id || '')) return fail(res, 400, '模型 ID 不合法');
  try {
    const r = await fetch(DETAIL_API + id, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
        'Accept': 'application/json',
        'Referer': 'https://studio.tripo3d.com/',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(25000),
    });
    if (!r.ok) return fail(res, 502, `上游返回 HTTP ${r.status}`);
    const text = await r.text();
    let data;
    try { data = JSON.parse(text); } catch { return fail(res, 502, '上游返回内容不是 JSON'); }
    if (!data?.data?.model_url) return fail(res, 404, '该模型未公开、链接失效或需要登录');
    cors(res);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(text);
  } catch (e) {
    fail(res, 502, '请求 Tripo3D 失败：' + (e.message || e));
  }
}

async function handleGlb(res, rawUrl) {
  let u;
  try { u = new URL(rawUrl); } catch { return fail(res, 400, 'url 参数不合法'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return fail(res, 400, '协议不合法');
  if (!isAllowedHost(u.hostname)) return fail(res, 403, '目标域名不在白名单');
  try {
    const r = await fetch(u.toString(), {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://studio.tripo3d.com/' },
      redirect: 'manual',
      signal: AbortSignal.timeout(120000),
    });
    if (!r.ok) return fail(res, 502, `CDN 返回 HTTP ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    cors(res);
    res.writeHead(200, {
      'Content-Type': 'model/gltf-binary',
      'Content-Length': buf.length,
      'Content-Disposition': 'attachment; filename="model.glb"',
    });
    res.end(buf);
  } catch (e) {
    fail(res, 502, '下载失败：' + (e.message || e));
  }
}

function serveStatic(res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return fail(res, 400, '路径不合法'); }
  if (rel === '/' || rel === '') rel = '/index.html';
  const full = path.resolve(ROOT, '.' + rel);
  if (!full.startsWith(ROOT + path.sep) && full !== ROOT) return fail(res, 403, '禁止访问');
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return fail(res, 404, '文件不存在');
    const ext = path.extname(full).toLowerCase();
    cors(res);
    if (ext === '.glb') res.setHeader('Cache-Control', 'public, max-age=86400');
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
    });
    const stream = fs.createReadStream(full);
    stream.on('error', () => {
      if (!res.headersSent) fail(res, 500, '文件读取失败');
      else res.destroy();
    });
    stream.pipe(res);
  });
}

function handleRequest(req, res) {
  if (!ALLOWED_METHODS.has(req.method)) {
    res.setHeader('Allow', 'GET, HEAD, OPTIONS');
    return fail(res, 405, '仅支持 GET / HEAD 请求');
  }
  if (req.method === 'OPTIONS') { cors(res); res.writeHead(204); return res.end(); }
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = u.pathname;

  if (p === '/api/health') return json(res, 200, { ok: true, proxy: true, runtime: 'node' });
  if (p === '/api/detail') return void handleDetail(res, u.searchParams.get('id'));
  if (p === '/api/glb') return void handleGlb(res, u.searchParams.get('url'));
  if (p.startsWith('/api/')) return fail(res, 404, '未知接口');
  serveStatic(res, p);
}

const server = http.createServer((req, res) => {
  try {
    handleRequest(req, res);
  } catch (e) {
    console.error('请求处理异常：', e);
    if (!res.headersSent) fail(res, 400, '请求不合法');
    else res.destroy();
  }
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`启动失败：端口 ${PORT} 已被占用，请通过 PORT 环境变量更换端口`);
  else console.error('启动失败：', e.message || e);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`Tripo Mobile 已启动: http://${HOST}:${PORT}/  (PORT=${PORT})`);
});
