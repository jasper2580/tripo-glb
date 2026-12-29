/* Tripo 随手看 —— 手机端一键 3D 工具
 * 全部依赖内置，模型在浏览器内渲染 / 转换 / 导出，不上传任何文件。
 */
import * as THREE from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { MeshoptDecoder } from './vendor/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from './vendor/environments/RoomEnvironment.js';
import { GLTFExporter } from './vendor/exporters/GLTFExporter.js';

const $ = (id) => document.getElementById(id);
const UUID_RE = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/;
const OFFICIAL = (id) => `https://api-cn.tripo3d.com/v2/studio/project/detail/v3/${id}`;
const DEFAULT_BASE = '/api/';
const LS_BASE = 'tripo_mobile_proxy_base';
const LS_HISTORY = 'tripo_mobile_history';

/* 部分浏览器在隐私模式 / 禁用存储时会抛出异常，统一做容错处理 */
function storageGet(key, fallback = '') {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}
function storageRemove(key) {
  try { localStorage.removeItem(key); } catch { /* 忽略 */ }
}

const PUBLIC_PROXIES = [
  (u) => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
  (u) => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u),
  (u) => 'https://corsproxy.io/?url=' + encodeURIComponent(u),
];

const state = {
  root: null,
  modelUrl: '',
  shareUrl: '',
  name: '示例模型',
  cover: '',
  id: '',
  isDemo: true,
  loading: false,
  lastBlob: null,
  lastFilename: '',
  channel: 'checking',
  base: storageGet(LS_BASE) || DEFAULT_BASE,
};

/* ---------------- 通用工具 ---------------- */
function toast(msg, type = '') {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'toast show ' + type;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.className = 'toast ' + type; }, 3800);
}
function setBadge(kind, text) {
  const el = $('netBadge');
  el.className = 'net-badge ' + kind;
  el.querySelector('span').textContent = text;
}
function showLoading(title, sub = '') {
  $('loading').hidden = false;
  $('loadingTitle').textContent = title;
  $('loadingSub').textContent = sub || '请稍候…';
  $('loadingBar').style.width = '0%';
  $('loadingPct').textContent = '0%';
}
function setProgress(pct, sub) {
  const v = Math.max(0, Math.min(100, pct));
  $('loadingBar').style.width = v + '%';
  $('loadingPct').textContent = Math.round(v) + '%';
  if (sub) $('loadingSub').textContent = sub;
}
function hideLoading() { $('loading').hidden = true; }
function safeName(extra = '') {
  return ((state.name || 'tripo-model') + extra).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 56);
}
function fmtSize(n) {
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
  if (n >= 1024) return Math.round(n / 1024) + ' KB';
  return Math.round(n) + ' B';
}
function fmtNum(n) { return typeof n === 'number' ? n.toLocaleString('zh-CN') : '—'; }

async function fetchWithTimeout(url, ms = 9000, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); }
  finally { clearTimeout(timer); }
}
function parseMaybeJSON(text) {
  try { return JSON.parse(text); } catch { /* 继续 */ }
  const s = text.indexOf('{'), e = text.lastIndexOf('}');
  if (s >= 0 && e > s) {
    try { return JSON.parse(text.slice(s, e + 1)); } catch { /* 继续 */ }
  }
  return null;
}

/* ---------------- 三维场景 ---------------- */
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 200);
camera.position.set(0.6, 0.4, 1.6);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();
const hemi = new THREE.HemisphereLight(0xffffff, 0x25314a, 1.0); scene.add(hemi);
const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(3, 5, 4); scene.add(key);
const fill = new THREE.DirectionalLight(0x9dc4ff, 0.85); fill.position.set(-4, 1.5, 2); scene.add(fill);
const rim = new THREE.DirectionalLight(0x66f0d4, 1.1); rim.position.set(0, 2.5, -4); scene.add(rim);
const BASE_LIGHT = { hemi: hemi.intensity, key: key.intensity, fill: fill.intensity, rim: rim.intensity };
function setLightScale(s) {
  hemi.intensity = BASE_LIGHT.hemi * s;
  key.intensity = BASE_LIGHT.key * s;
  fill.intensity = BASE_LIGHT.fill * s;
  rim.intensity = BASE_LIGHT.rim * s;
}

