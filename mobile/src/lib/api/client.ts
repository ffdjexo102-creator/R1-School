/**
 * HTTP client for the R1 Next.js API surface.
 *
 * ── Why this is small, and what it deliberately does NOT do ─────────────────
 * Most of R1's data is reached directly through Supabase (PostgREST + RPC) with
 * the user's own JWT, because that is where row-level security already lives.
 * This client exists only for the handful of `/api/*` routes that need server
 * logic, and it authenticates with `Authorization: Bearer <access_token>`.
 *
 * That bearer path is not invented here: `GET /api/plans/me` and
 * `POST /api/plans/select` already implement exactly this fallback
 * ("Fallback: accept Authorization: Bearer <jwt> for API clients / tests") and
 * `src/lib/auth/origin.ts` explicitly allows non-browser clients with no
 * `Origin` header. Every other `/api/*` route authenticates with the session
 * *cookie* via `createServerSupabaseClient()` and cannot serve a native client
 * until the same fallback is added there. Callers must therefore go through
 * `assertBearerSupported()` so an unsupported route fails loudly instead of
 * silently 401ing.
 */

import { API_ORIGIN, IS_API_ORIGIN_CONFIGURED } from '@/lib/supabase/env';
import * as supabaseClient from '@/lib/supabase/client';
import { AppError, describeForLog, isAbort, isNetworkFailure, kindForStatus } from './errors';

export const DEFAULT_TIMEOUT_MS = 20_000;

/**
 * Routes verified (in this repository) to accept a bearer token. Adding a path
 * here is a claim that the server side really does support it — it is not a
 * wish list. See `docs/expo-mobile-agent-contract.md` §"API integration".
 */
export const BEARER_SUPPORTED_ROUTES = ['/api/plans/me', '/api/plans/select'] as const;

export function isBearerSupported(path: string): boolean {
  const normalised = path.split('?')[0];
  return BEARER_SUPPORTED_ROUTES.includes(normalised as (typeof BEARER_SUPPORTED_ROUTES)[number]);
}

export function assertBearerSupported(path: string): void {
  if (!isBearerSupported(path)) {
    throw new AppError('forbidden', {
      detail: `${path} authenticates with the web session cookie and cannot serve a native client yet.`,
    });
  }
}

/** Pure: join the configured origin with a path and query. Exported for tests. */
export function buildUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>,
  origin: string = API_ORIGIN,
): string {
  const base = origin.replace(/\/+$/, '');
  const suffix = path.startsWith('/') ? path : `/${path}`;
  const search = new URLSearchParams();
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null) continue;
      search.append(key, String(value));
    }
  }
  const qs = search.toString();
  return `${base}${suffix}${qs ? `?${qs}` : ''}`;
}

export interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** JSON body. Serialised with `JSON.stringify`. */
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  /** `required` (default) throws when there is no session. */
  auth?: 'required' | 'optional' | 'none';
  timeoutMs?: number;
  signal?: AbortSignal;
}

interface ErrorPayload {
  error?: string;
  requestId?: string;
  code?: string;
  [key: string]: unknown;
}

/**
 * Perform an authenticated request against the R1 API.
 *
 * Throws `AppError` for every failure mode so callers only ever handle one
 * error shape. Success returns the parsed JSON body (or `null` for 204).
 */
export async function apiFetch<T = unknown>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  assertBearerSupported(path);

  if (!IS_API_ORIGIN_CONFIGURED) {
    throw new AppError('unknown', {
      detail:
        'EXPO_PUBLIC_R1_API_ORIGIN is not set, so the R1 API surface is unreachable. Set it in mobile/.env.local (see mobile/.env.example).',
    });
  }

  const { method = 'GET', body, query, auth = 'required', timeoutMs = DEFAULT_TIMEOUT_MS, signal } = options;

  const perform = async (tokenOverride?: string | null): Promise<Response> => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    if (auth !== 'none') {
      const token = tokenOverride ?? (await supabaseClient.getAccessToken());
      if (!token) {
        if (auth === 'required') throw new AppError('unauthorized');
      } else {
        headers.Authorization = `Bearer ${token}`;
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    // Forward an externally supplied signal (component unmount) to the controller.
    const forwardAbort = () => controller.abort();
    signal?.addEventListener('abort', forwardAbort);

    try {
      return await fetch(buildUrl(path, query), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
        // Prevent Android OkHttp CookieJar from caching or sending stale cookies.
        credentials: 'omit',
        cache: 'no-store',
      });
    } catch (error) {
      if (isAbort(error)) {
        if (signal?.aborted) throw error; // caller cancelled: let it propagate
        throw new AppError('timeout', { detail: `${path} timed out after ${timeoutMs}ms` });
      }
      if (isNetworkFailure(error)) {
        throw new AppError('offline', { detail: describeForLog(error) });
      }
      throw new AppError('unknown', { detail: describeForLog(error) });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forwardAbort);
    }
  };

  let response = await perform();
  if (
    response.status === 401 &&
    auth !== 'none' &&
    typeof supabaseClient.refreshAccessToken === 'function'
  ) {
    const refreshed = await supabaseClient.refreshAccessToken();
    if (refreshed) {
      response = await perform(refreshed);
    }
  }

  if (response.status === 204) return null as T;

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errorPayload = (payload ?? {}) as ErrorPayload;
    throw new AppError(kindForStatus(response.status), {
      status: response.status,
      detail: typeof errorPayload.error === 'string' ? errorPayload.error : `HTTP ${response.status}`,
      requestId: typeof errorPayload.requestId === 'string' ? errorPayload.requestId : undefined,
    });
  }

  return payload as T;
}