/*******************************************************************
 * @type {import('next').NextConfig}
 ********************************************************************/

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
const scriptSrc = process.env.NODE_ENV === 'development'
  ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net"
  : "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net";

const contentSecurityPolicy = [
  "default-src 'self'",
  scriptSrc,
  "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  "img-src 'self' data: blob: https://images.unsplash.com https://firebasestorage.googleapis.com https://lh3.googleusercontent.com https://lh4.googleusercontent.com https://lh5.googleusercontent.com https://lh6.googleusercontent.com https://*.supabase.co https://phet.colorado.edu https://phet-direct.colorado.edu",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  // Workers: Theia (Monaco) uses blob: workers for language services. Outer page
  // allows them; the iframe's own CSP is served by Theia. Without this, the
  // proxied Theia iframe would be blocked from spawning workers in some browsers.
  "worker-src 'self' blob:",
  // Supabase REST + Realtime, Firebase storage. R1 Studio Theia is served
  // same-origin via /api/studio/theia-proxy (HTTP) and /api/studio/theia-proxy/terminal (WS)
  // — no direct browser access to the internal Theia port is required.
  // R1 Studio workbench dev assets (Monaco, xterm) are served from cdn.jsdelivr.net via the same-origin proxy.
  "connect-src 'self' https://cdn.jsdelivr.net https://pdioqpxvgiotuhkvbchj.supabase.co wss://pdioqpxvgiotuhkvbchj.supabase.co https://firebasestorage.googleapis.com https://phet.colorado.edu https://phet-direct.colorado.edu",
  // PhET simulations: primary HTML5 are same-origin under /phet/sims/,
  // prototype/cheerpj simulations are served from phet.colorado.edu (and phet-direct).
  // R1 Studio (Theia) is same-origin via proxy. Allow all trusted PhET origins.
  "frame-src 'self' https://phet.colorado.edu https://phet-direct.colorado.edu",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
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

const nextConfig = {
  // Remove the framework identity leak (ME-19).
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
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
  async redirects() {
    return [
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
