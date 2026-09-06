import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';

/**
 * Distributed sliding-window rate limiter (P1-01).
 *
 * Deployment architecture today: single Node process via `server.mjs` /
 * `scripts/r1-orchestrator.mjs` (custom server + WS proxy). That process
 * previously used only an in-memory Map, which is correct for one instance
 * but bypassable under multi-instance / serverless (two containers have
 * independent counters). Existing Supabase Postgres is already the shared
 * infrastructure — no new external dependency (Redis) is introduced.
 *
 * Strategy:
 *  1. Try Supabase RPC `check_rate_limit(p_key, p_limit, p_window_ms)` first.
 *     The RPC is atomic per-key (SELECT ... FOR UPDATE) and shared across
 *     all instances. Table `rate_limit_buckets(key TEXT PK, hits TIMESTAMPTZ[])`
 *     is the distributed store. Window is sliding, TTL is implicit via
 *     `hits > now - window` filter; idle rows >10m are pruned by
 *     `cleanup_rate_limit_buckets()` (ad-hoc, not scheduled here).
 *  2. If the RPC is unavailable (not migrated, network, anon exec revoked),
 *     fall back to the in-memory Map — still enforcing the limit per process.
 *     This is NOT unlimited fallback; it still caps per process and is
 *     strictly better than allowing unlimited requests.
 *  3. Safe failure: a transient RPC failure never returns `allowed=true`
 *     without checking the fallback bucket. Only an explicit RPC `allowed=true`
 *     or fallback `allowed=true` grants the request.
 *
 * Buckets are keyed by `namespace:identity` (authenticated user id else
 * remote IP) so a chat spam does not consume the XP-award budget.
 */

interface Bucket {
  timestamps: number[];
}

const BUCKETS = new Map<string, Bucket>();

const CLEANUP_INTERVAL_MS = 60_000;
const BUCKET_MAX_AGE_MS = 10 * 60_000;

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of BUCKETS) {
    const last = bucket.timestamps[bucket.timestamps.length - 1];
    if (!last || now - last > BUCKET_MAX_AGE_MS) {
      BUCKETS.delete(key);
    }
  }
}, CLEANUP_INTERVAL_MS).unref?.();

function newRequestId(): string {
  try {
    return (globalThis as any).crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

function remoteIp(request: NextRequest): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'
  );
}

// Lazy anon Supabase client for the distributed check (no cookies needed).
let _anonClient: ReturnType<typeof createClient> | null = null;
function getAnonSupabase() {
  if (process.env.DISABLE_DISTRIBUTED_RATE_LIMIT === '1' || process.env.DISABLE_DISTRIBUTED_RATE_LIMIT === 'true') {
    return null;
  }
  if (_anonClient) return _anonClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://pdioqpxvgiotuhkvbchj.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_Hx0b5j1N-F00qM9LdiLmIA_jWnSXuhj';
  if (!url || !anonKey) return null;
  try {
    _anonClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    return _anonClient;
  } catch {
    return null;
  }
}

async function tryDistributedRateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<{ allowed: boolean; retryAfter: number } | null> {
  const supabase = getAnonSupabase();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc('check_rate_limit' as any, {
      p_key: key,
      p_limit: limit,
      p_window_ms: windowMs,
    } as any);
    if (error) {
      const code = String((error as any).code || '');
      // 42883 undefined_function — migration not applied yet
      // 42501 insufficient_privilege — anon not granted (should be granted post-migration)
      // Treat as fallback, not unlimited
      if (code === '42883' || code === '42P01') {
        // Expected before migration deploys — silent fallback
        return null;
      }
      // Transient network/DNS
      const isRetryable = (error as any).status === 0 || String(error.message || '').includes('fetch failed');
      if (!isRetryable) {
        console.warn('[rate-limit] check_rate_limit error', (error as any).message || error);
      }
      return null;
    }
    // RPC RETURNS TABLE(allowed boolean, retry_after int) — Supabase returns array of rows
    const row = Array.isArray(data) ? (data as any[])[0] : (data as any);
    if (row && typeof row.allowed === 'boolean') {
      return { allowed: row.allowed === true, retryAfter: Number(row.retry_after ?? row.retryAfter ?? 0) || 0 };
    }
    // Direct object shape fallback
    if (data && typeof (data as any).allowed === 'boolean') {
      const d = data as any;
      return { allowed: d.allowed === true, retryAfter: Number(d.retry_after ?? d.retryAfter ?? 0) || 0 };
    }
    return null;
  } catch (e: any) {
    const isRetryable = e?.status === 0 || String(e?.message || '').includes('fetch failed');
    if (!isRetryable) console.warn('[rate-limit] check_rate_limit threw', e?.message || e);
    return null;
  }
}

function memoryBucketCheck(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  const bucket = BUCKETS.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);
  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0];
    const retryAfter = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    // Persist pruned bucket (so old entries don't linger in memory)
    BUCKETS.set(key, bucket);
    return { allowed: false, retryAfter };
  }
  bucket.timestamps.push(now);
  BUCKETS.set(key, bucket);
  return { allowed: true, retryAfter: 0 };
}

// Test-only: clear all buckets (distributed table is not cleared here — tests use mocked RPC)
export function _clearRateLimitBucketsForTests() {
  BUCKETS.clear();
  _anonClient = null;
}

export async function rateLimit(options: {
  request: NextRequest;
  /** Route-scoped key, e.g. 'ai-chat' */
  namespace: string;
  /** Max requests allowed per window */
  limit: number;
  /** Window length in ms */
  windowMs: number;
  /** Use the authenticated user id as the key when available */
  userId?: string | null;
}): Promise<{ response: NextResponse | null; retryAfter: number }> {
  const identity = options.userId || remoteIp(options.request);
  const key = `${options.namespace}:${identity}`;

  // Try distributed first; null means unavailable → use memory
  const distributed = await tryDistributedRateLimit(key, options.limit, options.windowMs);
  if (distributed !== null) {
    if (distributed.allowed) return { response: null, retryAfter: 0 };
    const requestId = newRequestId();
    const response = NextResponse.json(
      { error: 'Too many requests. Please try again later.', requestId },
      { status: 429, headers: { 'Retry-After': String(distributed.retryAfter || 1), 'X-Request-Id': requestId } }
    );
    return { response, retryAfter: distributed.retryAfter || 1 };
  }

  // Fallback: in-memory sliding window (per-process, but still enforcing)
  const mem = memoryBucketCheck(key, options.limit, options.windowMs);
  if (mem.allowed) return { response: null, retryAfter: 0 };
  const requestId = newRequestId();
  const response = NextResponse.json(
    { error: 'Too many requests. Please try again later.', requestId },
    { status: 429, headers: { 'Retry-After': String(mem.retryAfter), 'X-Request-Id': requestId } }
  );
  return { response, retryAfter: mem.retryAfter };
}