const grid = new THREE.GridHelper(2, 20, 0x46e0c0, 0x33475e);
grid.material.transparent = true; grid.material.opacity = 0.26;
scene.add(grid);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.7;
controls.screenSpacePanning = true;

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 250));
resize();
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

function frameObject(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const dist = Math.max((maxDim / 2) / Math.tan(camera.fov * Math.PI / 360) * 1.35, 0.02);
  controls.target.copy(center);
  camera.position.set(center.x + dist * 0.40, center.y + dist * 0.28, center.z + dist * 0.88);
  camera.near = Math.max(dist / 500, 0.0005);
  camera.far = dist * 200;
  camera.updateProjectionMatrix();
  controls.minDistance = dist * 0.12;
  controls.maxDistance = dist * 15;
  controls.update();
  grid.position.set(center.x, box.min.y - maxDim * 0.004, center.z);
  grid.scale.setScalar(maxDim * 1.6);
  grid.visible = $('tgGrid').checked;
}

function disposeRoot() {
  if (!state.root) return;
  applyEdges(false);
  scene.remove(state.root);
  state.root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    mats.forEach((m) => { Object.values(m).forEach((v) => { if (v && v.isTexture) v.dispose(); }); m.dispose(); });
  });
  state.root = null;
}
function applyWireframe(on) {
  if (!state.root) return;
  state.root.traverse((o) => {
    if (!o.isMesh) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m) m.wireframe = on; });
  });
}
function applyXRay(on) {
  if (!state.root) return;
  state.root.traverse((o) => {
    if (!o.isMesh) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
      if (!m) return;
      m.transparent = on; m.opacity = on ? 0.42 : 1; m.depthWrite = !on; m.needsUpdate = true;
    });
  });
}
const edgeLines = [];
function applyEdges(on) {
  if (!state.root) return;
  if (on) {
    if (edgeLines.length) return;
    state.root.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const line = new THREE.LineSegments(
        new THREE.EdgesGeometry(o.geometry, 30),
        new THREE.LineBasicMaterial({ color: 0x46e0c0, transparent: true, opacity: 0.55 })
      );
      o.add(line);
      edgeLines.push(line);
    });
  } else {
    edgeLines.forEach((l) => { if (l.parent) l.parent.remove(l); l.geometry.dispose(); l.material.dispose(); });
    edgeLines.length = 0;
  }
}
function setView(dir) {
  if (!state.root) { toast('请先加载模型', 'err'); return; }
  const box = new THREE.Box3().setFromObject(state.root);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const dist = Math.max((maxDim / 2) / Math.tan(camera.fov * Math.PI / 360) * 1.3, 0.02);
  controls.target.copy(center);
  if (dir === 'front') camera.position.set(center.x, center.y, center.z + dist);
  else if (dir === 'side') camera.position.set(center.x + dist, center.y, center.z);
  else if (dir === 'top') camera.position.set(center.x, center.y + dist, center.z + 0.0001);
  else camera.position.set(center.x + dist * 0.40, center.y + dist * 0.28, center.z + dist * 0.88);
  camera.updateProjectionMatrix();
  controls.update();
}
function renderStats(g) {
  $('stV').textContent = fmtNum(g?.v);
  $('stT').textContent = fmtNum(g?.t);
  $('stM').textContent = fmtNum(g?.m);
  $('stX').textContent = fmtNum(g?.tex);
}
function countGeometry(root) {
  let v = 0, t = 0; const mats = new Set(); let tex = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry;
    if (g.attributes.position) v += g.attributes.position.count;
    t += g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0);
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
      if (!m) return; mats.add(m.uuid);
      ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach((k) => { if (m[k]) tex++; });
    });
  });
  return { v, t: Math.round(t), m: mats.size, tex };
}

/* ---------------- 网络通道 ---------------- */
function base() { return state.base || DEFAULT_BASE; }
/* 两种代理风格：
 *   Node  /api/                       -> /api/detail?id=xxx
 *   PHP   proxy.php?action=          -> proxy.php?action=detail&id=xxx
 */
