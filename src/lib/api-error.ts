import { NextResponse } from 'next/server';

/**
 * Sanitize a 500-level failure into a generic, client-safe message.
 *
 * The real error (stack included) is logged server-side for debugging but
 * never reaches the response — defense-in-depth against leaking internal
 * details (SQL errors, file paths, provider internals) to clients.
 */
export function apiError(err: unknown, fallback: string, label = fallback): NextResponse {
  console.error(`[api] ${label}:`, err instanceof Error ? err.stack : err);
  return NextResponse.json({ error: fallback }, { status: 500 });
}
