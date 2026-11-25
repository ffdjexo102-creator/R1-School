/**
 * Cookie-aware transport for the R1 `/api/*` surface (isolated Agent 2 adapter).
 *
 * `src/lib/api/client.ts` (Agent 1) stays untouched: it is bearer-only and
 * deliberately refuses routes that cannot serve a native client. This module
 * adds the *other* authentication path — the SSR session cookie — so the
 * feature modules can call the existing routes unchanged.
 *
 * Everything else is deliberately shared with Agent 1's client so the two
 * behave identically: same `AppError` shape, same `buildUrl`, same timeout /
 * abort / offline classification, `credentials: 'omit'` to prevent Android
 * OkHttp CookieJar leakage across account switches, and single automatic
 * token-refresh retry on HTTP 401.
 */

import { buildUrl, type ApiFetchOptions } from '@/lib/api/client';
import { AppError, describeForLog, isAbort, isNetworkFailure, kindForStatus } from '@/lib/api/errors';
import { getSupabaseClient } from '@/lib/supabase/client';
import { API_ORIGIN, IS_API_ORIGIN_CONFIGURED, SUPABASE_URL } from '@/lib/supabase/env';

import { buildSessionCookieHeader, type BridgeableSession } from './session-cookie';

export const DEFAULT_TIMEOUT_MS = 20_000;
/** LLM-backed routes are legitimately slow; generation uses this budget. */
export const LONG_TIMEOUT_MS = 180_000;

export interface R1FetchOptions extends ApiFetchOptions {
  /** Return the raw `Response` (SSE streams, HTML exports, multipart). */
  raw?: boolean;
}

interface ErrorPayload {
  error?: string;
  requestId?: string;
  code?: string;
  [key: string]: unknown;
}

/** Current Supabase session or null — the source of truth for the cookie. */
export async function getSessionForBridge(): Promise<BridgeableSession | null> {
  const { data } = await getSupabaseClient().auth.getSession();
  return (data.session ?? null) as BridgeableSession | null;
}

export async function refreshSessionForBridge(): Promise<BridgeableSession | null> {
  try {
    const { data, error } = await getSupabaseClient().auth.refreshSession();
    if (error) return null;
    return (data.session ?? null) as BridgeableSession | null;
  } catch {
    return null;
  }
}

function assertApiOriginConfigured(): void {
  if (!IS_API_ORIGIN_CONFIGURED) {
    throw new AppError('unknown', {
      detail:
        'EXPO_PUBLIC_R1_API_ORIGIN is not set, so the R1 API surface is unreachable. Set it in mobile/.env.local (see mobile/.env.example).',
    });
  }
}

/**
 * True when an API rejection comes from R1's mandatory Welcome Experience
 * server guard (`requireWelcomeCompleted` → HTTP 403).
 */
export function isWelcomeRequiredError(error: unknown): boolean {
  return (
    error instanceof AppError &&
    error.kind === 'forbidden' &&
    error.status === 403 &&
    /Welcome Experience/i.test(error.message)
  );
}

/**
 * Perform a cookie-authenticated request against the R1 API.
 *
 * Returns parsed JSON, or the raw `Response` when `options.raw` is true.
 * Throws `AppError` for every failure mode, matching Agent 1's client.
 */
export async function r1Fetch<T = unknown>(path: string, options: R1FetchOptions = {}): Promise<T> {
  assertApiOriginConfigured();

  const {
    method = 'GET',
    body,
    query,
    auth = 'required',
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal,
    raw = false,
  } = options;

  const perform = async (sessionOverride?: BridgeableSession | null): Promise<Response> => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    if (auth !== 'none') {
      const session = sessionOverride ?? (await getSessionForBridge());
      const cookieHeader = buildSessionCookieHeader(session, SUPABASE_URL);
      if (cookieHeader) {
        // The route handler reads the session cookie. No `Origin` header is sent:
        // the web app's CSRF guard explicitly allows clients that omit it.
        headers.Cookie = cookieHeader;
      } else if (auth === 'required') {
        throw new AppError('unauthorized');
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const forwardAbort = () => controller.abort();
    signal?.addEventListener('abort', forwardAbort);

    try {
      return await fetch(buildUrl(path, query, API_ORIGIN), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
        // Android OkHttp must not store Set-Cookie headers across sessions/accounts.
        credentials: 'omit',
        cache: 'no-store',
      });
    } catch (error) {
      if (isAbort(error)) {
        if (signal?.aborted) throw error;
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
  if (response.status === 401 && auth !== 'none') {
    const refreshed = await refreshSessionForBridge();
    if (refreshed?.access_token) {
      response = await perform(refreshed);
    }
  }

  if (raw) return response as unknown as T;
  return readAsJson<T>(path, response);
}

/** Shared non-2xx → `AppError` conversion, identical to Agent 1's mapping. */
export function errorForResponse(path: string, response: Response, payload: unknown): AppError {
  const errorPayload = (payload ?? {}) as ErrorPayload;
  return new AppError(kindForStatus(response.status), {
    status: response.status,
    detail: typeof errorPayload.error === 'string' ? errorPayload.error : `${path} → HTTP ${response.status}`,
    requestId: typeof errorPayload.requestId === 'string' ? errorPayload.requestId : undefined,
  });
}

async function readAsJson<T>(path: string, response: Response): Promise<T> {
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

  if (!response.ok) throw errorForResponse(path, response, payload);
  return payload as T;
}

/** Read a non-2xx response as text for the error message (downloads, SSE). */
export async function readTextBody(path: string, response: Response): Promise<string> {
  let text = '';
  try {
    text = await response.text();
  } catch {
    text = '';
  }
  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
    throw errorForResponse(path, response, payload);
  }
  return text;
}

export { buildUrl };
