import { NextResponse } from 'next/server';

/**
 * Sanitize a 500-level failure into a generic, client-safe message.
 *
 * The real error (stack included) is logged server-side for debugging but
 * never reaches the response — defense-in-depth against leaking internal
 * details (SQL errors, file paths, provider internals) to clients.
 *
 * Transient Supabase network/DNS failures (AuthRetryableFetchError status 0
 * "fetch failed") are treated as 503 (temporarily unavailable) and logged
 * as a single warning line, not a full stack, to avoid spam during local
 * DNS blips while still surfacing the condition. Security posture is
 * unchanged: no credentials or tokens are logged, and the response remains
 * generic.
 */
function isRetryableAuthNetworkError(err: unknown): boolean {
  const e: any = err;
  if (!e) return false;
  // Supabase auth-js AuthRetryableFetchError
  if (e.name === 'AuthRetryableFetchError' && e.status === 0) return true;
  // Wrapped fetch failure (undici/node)
  if (e.message === 'fetch failed' && e.cause?.code === 'EAI_AGAIN') return true;
  if (typeof e.message === 'string' && e.message.includes('fetch failed') && e.status === 0) return true;
  // Generic undici cause
  if (e.cause?.message === 'fetch failed') return true;
  return false;
}

function newRequestId(): string {
  try {
    return (globalThis as any).crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

export function apiError(err: unknown, fallback: string, label = fallback): NextResponse {
  const requestId = newRequestId();
  if (isRetryableAuthNetworkError(err)) {
    console.warn(`[api] ${label} requestId=${requestId}: Supabase Auth endpoint temporarily unreachable (DNS/network) — returning 503`);
    return NextResponse.json({ error: 'Service temporarily unavailable — please retry', requestId }, { status: 503, headers: { 'X-Request-Id': requestId } });
  }
  console.error(`[api] ${label} requestId=${requestId}:`, err instanceof Error ? err.stack : err);
  return NextResponse.json({ error: fallback, requestId }, { status: 500, headers: { 'X-Request-Id': requestId } });
}

export function withRequestIdHeaders(response: NextResponse): NextResponse {
  const id = newRequestId();
  response.headers.set('X-Request-Id', id);
  return response;
}