function proxyUrl(action, params) {
  const b = base();
  if (b.includes('action=')) {
    const u = new URL(b, location.href);
    u.searchParams.set('action', action);
    Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
    return u.toString();
  }
  const sep = b.endsWith('/') ? '' : '/';
  const qs = new URLSearchParams(params).toString();
  return b + sep + action + (qs ? '?' + qs : '');
}

async function detectChannel() {
  $('proxyBase').value = state.base === DEFAULT_BASE ? '' : state.base;
  setBadge('', '检测中');
  $('netStatus').textContent = '正在检测可用通道…';
  $('netStatus').className = 'net-status';
  $('sidebarNet').textContent = '网络通道检测中…';
  $('sidebarNet').className = 'sidebar-net';
  try {
    const r = await fetchWithTimeout(proxyUrl('health', {}), 6000, { cache: 'no-store' });
    const ct = r.headers.get('content-type') || '';
    if (r.ok && ct.includes('application/json')) {
      const d = await r.json();
      if (d?.ok) {
        state.channel = 'same-origin';
        const label = d.runtime === 'php' ? 'PHP 代理' : '同源代理';
        setBadge('ok', label);
        $('netStatus').className = 'net-status ok';
        $('netStatus').textContent = `已连接${label}：可直接解析分享链接，速度最快、最稳定。`;
        $('sidebarNet').className = 'sidebar-net ok';
        $('sidebarNet').textContent = `已连接${label} · 解析最快`;
        return;
      }
    }
  } catch (e) { /* 继续 */ }
  state.channel = 'public';
  setBadge('', '公共代理');
  $('netStatus').className = 'net-status';
  $('netStatus').textContent = '未检测到同源代理，将自动尝试直连与公共跨域代理（较慢且依赖第三方）。建议部署随包的 proxy.php 或运行 node server.js。';
  $('sidebarNet').className = 'sidebar-net bad';
  $('sidebarNet').textContent = '公共代理 · 较慢且依赖第三方';
}

async function fetchDetail(id) {
  const errors = [];
  // 1) 同源 / 自定义代理（纯静态托管下会立刻返回非 JSON，开销极小）
  try {
    const r = await fetchWithTimeout(proxyUrl('detail', { id }), 10000);
    const j = parseMaybeJSON(await r.text());
    if (j?.data?.model_url) return { data: j.data, via: 'proxy' };
    if (j?.error) errors.push(j.error);
  } catch (e) { errors.push('同源代理不可用'); }
  // 2) 直连（多数浏览器会被 CORS 拦截）
  try {
    const r = await fetchWithTimeout(OFFICIAL(id), 7000, { headers: { Accept: 'application/json' } });
    const j = parseMaybeJSON(await r.text());
    if (j?.data?.model_url) return { data: j.data, via: 'direct' };
  } catch (e) { errors.push('直连被跨域拦截'); }
  // 3) 公共 CORS 代理
  for (const make of PUBLIC_PROXIES) {
    try {
      const r = await fetchWithTimeout(make(OFFICIAL(id)), 12000);
      const j = parseMaybeJSON(await r.text());
      if (j?.data?.model_url) return { data: j.data, via: 'public' };
    } catch (e) { /* 下一个 */ }
  }
  throw new Error('无法获取模型信息。' + errors.slice(0, 2).join('；') + '。请在「设置」里填入 proxy.php 地址，或用 node server.js 提供服务。');
}

/* ---------------- 输入区收起 / 展开 ---------------- */
function collapseInput() {
  const card = $('inputCard');
  if (card.classList.contains('collapsed')) return;
  card.classList.add('collapsed');
  document.body.classList.add('input-collapsed');
  $('compactName').textContent = state.name || 'Tripo 随手看';
}
function expandInput() {
  const card = $('inputCard');
  if (!card.classList.contains('collapsed')) return;
  card.classList.remove('collapsed');
  document.body.classList.remove('input-collapsed');
  setTimeout(() => { $('shareInput').focus(); }, 320);
}

/* ---------------- 模型加载 ---------------- */
function setModelInfo(name, meta) {
  state.name = name || '未命名模型';
  $('infoFloat').hidden = false;
  $('infoTitle').textContent = state.name;
  $('infoMeta').textContent = meta || '';
  $('compactName').textContent = state.name;
  $('gestureHint').hidden = false;
  $('gestureHint').textContent = '单指旋转 · 双指缩放';
}
function showEmpty() { $('emptyState').hidden = false; }
function hideEmpty() { $('emptyState').hidden = true; }

