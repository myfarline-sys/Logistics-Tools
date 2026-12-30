const CACHE_PREFIX = 'logtool-mobile-';
const CACHE_NAME = 'logtool-mobile-v7-23';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

// Benarkan cache luar hanya untuk pustaka Excel (SheetJS) supaya mod offline kekal jalan
const ALLOWED_EXTERNAL_CACHE_HOSTS = ['cdn.sheetjs.com'];

function isCacheableResponse(res) {
  return Boolean(
    res &&
    res.ok &&
    res.status === 200 &&
    (res.type === 'basic' || res.type === 'cors')
  );
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          CORE_ASSETS.map((asset) =>
            fetch(new Request(asset, { cache: 'no-cache' }))
              .then((resp) => {
                if (!isCacheableResponse(resp)) throw new Error('Gagal cache: ' + asset);
                return cache.put(asset, resp);
              })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Jangan cache parameter dinamik (_t=...) atau panggilan API luar
  if (url.searchParams.has('_t')) return;

  const isSameOrigin = url.origin === self.location.origin;
  const isAllowedCdn = ALLOWED_EXTERNAL_CACHE_HOSTS.includes(url.hostname);

  if (!isSameOrigin && !isAllowedCdn) return;

  const isHtmlNav =
    isSameOrigin &&
    (req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('/index.html'));

  if (isHtmlNav) {
    // Network-First dengan pengesahan pelayan supaya kemas kini terus dikesan
    e.respondWith(
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
        .then((res) => {
          if (isCacheableResponse(res)) {
            const copy = res.clone();
            e.waitUntil(
              caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {})
            );
          }
          return res;
        })
        .catch(async () => {
          const hit = (await caches.match(req)) || (await caches.match('./index.html')) || (await caches.match('./'));
          return hit || Response.error();
        })
    );
    return;
  }

  // Stale-While-Revalidate untuk ikon, manifest, dan pustaka SheetJS
  e.respondWith(
    caches.match(req).then((cached) => {
      const networkPromise = fetch(req)
        .then((res) => {
          if (isCacheableResponse(res)) {
            const copy = res.clone();
            e.waitUntil(
              caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {})
            );
          }
          return res;
        })
        .catch(() => cached || Response.error());

      if (cached) {
        e.waitUntil(networkPromise.catch(() => {}));
        return cached;
      }
      return networkPromise;
    })
  );
});
