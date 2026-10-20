/**
 * Shared handling for TRANSIENT outbound network failures to the hosted
 * Supabase project, observed in production verification as:
 *   TypeError: fetch failed / SocketError: other side closed (UND_ERR_SOCKET)
 *   AuthRetryableFetchError (status 0)
 *
 * The codebase convention (see src/lib/auth/rbac.ts getVerifiedUser) is:
 * tolerate ONE momentary blip with a single short-delay retry, and treat a
 * persistent outage as an honest 503 — never mask it as a business failure
 * like 401/404/500.
 */

export const SUPABASE_RETRY_DELAY_MS = 800;

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type ErrorLike = {
  name?: string;
  status?: number;
  message?: string;
  cause?: { code?: string; message?: string } | null;
} | null;

/**
 * True only for transient network-level failures (fetch-socket blips and
 * auth-fetch errors with status 0). Postgrest business errors (42703,
 * PGRST205, …) are never "retryable" here — callers keep their explicit,
 * documented handling for those.
 */
export function isRetryableSupabaseError(err: unknown): boolean {
  const e = err as ErrorLike;
  if (!e) return false;
  if (e.name === 'AuthRetryableFetchError' && (e.status ?? 0) === 0) return true;
  const msg = typeof e.message === 'string' ? e.message : '';
  if (msg.includes('fetch failed')) return true;
  if (msg.includes('UND_ERR_SOCKET') || msg.includes('other side closed')) return true;
  if (e.cause) {
    if (e.cause.code?.startsWith('UND_')) return true;
    if (e.cause.message === 'fetch failed') return true;
    if (e.cause.message && e.cause.message.includes('other side closed')) return true;
  }
  return false;
}

/**
 * Run a Supabase call that returns a Postgrest-style `{ error }` shape; on a
 * transient network error retry ONCE after the standard delay and let the
 * caller see the second attempt's error unchanged (persistent outages stay
 * honest — callers keep their own error path).
 */
export async function withSupabaseQueryRetry<T extends { error?: unknown }>(
  run: () => Promise<T>
): Promise<T> {
  const first = await run();
  if (first && isRetryableSupabaseError(first.error)) {
    await sleep(SUPABASE_RETRY_DELAY_MS);
    return run();
  }
  return first;
}
