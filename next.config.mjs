/*******************************************************************
 * @type {import('next').NextConfig}
 ********************************************************************/

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const hostedDecks = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'src/lib/presentations/hosted-decks.json'), 'utf8'),
);

// Baseline Content-Security-Policy. Next.js hydration needs inline scripts
// and CSS-in-JS needs inline styles, so 'unsafe-inline' is required here
// (there are no user-controlled script/style sinks in the app — see
// R1_SECURITY_AUDIT.md §7 — and no external script hosts). Everything else
// is locked to self/same-origin. A nonce+strict-dynamic policy would
// require force-dynamic rendering of every route; that trade-off is noted
// in the audit as a follow-up.
//
// Development-only relaxation: Next.js React Refresh compiles its runtime
// with new Function()/eval in dev, so 'unsafe-eval' is appended to script-src
// ONLY when NODE_ENV === 'development'. Production builds emit the strict
// baseline above unchanged (no unsafe-eval ever ships).
// WebAssembly (Rapier physics in the Destruction Lab) compiles WASM modules
// at runtime. Browsers gate that behind script-src 'wasm-unsafe-eval' —
// WITHOUT it, production silently refuses to initialise WASM while dev works
// (dev ships 'unsafe-eval', which also covers WASM). This token allows ONLY
// WASM compilation, never string eval; it is the narrowest possible fix and
// is required in both environments.
const scriptSrc = process.env.NODE_ENV === 'development'
  ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://cdn.jsdelivr.net"
  : "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net";