async function loadGLB(url, opts = {}) {
  if (state.loading) return;
  state.loading = true;
  state.lastBlob = null;
  $('btnGo').disabled = true;
  showLoading('正在加载 3D 模型…', opts.sub || '解码网格与贴图，请稍候');
  try {
    await MeshoptDecoder.ready;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    let gltf;
    try {
      gltf = await new Promise((resolve, reject) => {
        loader.load(url, resolve, (e) => {
          if (e.lengthComputable && e.total) setProgress(Math.round(e.loaded / e.total * 100), `已接收 ${fmtSize(e.loaded)} / ${fmtSize(e.total)}`);
          else if (e.loaded) setProgress(60, `已接收 ${fmtSize(e.loaded)}`);
        }, reject);
      });
    } catch (err) {
      // CDN 失效时回退到同源代理（仅远程模型）
      if (/^https?:/.test(url) && (state.channel === 'same-origin' || state.base !== DEFAULT_BASE)) {
        showLoading('直连失败，改用代理重试…', '正在转发模型文件');
        gltf = await new Promise((resolve, reject) => { loader.load(proxyUrl('glb', { url }), resolve, () => {}, reject); });
      } else throw err;
    }

    disposeRoot();
    state.root = gltf.scene;
    scene.add(state.root);
    applyWireframe($('tgWire').checked);
    applyXRay($('tgXray').checked);
    applyEdges($('tgEdges').checked);
    frameObject(state.root);
    const g = countGeometry(state.root);
    state.modelUrl = url;
    state.isDemo = !!opts.isDemo;
    state.id = opts.id || '';
    state.shareUrl = opts.shareUrl || '';
    state.cover = opts.cover || '';
    setModelInfo(opts.name || state.name, `${fmtNum(g.v)} 顶点 · ${fmtNum(g.t)} 三角面`);
    renderStats(g);
    hideEmpty();
    setProgress(100);
    setTimeout(hideLoading, 200);
    toast('模型已就绪，可旋转查看', 'ok');
  } catch (err) {
    console.error(err);
    hideLoading();
    toast('加载失败：' + (err?.message || err) + '。若链接较旧，请重新粘贴分享链接解析。', 'err');
  } finally {
    state.loading = false;
    $('btnGo').disabled = false;
  }
}

/* ---------------- 解析入口 ---------------- */
async function resolveInput(raw) {
  const text = (raw || '').trim();
  if (!text) { toast('请先粘贴分享链接', 'err'); return; }

  // 直接给 .glb 直链
  if (/^https?:\/\/\S+\.glb(\?\S*)?$/i.test(text)) {
    await loadGLB(text, { name: 'GLB 直链模型', sub: '正在加载远程 GLB' });
    return;
  }
  const m = text.match(UUID_RE);
  if (!m) { toast('没找到模型 ID，请粘贴完整的 Tripo3D 分享链接', 'err'); return; }
  const id = m[0];
  const shareUrl = /^https?:/.test(text) ? text : `https://studio.tripo3d.com/3d-model/${id}`;

  showLoading('正在解析分享链接…', '请求模型详情（只传几 KB 文本）');
  setProgress(15);
  try {
    const { data, via } = await fetchDetail(id);
    setProgress(35, `已取到模型直链（${via === 'proxy' ? '自建代理' : via === 'direct' ? '直连' : '公共代理'}）`);
    const name = data.project_name || 'Tripo3D 模型';
    const cover = Array.isArray(data.cover_image) ? data.cover_image[0] : (data.cover_image || '');
    state.cover = cover;
    state.shareUrl = shareUrl;
    state.id = id;
    addHistory({ id, name, cover, shareUrl, ts: Date.now() });
    await loadGLB(data.model_url, {
      name, id, cover, shareUrl,
      sub: '正在从 CDN 加载模型到你的手机',
    });
    collapseInput();
    toast(`已解析：${name}`, 'ok');
  } catch (err) {
    hideLoading();
    toast(err.message || String(err), 'err');
  }
}

