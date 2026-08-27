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
  ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
  : "script-src 'self' 'unsafe-inline'";

const contentSecurityPolicy = [
  "default-src 'self'",
  scriptSrc,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://images.unsplash.com https://firebasestorage.googleapis.com https://lh3.googleusercontent.com https://lh4.googleusercontent.com https://lh5.googleusercontent.com https://lh6.googleusercontent.com https://*.supabase.co",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  // Workers: Theia (Monaco) uses blob: workers for language services. Outer page
  // allows them; the iframe's own CSP is served by Theia. Without this, the
  // proxied Theia iframe would be blocked from spawning workers in some browsers.
  "worker-src 'self' blob:",
  // Supabase REST + Realtime, Firebase storage. R1 Studio Theia is served
  // same-origin via /api/studio/theia-proxy (no extra host needed); in dev
  // the direct THEIA_URL (localhost:3001) may be used with ws.
  "connect-src 'self' https://pdioqpxvgiotuhkvbchj.supabase.co wss://pdioqpxvgiotuhkvbchj.supabase.co https://firebasestorage.googleapis.com ws://localhost:3001 wss://localhost:3001 http://localhost:3001 https://localhost:3001",
  // PhET simulations + R1 Studio (Theia) are served same-origin.
  // Theia iframe is same-origin via proxy → 'self' suffices.
  "frame-src 'self'",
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
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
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
};

export default nextConfig;
