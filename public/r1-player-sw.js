// R1 Presentation Player Offline Service Worker (strictly scoped)
// Caches ONLY the standalone /play and /presentation/offline shells and immutable
// static assets so previously visited browsers can open and play local `.r1pt`
// files completely offline. Never caches API routes, auth routes, or share links.

const CACHE_NAME = 'r1-r1pt-player-shell-v1';
const PRECACHE_URLS = ['/play', '/presentation/offline', '/logo.png', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((u) =>
            cache.add(new Request(u, { credentials: 'same-origin' })).catch(() => undefined),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))),
      )
      .then(() => self.clients.claim()),
  );
});

function isPlayerRoute(pathname) {
  return (
    pathname === '/play' ||
    pathname.startsWith('/play/') ||
    pathname === '/presentation/offline' ||
    pathname.startsWith('/presentation/offline/')
  );
}

function isStaticShellAsset(pathname) {
  return (
    pathname.startsWith('/_next/static/') ||
    pathname.startsWith('/fonts/') ||
    pathname === '/logo.png' ||
    pathname === '/manifest.webmanifest'
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return;
  if (url.pathname.startsWith('/presentation/share') || url.pathname.startsWith('/s/')) return;

  if (req.mode === 'navigate' && isPlayerRoute(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((c) => c.put(req, copy)));
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((hit) => hit || caches.match('/play') || caches.match('/presentation/offline')),
        ),
    );
    return;
  }

  if (isStaticShellAsset(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((c) => c.put(req, copy)));
          }
          return res;
        });
      }),
    );
  }
});