/* ---------------- 下载 / 分享 / 导出 ---------------- */
/* 保存 Blob 到本地。优先文件系统访问 API（有真实保存对话框，沙箱/移动端最稳）；
 * 被环境拦截时降级为锚点下载；均失败时抛错，让调用方给出明确提示。 */
async function saveBlob(blob, filename) {
  const isImage = /\.(png|jpe?g|webp)$/i.test(filename);
  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: isImage ? [{ description: '图片', accept: { 'image/png': ['.png', '.jpg', '.webp'] } }] : undefined,
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return true;
    } catch (e) {
      if (e?.name === 'AbortError') return false; // 用户取消
      // SecurityError / NotAllowedError / 跨域 iframe 受限 -> 回退锚点
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
  return true;
}
async function downloadBlob(blob, filename) {
  try {
    const ok = await saveBlob(blob, filename);
    if (ok) toast(`已生成 ${filename}（${fmtSize(blob.size)}），可用「系统分享」发给其他 App`, 'ok');
  } catch (e) {
    toast('浏览器拦截了自动下载，请改用「系统分享」保存文件', 'err');
  }
}
function rememberBlob(blob, filename) {
  state.lastBlob = blob;
  state.lastFilename = filename;
  downloadBlob(blob, filename);
}

async function exportPlainGLB() {
  if (!state.root) { toast('请先加载模型', 'err'); return; }
  closeSheet();
  showLoading('正在生成通用标准 GLB…', '浏览器内解码 meshopt 与量化，大模型可能需要十几秒');
  setProgress(20);
  await new Promise((r) => setTimeout(r, 80)); // 让遮罩先绘制
  let exportRoot = null;
  try {
    setProgress(35, '正在还原量化法线…');
    exportRoot = dequantizeForExport(state.root);
    const exporter = new GLTFExporter();
    const result = await new Promise((resolve, reject) => {
      exporter.parse(exportRoot, resolve, reject, { binary: true, onlyVisible: true, trs: false });
    });
    setProgress(90, '正在打包文件…');
    const blob = new Blob([result], { type: 'model/gltf-binary' });
    hideLoading();
    rememberBlob(blob, safeName('-通用.glb'));
  } catch (e) {
    hideLoading();
    toast('转换失败：' + (e?.message || e) + '。可改用「轻量 GLB」。', 'err');
  } finally {
    if (exportRoot) exportRoot.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
}

async function exportFastGLB() {
  if (!state.modelUrl) { toast('请先加载模型', 'err'); return; }
  closeSheet();
  showLoading('正在准备轻量 GLB…', '从 CDN 取回模型文件');
  try {
    let r = await fetchWithTimeout(state.modelUrl, 120000);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    let blob = await r.blob();
    if (blob.size < 1024) throw new Error('文件内容异常');
    hideLoading();
    rememberBlob(blob, safeName('-轻量.glb'));
  } catch (e) {
    // 回退同源代理
    try {
      const u = proxyUrl('glb', { url: state.modelUrl });
      const r2 = await fetchWithTimeout(u, 120000);
      const blob = await r2.blob();
      hideLoading();
      rememberBlob(blob, safeName('-轻量.glb'));
    } catch (e2) {
      hideLoading();
      toast('下载失败：' + (e.message || e) + '。直链可能已过期，请重新解析分享链接。', 'err');
    }
  }
}

/* GLTFExporter 会原样保留 normalized 的 BYTE 法线，导致产物仍声明
 * KHR_mesh_quantization。导出前把量化属性还原成 Float32，得到真正的零扩展 GLB。 */
function dequantizeForExport(root) {
  const clone = root.clone(true);
  const MAXV = { Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 65535 };
  clone.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry.clone();
    for (const [name, attr] of Object.entries(g.attributes)) {
      if (!attr.normalized) continue;
      // gltfpack 会把量化属性打包成交错缓冲（InterleavedBufferAttribute），需要分别处理
      const interleaved = !!attr.isInterleavedBufferAttribute;
      const src = interleaved ? attr.data.array : attr.array;
      const max = MAXV[src?.constructor?.name] || 127;
      const itemSize = attr.itemSize;
      const out = new Float32Array(attr.count * itemSize);
      if (interleaved) {
        const stride = attr.data.stride;
        const offset = attr.offset;
        for (let i = 0; i < attr.count; i++) {
          for (let c = 0; c < itemSize; c++) {
            out[i * itemSize + c] = Math.max(src[i * stride + offset + c] / max, -1);
          }
        }
      } else {
        for (let i = 0; i < src.length; i++) out[i] = Math.max(src[i] / max, -1);
      }
      g.setAttribute(name, new THREE.BufferAttribute(out, itemSize, false));
    }
    o.geometry = g;
  });
  return clone;
}

