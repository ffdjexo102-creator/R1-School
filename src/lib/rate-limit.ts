import { NextResponse, type NextRequest } from 'next/server';

/**
 * In-process sliding-window rate limiter (ME-05 / ME-15).
 *
 * Per-process memory map — sufficient for the single-instance deployment this
 * app targets. For multi-instance or serverless deploys this must be replaced
 * with a shared store (Upstash/Redis). Buckets are keyed by caller identity
 * (authenticated user id, else remote IP) plus a route namespace so one user
 * hitting the AI tutor does not consume their XP-award budget.
 *
 * Window semantics: count of `limit` requests within `windowMs`; the oldest
 * entry in a window keeps the bucket "hot" until it fully ages out.
 */

interface Bucket {
  timestamps: number[];
}

const BUCKETS = new Map<string, Bucket>();

// Periodically drop idle buckets so the map cannot grow without bound.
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

function remoteIp(request: NextRequest): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'
  );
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

  const now = Date.now();
  const bucket = BUCKETS.get(key) ?? { timestamps: [] };
  // Drop entries older than the window (sliding).
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < options.windowMs);

  if (bucket.timestamps.length >= options.limit) {
    const oldest = bucket.timestamps[0];
    const retryAfter = Math.max(1, Math.ceil((options.windowMs - (now - oldest)) / 1000));
    const response = NextResponse.json(
      { error: 'Too many requests. Please try again later.' },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } }
    );
    return { response, retryAfter };
  }

  bucket.timestamps.push(now);
  BUCKETS.set(key, bucket);
  return { response: null, retryAfter: 0 };
}
