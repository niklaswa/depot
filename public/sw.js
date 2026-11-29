// Service worker: keeps the app shell and logos available without a connection.
// Portfolio data is not handled here, the app stores its last state itself.
const BUILD = '__BUILD__';
const SHELL = 'depot-shell-' + BUILD;
const LOGOS = 'depot-logos-v1';

self.addEventListener('install', event => {
  // Store the page and the build files it references, so the very first visit already works offline.
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    const page = await fetch('/', { cache: 'no-store' });
    const files = [...(await page.clone().text()).matchAll(/["'](\/assets\/[^"']+)["']/g)].map(m => m[1]);
    await cache.put('/', page);
    await cache.addAll(['/manifest.webmanifest', '/icon-192.png', ...new Set(files)]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('depot-shell-') && k !== SHELL).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', event => {
  if (event.data === 'clear-private') event.waitUntil(caches.delete(LOGOS));
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Pages: always try the network first so a new version shows up at once, fall back to the stored shell.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(res => {
        if (res.ok) caches.open(SHELL).then(c => c.put('/', res.clone()));
        return res;
      }).catch(() => caches.match('/', { cacheName: SHELL }).then(r => r ?? Response.error())),
    );
    return;
  }

  // Hashed build files never change, logos rarely do: serve from the cache, fill it on first use.
  const logo = url.pathname.startsWith('/api/logo/') || url.pathname.startsWith('/api/brand/');
  if (url.pathname.startsWith('/assets/') || logo || /\.(png|webmanifest)$/.test(url.pathname)) {
    const name = logo ? LOGOS : SHELL;
    event.respondWith(
      caches.open(name).then(cache => cache.match(req).then(hit => hit ?? fetch(req).then(res => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      }))),
    );
  }
});
