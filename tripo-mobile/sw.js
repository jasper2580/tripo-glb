/* Tripo 随手看 —— Service Worker
 * 策略：
 *   - 应用壳（HTML / JS / CSS / manifest）：网络优先，离线时回退缓存
 *   - 静态资源（vendor / 图标 / demo.glb 等）：缓存优先，首次访问后写入缓存
 *   - 同源 /api/ 接口与第三方请求：不拦截，直接走网络
 * 更新应用版本时请同步递增 CACHE_VERSION。
 */
'use strict';

const CACHE_VERSION = 'v1';
const CACHE_NAME = `tripo-mobile-${CACHE_VERSION}`;

const APP_SHELL = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
];

const VENDOR = [
  './vendor/three.module.js',
  './vendor/controls/OrbitControls.js',
  './vendor/environments/RoomEnvironment.js',
  './vendor/exporters/GLTFExporter.js',
  './vendor/libs/meshopt_decoder.module.js',
  './vendor/loaders/GLTFLoader.js',
  './vendor/utils/BufferGeometryUtils.js',
  './vendor/utils/TextureUtils.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll([...APP_SHELL, ...VENDOR]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('tripo-mobile-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;

  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.origin !== self.location.origin) return;

  const apiPrefix = new URL('./api/', self.registration.scope).pathname;
  if (url.pathname.startsWith(apiPrefix)) return;

  const isNavigation = req.mode === 'navigate';
  const isAppShell = isNavigation || /\.(?:html|js|css|webmanifest)$/i.test(url.pathname);

  if (isAppShell) event.respondWith(networkFirst(req, isNavigation));
  else event.respondWith(cacheFirst(req));
});

async function networkFirst(req, isNavigation) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const res = await fetch(req);
    if (res && res.ok && res.status === 200) {
      cache.put(req, res.clone()).catch(() => { /* 配额不足时忽略 */ });
    }
    return res;
  } catch (err) {
    const cached = await cache.match(req, { ignoreSearch: isNavigation });
    if (cached) return cached;
    if (isNavigation) {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
    }
    throw err;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(req, { ignoreSearch: true });
  if (cached) return cached;
  const res = await fetch(req);
  if (res && res.ok && res.status === 200) {
    cache.put(req, res.clone()).catch(() => { /* 配额不足时忽略 */ });
  }
  return res;
}
