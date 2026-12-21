/* FLUX ARCADE Service Worker — relative-scope cache so the PWA runs offline. */
const CACHE = 'flux-arcade-v21';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './js/registry.js',
  './js/audio.js',
  './app.js',
  './games/chrono-echo/chrono-echo.css',
  './games/chrono-echo/chrono-echo.js',
  './games/gravity-sling/gravity-sling.css',
  './games/gravity-sling/gravity-sling.js',
  './games/mirror-blade/mirror-blade.css',
  './games/mirror-blade/mirror-blade.js',
  './games/chain-reactor/chain-reactor.css',
  './games/chain-reactor/chain-reactor.js',
  './games/pulse-beat/pulse-beat.css',
  './games/pulse-beat/pulse-beat.js',
  './games/route-architect/route-architect.css',
  './games/route-architect/route-architect.js',
  './games/orbit-pinball/orbit-pinball.css',
  './games/orbit-pinball/orbit-pinball.js',
  './games/laser-optics/laser-optics.css',
  './games/laser-optics/laser-optics.js',
  './games/neon-breaker/neon-breaker.css',
  './games/neon-breaker/neon-breaker.js',
  './games/orb-merge/orb-merge.css',
  './games/orb-merge/orb-merge.js',
  './games/hex-chain/hex-chain.css',
  './games/hex-chain/hex-chain.js',
  './games/beat-matrix/beat-matrix.css',
  './games/beat-matrix/beat-matrix.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Page navigations: network first, fall back to cached shell (offline).
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // Static assets: cache first (ignoring ?v= query strings), then network (and fill cache on the way).
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
