// R1 Presentation Player Offline Service Worker (strictly scoped)
// Caches ONLY the standalone /play and /presentation/offline shells, bundled
// SIL OFL 1.1 WOFF2 fonts, and immutable static assets (including Next.js
// /_next/static chunks discovered in the HTML) so browsers launch completely
// offline after the first visit. Never caches API routes, auth routes, or
// sensitive share-link responses.

const CACHE_PREFIX = 'r1-r1pt-player-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v4`;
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
  '/fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-arabic-400-normal.woff2',
  '/fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-arabic-600-normal.woff2',
  '/fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-arabic-700-normal.woff2',
  '/fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-latin-400-normal.woff2',
  '/fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-latin-700-normal.woff2',
  '/fonts/inter/inter-latin-400-normal.woff2',
  '/fonts/inter/inter-latin-600-normal.woff2',
  '/fonts/inter/inter-latin-700-normal.woff2',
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

function isSafeToCacheResponse(req, res, options) {
  if (!res || !res.ok || res.type !== 'basic') return false;
  if (req && req.headers && req.headers.has('authorization')) return false;
  if (res.headers.has('set-cookie')) return false;
  const cacheControl = (res.headers.get('cache-control') || '').toLowerCase();
  if (cacheControl.includes('no-store')) return false;
  if (!(options && options.allowPrivateShell) && cacheControl.includes('private')) return false;
  return true;
}

async function cachePlayerHtmlAndStaticChunks(cache, reqOrUrl, res) {
  if (!isSafeToCacheResponse(reqOrUrl, res, { allowPrivateShell: true })) return;
  const copyForStore = res.clone();
  const copyForParse = res.clone();
  await cache.put(reqOrUrl, copyForStore);

  let html = '';
  try {
    html = await copyForParse.text();
  } catch {
    return;
  }
  const chunkUrls = extractNextStaticUrls(html);
  if (chunkUrls.length === 0) return;

  await Promise.allSettled(
    chunkUrls.map(async (assetUrl) => {
      try {
        const existing = await cache.match(assetUrl);
        if (existing) return;
        const assetReq = new Request(assetUrl, { credentials: 'same-origin' });
        const assetRes = await fetch(assetReq);
        if (isSafeToCacheResponse(assetReq, assetRes)) {
          await cache.put(assetUrl, assetRes);
        }
      } catch {
        // Ignore individual optional chunk fetch errors
      }
    }),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        await Promise.allSettled(
          PRECACHE_URLS.map(async (u) => {
            try {
              const isShell = u === '/play' || u === '/presentation/offline';
              const req = new Request(u, {
                cache: 'reload',
                credentials: isShell ? 'omit' : 'same-origin',
              });
              const res = await fetch(req);
              if (isShell) {
                await cachePlayerHtmlAndStaticChunks(cache, u, res);
              } else if (isSafeToCacheResponse(req, res)) {
                await cache.put(u, res);
              }
            } catch {
              // Individual optional URL failures do not abort SW installation
            }
          }),
        );
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((n) => n.startsWith(CACHE_PREFIX) && n !== CACHE_NAME)
            .map((n) => caches.delete(n)),
        ),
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
  if (req.headers && req.headers.has('authorization')) return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return;
  if (url.pathname.startsWith('/presentation/share') || url.pathname.startsWith('/s/')) return;
  if (url.pathname.startsWith('/_next/data/')) return;

  if (req.mode === 'navigate' && isPlayerRoute(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (isSafeToCacheResponse(req, res, { allowPrivateShell: true })) {
            const copy = res.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then((c) => cachePlayerHtmlAndStaticChunks(c, req, copy)),
            );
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
          if (isSafeToCacheResponse(req, res)) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((c) => c.put(req, copy)));
          }
          return res;
        });
      }),
    );
  }
});