function screenshotPNG() {
  if (!state.root) { toast('请先加载模型', 'err'); return; }
  renderer.render(scene, camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');
  fetch(dataUrl).then((r) => r.blob()).then((blob) => {
    rememberBlob(blob, safeName('-预览.png'));
  }).catch(() => toast('截图失败', 'err'));
}

async function systemShare() {
  const file = state.lastBlob ? new File([state.lastBlob], state.lastFilename || 'model.glb', { type: 'application/octet-stream' }) : null;
  try {
    if (file && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: state.name });
      toast('已调起系统分享', 'ok');
    } else if (navigator.share) {
      await navigator.share({
        title: state.name || 'Tripo 3D 模型',
        text: `${state.name} · GLB 模型`,
        url: state.shareUrl || location.href,
      });
    } else {
      toast('当前浏览器不支持系统分享，已改为下载', 'err');
      if (file) downloadBlob(state.lastBlob, state.lastFilename);
      else exportFastGLB();
    }
  } catch (e) {
    if (e?.name !== 'AbortError') toast('分享未完成：' + (e?.message || e), 'err');
  }
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    toast(label + '已复制', 'ok');
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    toast(ok ? label + '已复制' : '复制失败，请手动长按选择', ok ? 'ok' : 'err');
  }
}

