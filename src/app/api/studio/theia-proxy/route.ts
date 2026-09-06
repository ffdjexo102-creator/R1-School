import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/rbac';

/**
 * R1 Studio — Theia proxy (same-origin).
 *
 * Proxies the Theia browser app (Node.js backend on THEIA_URL) through the
 * Next.js origin so:
 *  - the iframe at /studio is same-origin (frame-src 'self' is sufficient)
 *  - the user's Supabase auth cookie is forwarded to Theia (r1-auth backend reads it)
 *  - no CORS configuration is needed on the Theia side
 *
 * This is the prescribed Theia hosting pattern for browser-target apps behind an
 * authenticated gateway. The proxy is intentionally minimal — Theia handles its
 * own websockets; this route covers HTTP assets and API.
 */

export const dynamic = 'force-dynamic';

/**
 * Resolve Theia base URL.
 * In development, default to localhost:3001 so `r1-studio/scripts/r1-theia-dev-server.mjs`
 * works without env var. In production, THEIA_URL must be set explicitly.
 */
function theiaBase(): string | null {
  const raw =
    process.env.THEIA_URL ??
    process.env.NEXT_PUBLIC_THEIA_URL ??
    (process.env.NODE_ENV === 'development' ? 'http://localhost:3001' : null);
  if (!raw) return null;
  // Validate URL to prevent SSRF — only http/https with host
  try {
    const u = new URL(raw);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    return raw.replace(/\/$/, '');
  } catch {
    return null;
  }
}

/** Allowed target hosts — only the configured Theia host */
function isAllowedTarget(target: string, base: string): boolean {
  try {
    const t = new URL(target);
    const b = new URL(base);
    return t.host === b.host && t.protocol === b.protocol;
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  return proxy(req);
}
export async function POST(req: NextRequest) {
  return proxy(req);
}
export async function PUT(req: NextRequest) {
  return proxy(req);
}
export async function DELETE(req: NextRequest) {
  return proxy(req);
}
export async function PATCH(req: NextRequest) {
  return proxy(req);
}
export async function HEAD(req: NextRequest) {
  return proxy(req);
}

async function proxy(req: NextRequest): Promise<NextResponse> {
  // R1 Studio Admin-only Beta: every proxy request (including HEAD probe and
  // WS upgrade HTTP) must be from an authenticated admin. The page layer is
  // also protected by middleware, but API-level enforcement is the real gate.
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const base = theiaBase();
  if (!base) {
    return NextResponse.json(
      { error: 'R1 Studio IDE is not configured (THEIA_URL is missing). See r1-studio/README.md.', stage: 'not-configured' },
      { status: 503 }
    );
  }

  const url = new URL(req.url);
  // Strip the proxy prefix, forward the remainder to Theia
  // Path validation: reject traversal or absolute URLs
  const suffix = url.pathname.replace(/^\/api\/studio\/theia-proxy\/?/, '');
  if (suffix.includes('..') || suffix.includes('//') || suffix.startsWith('http')) {
    return NextResponse.json({ error: 'Invalid path', stage: 'validate' }, { status: 400 });
  }
  const search = url.search;
  const target = `${base}/${suffix}${search}`;
  if (!isAllowedTarget(target, base)) {
    return NextResponse.json({ error: 'Target not allowed', stage: 'validate' }, { status: 403 });
  }

  // Forward headers (auth cookie + request headers, minus hop-by-hop)
  const headers = new Headers();
  req.headers.forEach((value, key) => {
    const lk = key.toLowerCase();
    if (['host', 'connection', 'content-length'].includes(lk)) return;
    headers.set(key, value);
  });
  // Ensure cookies are forwarded (Next.js Request already carries them)
  const cookie = req.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);

  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await req.arrayBuffer().catch(() => undefined);

  // Retry with backoff while the orchestrator warms Theia (covers cold-start race).
  // The host component already polls, but proxy-level retry avoids a flash of 502 during startup.
  const maxAttempts = 3;
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const upstream = await fetch(target, {
        method: req.method,
        headers,
        body: body as BodyInit | undefined,
        // @ts-expect-error — Node 18 fetch supports duplex for streaming
        duplex: body ? 'half' : undefined,
        redirect: 'manual',
      });

      const resHeaders = new Headers();
      upstream.headers.forEach((value, key) => {
        const lk = key.toLowerCase();
        if (['content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(lk)) return;
        resHeaders.set(key, value);
      });

      const buf = await upstream.arrayBuffer();
      return new NextResponse(buf, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: resHeaders,
      });
    } catch (err) {
      lastErr = err;
      const isLast = attempt === maxAttempts - 1;
      if (!isLast) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      console.error('[theia-proxy] upstream fetch failed after retries:', err instanceof Error ? err.message : String(err));
      return NextResponse.json(
        { error: 'R1 Studio backend is unreachable. Is the Theia server running? See r1-studio/README.md.', stage: 'upstream' },
        { status: 502 }
      );
    }
  }
  // Should not reach — fallback
  console.error('[theia-proxy] upstream fetch failed:', lastErr instanceof Error ? (lastErr as Error).message : String(lastErr));
  return NextResponse.json(
    { error: 'R1 Studio backend is unreachable. Is the Theia server running? See r1-studio/README.md.', stage: 'upstream' },
    { status: 502 }
  );
}
