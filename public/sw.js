// 稳健版 PWA Service Worker v3：
// 1. 静态壳与数据统一忽略 query 参数缓存，避免时间戳参数击穿缓存返回 undefined 触发 Failed to fetch
// 2. 数据接口采用网络优先 + 离线缓存降级，永不向 respondWith 返回 undefined
const CACHE_NAME = 'a-share-fupan-shell-v3';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(['./', './manifest.webmanifest', './icon-192.png', './icon-512.png']))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // 第三方实时行情 / 快讯 / AI 接口直接放行，不经 SW 拦截
  if (url.origin !== self.location.origin) return;

  const cleanKey = new Request(url.origin + url.pathname, { method: 'GET' });
  const isDataOrNav = req.mode === 'navigate' || url.pathname.includes('/data/');

  if (isDataOrNav) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(cleanKey, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(cleanKey, { ignoreSearch: true });
          if (cached) return cached;
          return new Response(JSON.stringify({ error: 'network_unavailable' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          });
        })
    );
    return;
  }

  // JS/CSS/图标等静态资源：缓存优先 + 后台刷新，绝不返回 undefined
  event.respondWith(
    caches.match(cleanKey, { ignoreSearch: true }).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(cleanKey, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => cached || new Response('', { status: 503 }));
      return cached || networkFetch;
    })
  );
});
