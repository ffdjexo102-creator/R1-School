/**
 * Narrow trusted cloud proxy for R1 University Desktop.
 *
 * Used ONLY when running in Desktop mode (`R1_DESKTOP=1`) without a local
 * `SUPABASE_SERVICE_ROLE_KEY`, strictly for cross-user capability URLs or
 * deployment-secret / global-counter operations that cannot safely run via
 * client-side RLS alone (e.g. anonymous public presentation shares, share
 * token encryption with the deployment secret, global promotion/launch claims,
 * and content-addressed global asset deduplication).
 *
 * Never stores credentials, never bundles service-role keys, and always passes
 * through the signed-in caller's own Supabase access token.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { SITE_URL } from '@/lib/site-config';

const PROXY_TIMEOUT_MS = 8000;

export function isDesktopCloudProxyActive(): boolean {
  return (
    process.env.R1_DESKTOP === '1' &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.R1_DESKTOP_DISABLE_CLOUD_PROXY !== '1'
  );
}

export function getTrustedCloudOrigin(): string | null {
  const raw = (process.env.R1_TRUSTED_CLOUD_ORIGIN || SITE_URL || '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '::1') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function decodeSupabaseCookiePayload(raw: string): string {
  let trimmed = raw.trim();
  if (trimmed.startsWith('base64-')) {
    const b64url = trimmed.slice('base64-'.length);
    const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    try {
      return Buffer.from(pad, 'base64').toString('utf8');
    } catch {
      return trimmed;
    }
  }
  if (trimmed.startsWith('%7B') || trimmed.startsWith('%7b') || trimmed.startsWith('%5B')) {
    try {
      trimmed = decodeURIComponent(trimmed);
    } catch {
      // ignore malformed URI sequence
    }
  }
  return trimmed;
}

/**
 * Fallback cookie-based Supabase access token extractor when `supabase.auth.getSession()`
 * cannot resolve the token (supports single and chunked `.0`, `.1`, ... cookies
 * in both raw JSON and `@supabase/ssr` `base64-` formats).
 */
export function extractAccessTokenFromRequestCookies(req: NextRequest): string | null {
  try {
    const allCookies = req.cookies?.getAll?.();
    if (!Array.isArray(allCookies) || allCookies.length === 0) return null;

    const groups = new Map<string, Array<{ idx: number; value: string }>>();
    for (const c of allCookies) {
      const m = /^(sb-[a-z0-9_-]+-auth-token)(?:\.(\d+))?$/i.exec(c.name);
      if (!m) continue;
      const base = m[1];
      const idx = m[2] !== undefined ? Number.parseInt(m[2], 10) : -1;
      const arr = groups.get(base) ?? [];
      arr.push({ idx, value: c.value });
      groups.set(base, arr);
    }

    for (const parts of groups.values()) {
      const joined =
        parts.length === 1 && parts[0].idx === -1
          ? parts[0].value
          : [...parts].sort((a, b) => a.idx - b.idx).map((p) => p.value).join('');
      if (!joined) continue;
      const decoded = decodeSupabaseCookiePayload(joined);
      const parsed = JSON.parse(decoded) as { access_token?: unknown } | Array<{ access_token?: unknown }>;
      const obj = Array.isArray(parsed) ? parsed[0] : parsed;
      if (obj && typeof obj.access_token === 'string' && obj.access_token.trim().length > 0) {
        return obj.access_token.trim();
      }
    }
  } catch {
    // ignore malformed cookie payloads
  }
  return null;
}

async function resolveCallerAccessToken(req: NextRequest): Promise<string | null> {
  const authHeader = req.headers.get('authorization');
  if (authHeader && /^Bearer\s+\S+$/i.test(authHeader.trim())) {
    return authHeader.trim().replace(/^Bearer\s+/i, '');
  }
  try {
    const supabase = createServerSupabaseClient();
    const authClient = (supabase as unknown as {
      auth?: { getSession?: () => Promise<{ data?: { session?: { access_token?: string } | null } }> };
    }).auth;
    if (authClient && typeof authClient.getSession === 'function') {
      // Preserve `this` binding on GoTrueClient (`authClient.getSession()`, never detach).
      const { data } = await authClient.getSession();
      if (data?.session?.access_token) return data.session.access_token;
    }
  } catch {
    // fall through to direct cookie parsing
  }
  return extractAccessTokenFromRequestCookies(req);
}

