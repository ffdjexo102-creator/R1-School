// R1 Presentation Player Offline Service Worker (strictly scoped)
// Caches ONLY the standalone /play and /presentation/offline shells and immutable
// static assets (including Next.js /_next/static chunks discovered in the HTML)
// so installed PWAs and previously visited browsers launch completely offline
// on double-click of local `.r1pt` files. Never caches API routes or auth routes.

const CACHE_NAME = 'r1-r1pt-player-shell-v2';
const PRECACHE_URLS = [
  '/play',
  '/presentation/offline',
  '/logo.png',
  '/r1pt-file-icon.png',
  '/icons/r1pt-file-icon-192.png',
  '/icons/r1pt-file-icon-512.png',
  '/icons/r1-app-icon-192.png',
  '/icons/r1-app-icon-512.png',
  '/manifest.webmanifest',
];

function extractNextStaticUrls(html) {
  const urls = new Set();
  const re = /["'](\/_next\/static\/[^"'\s<>)]+)["']/g;
  let match;
  while ((match = re.exec(html)) !== null) {
    urls.add(match[1]);
  }
  return [...urls];
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        const discoveredStatic = new Set();
        await Promise.allSettled(
          PRECACHE_URLS.map(async (u) => {
            try {
              const res = await fetch(new Request(u, { credentials: 'same-origin' }));
              if (!res || !res.ok) return;
              await cache.put(u, res.clone());
              if (u === '/play' || u === '/presentation/offline') {
                const html = await res.text();
                for (const assetUrl of extractNextStaticUrls(html)) {
                  discoveredStatic.add(assetUrl);
                }
              }
            } catch {
              // Individual optional URL failures do not abort SW installation
            }
          }),
        );
        if (discoveredStatic.size > 0) {
          await Promise.allSettled(
            [...discoveredStatic].map((assetUrl) =>
              cache.add(new Request(assetUrl, { credentials: 'same-origin' })).catch(() => undefined),
            ),
          );
        }
      })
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
    pathname.startsWith('/icons/') ||
    pathname === '/logo.png' ||
    pathname === '/r1pt-file-icon.png' ||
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
          caches
            .match(req, { ignoreSearch: true })
            .then((hit) => hit || caches.match('/play') || caches.match('/presentation/offline')),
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
