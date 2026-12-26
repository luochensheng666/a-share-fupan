// 轻量 PWA Service Worker：静态壳秒开缓存，行情/复盘数据网络优先确保始终最新
const CACHE_NAME = 'a-share-fupan-shell-v2';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(['./', './manifest.webmanifest', './icon-192.png', './icon-512.png']))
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
  // 第三方行情/快讯/AI 接口直接走网络，不拦截
  if (url.origin !== self.location.origin) return;

  // 复盘数据 JSON 和 HTML 导航采用“网络优先、离线降级缓存”，避免看到旧一天数据
  const isDataOrNav = req.mode === 'navigate' || url.pathname.includes('/data/');
  if (isDataOrNav) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // JS/CSS/图标等静态资源采用“缓存优先并后台更新”
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