/* ---------------- 历史记录 ---------------- */
function getHistory() {
  try {
    const list = JSON.parse(storageGet(LS_HISTORY, '[]'));
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
function saveHistory(list) {
  storageSet(LS_HISTORY, JSON.stringify(list.slice(0, 12)));
}
function addHistory(item) {
  const list = getHistory().filter((x) => x.id !== item.id);
  list.unshift(item);
  saveHistory(list);
  renderHistory();
}
function renderHistory() {
  const box = $('historyList');
  const list = getHistory();
  if (!list.length) { box.innerHTML = '<p class="empty">还没有记录。解析一个分享链接后会自动保存。</p>'; return; }
  box.innerHTML = '';
  list.forEach((it, i) => {
    const row = document.createElement('div');
    row.className = 'hist-item';
    const thumb = document.createElement(it.cover ? 'img' : 'div');
    if (it.cover) { thumb.src = it.cover; thumb.className = 'hist-thumb'; thumb.loading = 'lazy'; thumb.referrerPolicy = 'no-referrer'; thumb.onerror = () => { thumb.className = 'hist-thumb ph'; thumb.textContent = '◇'; }; }
    else { thumb.className = 'hist-thumb ph'; thumb.textContent = '◇'; }
    const txt = document.createElement('div');
    txt.className = 'hist-txt';
    const b = document.createElement('b'); b.textContent = it.name || it.id;
    const s = document.createElement('span'); s.textContent = new Date(it.ts).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    txt.append(b, s);
    const del = document.createElement('button'); del.type = 'button'; del.className = 'hist-del'; del.textContent = '删除';
    del.addEventListener('click', (e) => { e.stopPropagation(); saveHistory(getHistory().filter((_, j) => j !== i)); renderHistory(); });
    row.append(thumb, txt, del);
    row.addEventListener('click', () => { $('shareInput').value = it.shareUrl || it.id; closeSheet(); resolveInput(it.shareUrl || it.id); });
    box.appendChild(row);
  });
}

/* ---------------- Bottom Sheet ---------------- */
let sheetReturnFocus = null;
function openSheet(pane) {
  if (!$('sheet').classList.contains('open')) sheetReturnFocus = document.activeElement;
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('active', p.dataset.pane === pane));
  document.querySelectorAll('.snav').forEach((t) => t.classList.toggle('active', t.dataset.pane === pane));
  $('sheet').classList.add('open');
  $('sheet').setAttribute('aria-hidden', 'false');
  $('sheetBackdrop').hidden = false;
  requestAnimationFrame(() => {
    $('sheetBackdrop').classList.add('show');
    $('sheet').focus({ preventScroll: true });
  });
  const sc = $('sheet').querySelector('.sheet-scroll');
  if (sc) sc.scrollTop = 0;
}
function closeSheet() {
  const wasOpen = $('sheet').classList.contains('open');
  const restore = sheetReturnFocus;
  sheetReturnFocus = null;
  // 先移走焦点再设置 aria-hidden，避免无障碍树警告
  if (wasOpen && restore && typeof restore.focus === 'function' && document.contains(restore)) {
    restore.focus({ preventScroll: true });
  }
  $('sheet').classList.remove('open');
  $('sheet').setAttribute('aria-hidden', 'true');
  $('sheetBackdrop').classList.remove('show');
  setTimeout(() => { if (!$('sheet').classList.contains('open')) $('sheetBackdrop').hidden = true; }, 280);
}
/* ---------------- 汉堡侧边栏 ---------------- */
function openSidebar() {
  $('btnMenu').classList.add('open');
  $('btnMenu').setAttribute('aria-expanded', 'true');
  $('sidebar').classList.add('open');
  $('sidebar').setAttribute('aria-hidden', 'false');
  $('sidebarBackdrop').hidden = false;
  requestAnimationFrame(() => $('sidebarBackdrop').classList.add('show'));
}
function closeSidebar() {
  // 侧边栏隐藏前把焦点移回菜单按钮，避免焦点残留在 aria-hidden 区域内
  if ($('sidebar').contains(document.activeElement)) $('btnMenu').focus({ preventScroll: true });
  $('btnMenu').classList.remove('open');
  $('btnMenu').setAttribute('aria-expanded', 'false');
  $('sidebar').classList.remove('open');
  $('sidebar').setAttribute('aria-hidden', 'true');
  $('sidebarBackdrop').classList.remove('show');
  setTimeout(() => { if (!$('sidebar').classList.contains('open')) $('sidebarBackdrop').hidden = true; }, 320);
}
$('btnMenu').addEventListener('click', () => {
  if ($('sidebar').classList.contains('open')) closeSidebar(); else openSidebar();
});
$('sidebarBackdrop').addEventListener('click', closeSidebar);
document.querySelectorAll('.snav').forEach((btn) => {
  btn.addEventListener('click', () => {
    const pane = btn.dataset.pane;
    closeSidebar();
    openSheet(pane);
  });
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('sheet').classList.contains('open')) closeSheet();
  else if ($('sidebar').classList.contains('open')) closeSidebar();
});

$('sheetBackdrop').addEventListener('click', closeSheet);
// 上滑手势关闭抽屉：拖动手柄向下超过阈值即关闭（支持触摸与鼠标）
let sheetDragY = 0, sheetDragging = false;
$('sheetHandle').addEventListener('pointerdown', (e) => {
  sheetDragging = true; sheetDragY = e.clientY;
  $('sheetHandle').setPointerCapture?.(e.pointerId);
});
$('sheetHandle').addEventListener('pointerup', (e) => {
  if (!sheetDragging) return;
  sheetDragging = false;
  if (e.clientY - sheetDragY > 34) closeSheet();
});

