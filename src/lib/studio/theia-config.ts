/**
 * R1 Studio — Theia configuration (Next.js side).
 *
 * Centralizes how the R1 University frontend reaches the Theia IDE backend.
 * In production the Theia browser app is served behind the same origin via
 * /api/studio/theia-proxy so cookies/auth flow and CSP remain simple.
 * In development it may run on localhost:3001 directly.
 */

/** Absolute URL of the Theia browser app (no trailing slash). */
export function theiaUrl(): string | null {
  // Server: env var or default dev port; Client: same (injected at build)
  const raw =
    process.env.THEIA_URL ??
    process.env.NEXT_PUBLIC_THEIA_URL ??
    (process.env.NODE_ENV === 'development' ? 'http://localhost:3001' : null);
  if (!raw) return null;
  return raw.replace(/\/$/, '');
}

/** Is Theia configured for this deployment? */
export function isTheiaConfigured(): boolean {
  return theiaUrl() !== null;
}

/** Proxy path — same-origin entry point for the Theia workbench. */
export const THEIA_PROXY_PATH = '/api/studio/theia-proxy';

/** URL the /studio page should iframe (proxy when available, direct in dev). */
export function theiaHostSrc(): string | null {
  const direct = theiaUrl();
  if (!direct) return null;
  // Prefer same-origin proxy so auth cookies are forwarded and CSP is trivial.
  // The proxy forwards to direct; iframe src is the proxy.
  if (typeof window !== 'undefined' && direct.startsWith('http://localhost')) {
    // In dev, if proxy is not yet set up, allow direct (requires CORS on Theia side)
    return `${THEIA_PROXY_PATH}`;
  }
  return THEIA_PROXY_PATH;
}

/** Healthcheck URL for readiness probe (Theia serves /health if configured). */
export function theiaHealthUrl(): string | null {
  const base = theiaUrl();
  return base ? `${base}/health` : null;
}