async function tryRefreshCallerAccessToken(): Promise<string | null> {
  try {
    const supabase = createServerSupabaseClient();
    const authClient = (supabase as unknown as {
      auth?: { refreshSession?: () => Promise<{ data?: { session?: { access_token?: string } | null } }> };
    }).auth;
    if (authClient && typeof authClient.refreshSession === 'function') {
      const { data } = await authClient.refreshSession();
      return data?.session?.access_token ?? null;
    }
  } catch {
    // ignore refresh failure
  }
  return null;
}

export async function forwardToTrustedCloud(
  req: NextRequest,
  options?: {
    fallbackOnUnreachable?: boolean;
    fallbackOnAuthRejected?: boolean;
    requireAuthToken?: boolean;
  }
): Promise<NextResponse | null> {
  if (!isDesktopCloudProxyActive()) return null;

  const cloudOrigin = getTrustedCloudOrigin();
  if (!cloudOrigin) {
    if (options?.fallbackOnUnreachable) return null;
    return NextResponse.json(
      { error: 'Cloud endpoint configuration is missing.', code: 'cloud_unavailable' },
      { status: 503 }
    );
  }

  let reqUrl: URL;
  try {
    reqUrl = new URL(req.url);
  } catch {
    reqUrl = new URL(req.nextUrl?.pathname + (req.nextUrl?.search || ''), cloudOrigin);
  }
  const targetUrl = `${cloudOrigin}${reqUrl.pathname}${reqUrl.search}`;

  const headers = new Headers();
  const contentType = req.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const accept = req.headers.get('accept');
  if (accept) headers.set('accept', accept);
  // Present the trusted cloud origin so upstream originGuard accepts same-origin semantics.
  headers.set('origin', cloudOrigin);
  headers.set('x-r1-desktop-proxy', '1');

  const token = await resolveCallerAccessToken(req);
  if (token) {
    headers.set('authorization', `Bearer ${token}`);
  } else if (options?.requireAuthToken) {
    if (options?.fallbackOnAuthRejected) return null;
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let bodyBuffer: ArrayBuffer | undefined;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    try {
      // Clone before reading so fallback handlers (fallbackOnUnreachable) can
      // still read the original NextRequest body if upstream cannot be reached.
      bodyBuffer = await req.clone().arrayBuffer();
    } catch {
      bodyBuffer = await req.arrayBuffer().catch(() => undefined);
    }
  }

  try {
    let upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: bodyBuffer,
      cache: 'no-store',
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    });

    // If cloud returned 401 with an expiring desktop token, refresh session once and retry.
    if (upstream.status === 401 && !req.headers.get('authorization')) {
      const refreshed = await tryRefreshCallerAccessToken();
      if (refreshed && refreshed !== token) {
        const retryHeaders = new Headers(headers);
        retryHeaders.set('authorization', `Bearer ${refreshed}`);
        upstream = await fetch(targetUrl, {
          method: req.method,
          headers: retryHeaders,
          body: bodyBuffer,
          cache: 'no-store',
          signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
        });
      }
    }

    if (options?.fallbackOnAuthRejected && upstream.status === 401) {
      return null;
    }

    if (options?.fallbackOnUnreachable && upstream.status >= 500) {
      return null;
    }

    const resHeaders = new Headers();
    const resType = upstream.headers.get('content-type');
    if (resType) resHeaders.set('content-type', resType);
    const cacheControl = upstream.headers.get('cache-control');
    if (cacheControl) resHeaders.set('cache-control', cacheControl);

    const payload = await upstream.arrayBuffer();
    return new NextResponse(payload, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch (err) {
    if (options?.fallbackOnUnreachable) return null;
    console.warn('[desktop-cloud-proxy] request failed:', err instanceof Error ? err.message : err);
    return NextResponse.json(
      {
        error: 'This operation requires an internet connection to R1 University cloud services.',
        code: 'cloud_unavailable',
      },
      { status: 503 }
    );
  }
}
