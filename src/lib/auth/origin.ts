import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// ─── CSRF origin guard (ME-10) ───────────────────────────────────────────────
// Defense-in-depth on top of SameSite=lax cookies. A cross-site request from a
// browser always carries an Origin header that differs from the target host;
// blocking it defeats CSRF even if cookie flags or SameSite behavior change.
//
// The Origin header is absent for same-origin navigations, non-browser clients
// (curl, mobile apps, server-to-server) and some older browsers — those are
// allowed through (SameSite=lax still prevents cookie-based CSRF for them).
const APP_ORIGINS = new Set(
  [
    process.env.NEXT_PUBLIC_APP_URL,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:3001',
    'http://127.0.0.1:3001',
  ].filter(Boolean)
);

export function isTrustedOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;

  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }

  // Same host as the request (works behind a reverse proxy / Vercel without config).
  const requestHost = req.headers.get('host')?.split(',')[0]?.trim();
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  if ((requestHost && url.host === requestHost) || (forwardedHost && url.host === forwardedHost)) {
    return true;
  }

  return APP_ORIGINS.has(url.origin);
}

/**
 * Returns a 403 NextResponse when the request is cross-origin, otherwise null.
 *   const blocked = originGuard(req);
 *   if (blocked) return blocked;
 */
export function originGuard(req: NextRequest): NextResponse | null {
  if (!isTrustedOrigin(req)) {
    return NextResponse.json(
      { error: 'Cross-origin request blocked.' },
      { status: 403 }
    );
  }
  return null;
}