/* ---------------- 事件绑定 ---------------- */
$('btnGo').addEventListener('click', () => { $('shareInput').blur(); resolveInput($('shareInput').value); });
$('shareInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.target.blur(); resolveInput(e.target.value); } });
$('btnPaste').addEventListener('click', async () => {
  try {
    const t = await navigator.clipboard.readText();
    if (t) {
      $('shareInput').value = t.trim();
      toast('已粘贴，自动解析…', 'ok');
      resolveInput($('shareInput').value);
    } else toast('剪贴板为空', 'err');
  } catch (e) {
    $('shareInput').focus();
    toast('无法自动读取剪贴板，请在输入框内长按粘贴', 'err');
  }
});
// 在输入框内长按/快捷键粘贴时，自动解析，省去手动点「解析」
$('shareInput').addEventListener('paste', () => {
  setTimeout(() => {
    const v = $('shareInput').value.trim();
    if (v) resolveInput(v);
  }, 80);
});
$('btnClear').addEventListener('click', () => { $('shareInput').value = ''; $('shareInput').focus(); });
function loadDemoModel() {
  $('shareInput').value = '';
  loadGLB('./demo.glb', { name: '银白色女神 3D 模型（示例）', isDemo: true, sub: '正在加载内置示例模型' });
}
$('btnCollapse').addEventListener('click', collapseInput);
$('btnExpand').addEventListener('click', expandInput);
$('compactBar').addEventListener('click', (e) => { if (!e.target.closest('.expand-btn')) expandInput(); });
$('btnDemo').addEventListener('click', loadDemoModel);
$('btnEmptyDemo').addEventListener('click', loadDemoModel);

$('tgRotate').addEventListener('change', (e) => { controls.autoRotate = e.target.checked; });
$('tgWire').addEventListener('change', (e) => applyWireframe(e.target.checked));
$('tgGrid').addEventListener('change', (e) => { grid.visible = e.target.checked; });
$('tgXray').addEventListener('change', (e) => applyXRay(e.target.checked));
$('tgEdges').addEventListener('change', (e) => applyEdges(e.target.checked));
$('rgExposure').addEventListener('input', (e) => {
  renderer.toneMappingExposure = parseFloat(e.target.value);
  $('expVal').textContent = parseFloat(e.target.value).toFixed(2);
});
$('rgLight').addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  setLightScale(v);
  $('lightVal').textContent = v.toFixed(1);
});
$('rgSpeed').addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  controls.autoRotateSpeed = v;
  $('spdVal').textContent = v.toFixed(2);
});
document.querySelectorAll('#viewSeg button').forEach((b) => {
  b.addEventListener('click', () => {
    setView(b.dataset.view);
    document.querySelectorAll('#viewSeg button').forEach((x) => x.classList.toggle('active', x === b));
  });
});
document.querySelectorAll('#bgSeg button').forEach((b) => {
  b.addEventListener('click', () => {
    $('stage').className = 'stage bg-' + b.dataset.bg;
    document.querySelectorAll('#bgSeg button').forEach((x) => x.classList.toggle('active', x === b));
  });
});

$('btnExportPlain').addEventListener('click', exportPlainGLB);
$('btnExportFast').addEventListener('click', exportFastGLB);
$('btnShot').addEventListener('click', screenshotPNG);
$('btnShare').addEventListener('click', systemShare);
$('btnCopyUrl').addEventListener('click', () => {
  if (!state.modelUrl) { toast('请先加载模型', 'err'); return; }
  copyText(state.modelUrl.startsWith('http') ? state.modelUrl : new URL(state.modelUrl, location.href).href, '模型直链');
});
$('btnCopyShare').addEventListener('click', () => {
  if (!state.shareUrl) { toast('当前是内置示例，没有分享链接', 'err'); return; }
  copyText(state.shareUrl, '分享链接');
});
$('btnClearHistory').addEventListener('click', () => { saveHistory([]); renderHistory(); toast('历史已清空', 'ok'); });

$('btnTestProxy').addEventListener('click', async () => {
  state.base = $('proxyBase').value.trim() || DEFAULT_BASE;
  storageSet(LS_BASE, state.base === DEFAULT_BASE ? '' : state.base);
  toast('正在测试通道…');
  await detectChannel();
});
$('btnResetProxy').addEventListener('click', async () => {
  state.base = DEFAULT_BASE;
  storageRemove(LS_BASE);
  $('proxyBase').value = '';
  await detectChannel();
  toast('已恢复默认', 'ok');
});

/* ---------------- 启动 ---------------- */
(async function boot() {
  renderHistory();
  // 支持从其他 App 通过 ?url= / ?share= 直接带链接进来（可做成分享快捷方式）
  const q = new URLSearchParams(location.search);
  const passed = q.get('url') || q.get('share');
  if (passed) {
    $('shareInput').value = passed;
    await detectChannel();
    resolveInput(passed);
  } else {
    // 进入页面不自动加载模型：停留在空状态引导，等用户主动操作
    showEmpty();
    detectChannel();
  }
})();

/* ---------------- PWA ---------------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // 仅在 HTTPS 或 localhost 下生效；局域网 HTTP 访问时注册失败会被静默忽略
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service Worker 注册失败：', err);
    });
  });
}