const contentSecurityPolicy = [
  "default-src 'self'",
  scriptSrc,
  "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  "img-src 'self' data: blob: https://images.unsplash.com https://firebasestorage.googleapis.com https://lh3.googleusercontent.com https://lh4.googleusercontent.com https://lh5.googleusercontent.com https://lh6.googleusercontent.com https://*.supabase.co https://phet.colorado.edu https://phet-direct.colorado.edu",
  "font-src 'self' data:",
  "media-src 'self' blob: https://*.supabase.co",
  // Workers: RStudio code views use blob: workers for syntax highlighting.
  // Keep blob: allowed so editor workers are not blocked in some browsers.
  "worker-src 'self' blob:",
  // Supabase REST + Realtime, Firebase storage.
  "connect-src 'self' https://cdn.jsdelivr.net https://pdioqpxvgiotuhkvbchj.supabase.co wss://pdioqpxvgiotuhkvbchj.supabase.co https://firebasestorage.googleapis.com https://phet.colorado.edu https://phet-direct.colorado.edu",
  // PhET simulations: primary HTML5 are same-origin under /phet/sims/,
  // prototype/cheerpj simulations are served from phet.colorado.edu (and phet-direct).
  // RStudio is rendered natively same-origin. Allow all trusted PhET origins.
  "frame-src 'self' https://phet.colorado.edu https://phet-direct.colorado.edu https://www.youtube.com https://www.youtube-nocookie.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

// PhET HTML5 builds are self-contained third-party bundles (University of Colorado Boulder, CC BY 4.0)
// whose runtime uses Function()/eval shims, data:audio/data:font URIs, and blob: workers.
// Isolate those allowances strictly to static /phet/sims/* documents so app pages keep the strict CSP.
const phetSimContentSecurityPolicy = [
  "default-src 'self' data: blob:",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline' data: blob:",
  "img-src 'self' data: blob: https://phet.colorado.edu",
  "font-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "connect-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join('; ');

// Dedicated offline `.r1pt` player route: zero external CDN hosts, zero third-party
// image/font/frame origins; production builds enforce `connect-src 'none'`.
const offlinePlayerScriptSrc =
  process.env.NODE_ENV === 'development'
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : "script-src 'self' 'unsafe-inline'";
const offlinePlayerConnectSrc =
  process.env.NODE_ENV === 'development'
    ? "connect-src 'self' ws:"
    : "connect-src 'none'";
const offlinePlayerContentSecurityPolicy = [
  "default-src 'self'",
  offlinePlayerScriptSrc,
  "style-src 'self' 'unsafe-inline' data: blob:",
  "img-src 'self' data: blob:",
  "font-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "worker-src 'self' blob:",
  offlinePlayerConnectSrc,
  "frame-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join('; ');

// Hosted interactive 3D presentation decks: strictly scoped to the shared
// deck URL and local self-hosted /hosted-presentations/* assets so verbatim
// Three.js, GSAP, and fonts run 100% offline with zero external CDN fetches.
const hostedPresentationContentSecurityPolicy = [
  "default-src 'self' data: blob:",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline' data: blob:",
  "img-src 'self' data: blob:",
  "font-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "connect-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  // HTTPS-only once served over TLS (ignored by browsers over plain http,
  // so localhost dev is unaffected).
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // The app is never embedded in another origin; 'SAMEORIGIN' keeps it
  // frameable by itself (PhET viewport uses same-origin iframes only).
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
];

// ── Build-directory isolation (fix for `Cannot find module './1682.js') ──
// Root cause: `next dev` and `next build`/`next start` shared the same
// `.next` directory. Dev writes unhashed chunks + `static/development`
// (no BUILD_ID); prod writes hashed chunks + BUILD_ID +
// `server/webpack-runtime.js` with content-hashed chunk references.
// Any overlap (dev running while a prod build runs, or vice versa)
// leaves a hybrid `.next` where `webpack-runtime.js` references chunk
// files that were deleted/never flushed → `Cannot find module './1682.js'`
// at `pages/_document` collect time.
// Fix: dev and prod use different directories. `next dev` (NODE_ENV
// development) uses `.next-dev`; `next build`/`next start` (NODE_ENV
// production) use `.next`. R1_DIST_DIR overrides both when set
// (used by scripts/tests to pin a directory explicitly).
const distDir =
  process.env.R1_DIST_DIR || (process.env.NODE_ENV === 'development' ? '.next-dev' : '.next');

const nextConfig = {
  // Desktop standalone output (opted in only by desktop packaging builds so web
  // and Cloudflare OpenNext builds remain byte-identical).
  ...(process.env.R1_STANDALONE === '1' ? { output: 'standalone' } : {}),
  // Remove the framework identity leak (ME-19).
  distDir,
  serverExternalPackages: ['pdf-parse', 'pdfjs-dist', '@napi-rs/canvas'],
  transpilePackages: [
    '@r1/contracts',
    '@r1/security',
    '@r1/packager',
    '@r1/player',
    '@r1/web-play',
  ],
  webpack(config) {
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      '@r1/contracts': path.join(__dirname, 'r1-presentation-engine/packages/contracts/src/index.ts'),
      '@r1/security/svg-sanitizer': path.join(__dirname, 'r1-presentation-engine/packages/security/src/svg-sanitizer.ts'),
      '@r1/security/csp': path.join(__dirname, 'r1-presentation-engine/packages/security/src/csp.ts'),
      '@r1/security/zip-guard': path.join(__dirname, 'r1-presentation-engine/packages/security/src/zip-guard.ts'),
      '@r1/security': path.join(__dirname, 'r1-presentation-engine/packages/security/src/index.ts'),
      '@r1/packager/migrator': path.join(__dirname, 'r1-presentation-engine/packages/packager/src/migrator.ts'),
      '@r1/packager': path.join(__dirname, 'r1-presentation-engine/packages/packager/src/index.ts'),
      '@r1/player': path.join(__dirname, 'r1-presentation-engine/packages/player/src/index.ts'),
      '@r1/web-play': path.join(__dirname, 'r1-presentation-engine/apps/web-play/src/index.ts'),
    };
    return config;
  },
  turbopack: {
    root: __dirname,
  },
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
      // Token-scoped presentation responses must never be cached by a shared
      // cache or a browser: the response body is the presentation behind a
      // capability URL, and it changes the moment the owner revokes or
      // rotates the link.
      {
        source: '/presentation/share/:path*',
        headers: [{ key: 'Cache-Control', value: 'private, no-store, max-age=0, must-revalidate' }],
      },
      {
        source: '/s/:path*',
        headers: [{ key: 'Cache-Control', value: 'private, no-store, max-age=0, must-revalidate' }],
      },
      {
        source: '/api/shared/:path*',
        headers: [{ key: 'Cache-Control', value: 'private, no-store, max-age=0, must-revalidate' }],
      },
      {
        source: '/presentation/offline',
        headers: [
          { key: 'Content-Security-Policy', value: offlinePlayerContentSecurityPolicy },
          { key: 'Cache-Control', value: 'private, no-cache, must-revalidate' },
        ],
      },
      {
        source: '/presentation/offline/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: offlinePlayerContentSecurityPolicy },
          { key: 'Cache-Control', value: 'private, no-cache, must-revalidate' },
        ],
      },
      {
        source: '/play',
        headers: [
          { key: 'Content-Security-Policy', value: offlinePlayerContentSecurityPolicy },
          { key: 'Cache-Control', value: 'private, no-cache, must-revalidate' },
        ],
      },
      {
        source: '/play/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: offlinePlayerContentSecurityPolicy },
          { key: 'Cache-Control', value: 'private, no-cache, must-revalidate' },
        ],
      },
      {
        source: '/r1-player-sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/phet/sims/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: phetSimContentSecurityPolicy },
          { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
        ],
      },
      ...hostedDecks.map((deck) => ({
        source: `/presentation/share/${deck.token}`,
        headers: [
          { key: 'Content-Security-Policy', value: hostedPresentationContentSecurityPolicy },
          { key: 'Cache-Control', value: 'private, no-store, max-age=0, must-revalidate' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      })),
      {
        source: '/hosted-presentations/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: hostedPresentationContentSecurityPolicy },
          { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: hostedDecks.map((deck) => ({
        source: `/presentation/share/${deck.token}`,
        destination: deck.shareHtmlPath,
      })),
    };
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'firebasestorage.googleapis.com',
      },
      // Google OAuth avatar CDN (Google profile pictures).
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'lh4.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'lh5.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'lh6.googleusercontent.com',
      },
      // Supabase storage (managed avatars bucket).
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
    ],
  },
  // P2 F-13: /progress is the product name, /gamification is the file route (keep canonical, add alias)
  // Retired products redirect to their replacement: /studio → /ai-tutor (Work Mode).
  async redirects() {
    return [
      {
        source: '/studio',
        destination: '/ai-tutor?mode=work',
        permanent: false,
      },
      {
        source: '/studio/:path*',
        destination: '/ai-tutor?mode=work',
        permanent: false,
      },
      {
        source: '/progress',
        destination: '/gamification',
        permanent: false,
      },
      {
        source: '/progress/:path*',
        destination: '/gamification/:path*',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
