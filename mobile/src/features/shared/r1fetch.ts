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
import {
  getValidSessionWithAuth,
  refreshSessionWithAuth,
  type RefreshOutcome,
} from '@/lib/supabase/session-refresh';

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

/** Current verified Supabase session or null, refreshing if expired/near-expiry. */
export async function resolveBridgeSession(): Promise<{
  session: BridgeableSession | null;
  networkError: boolean;
}> {
  const auth = getSupabaseClient().auth;
  const outcome: RefreshOutcome = await getValidSessionWithAuth(auth);
  return {
    session: (outcome.session ?? null) as BridgeableSession | null,
    networkError: outcome.networkError,
  };
}

/** Current Supabase session or null — the source of truth for Bearer + Cookie auth. */
export async function getSessionForBridge(): Promise<BridgeableSession | null> {
  const { session } = await resolveBridgeSession();
  return session;
}

export async function refreshSessionDetailedForBridge(
  expectedUserId?: string | null,
): Promise<{ session: BridgeableSession | null; networkError: boolean }> {
  const auth = getSupabaseClient().auth;
  let targetUid = expectedUserId ?? null;
  if (expectedUserId === undefined) {
    try {
      const { data } = await auth.getSession();
      const uid = (data?.session?.user as { id?: unknown } | undefined)?.id;
      if (typeof uid === 'string' && uid) targetUid = uid;
    } catch {
      /* proceed without expected uid constraint */
    }
  }
  const outcome = await refreshSessionWithAuth(auth, targetUid);
  return {
    session: (outcome.session ?? null) as BridgeableSession | null,
    networkError: outcome.networkError,
  };
}

export async function refreshSessionForBridge(
  expectedUserId?: string | null,
): Promise<BridgeableSession | null> {
  const { session } = await refreshSessionDetailedForBridge(expectedUserId);
  return session;
}

function assertApiOriginConfigured(): void {
  if (!IS_API_ORIGIN_CONFIGURED) {
    throw new AppError('unknown', {
      detail:
        'EXPO_PUBLIC_R1_API_ORIGIN is not set, so the R1 API surface is unreachable. Set it in mobile/.env.local (see mobile/.env.example).',
    });
  }
}

export function isAiConfigPayload(code: string | undefined, detail: string): boolean {
  if (code === 'ai_key_missing' || code === 'invalid_ai_key') return true;
  return /gemini api key|ai provider key|provider rejected the configured credentials/i.test(detail);
}

/**
 * Normalise an HTTP error body from an R1 `/api/*` route into `AppError`,
 * preserving server error `code`, `requestId`, and preventing AI-key errors
 * from being misclassified as R1 session `unauthorized`.
 */
export function parseApiErrorPayload(
  path: string,
  status: number,
  bodyText: string,
): AppError {
  let payload: ErrorPayload | null = null;
  if (bodyText) {
    try {
      payload = JSON.parse(bodyText) as ErrorPayload;
    } catch {
      payload = null;
    }
  }
  const rawCode = typeof payload?.code === 'string' ? payload.code : undefined;
  const detail =
    typeof payload?.error === 'string' && payload.error
      ? payload.error
      : bodyText && bodyText.length <= 240 && !bodyText.trimStart().startsWith('<')
        ? bodyText
        : `${path} → HTTP ${status}`;
  const requestId = typeof payload?.requestId === 'string' ? payload.requestId : undefined;

  if ((status === 401 || status === 400) && isAiConfigPayload(rawCode, detail)) {
    return new AppError('validation', {
      status: status === 401 ? 400 : status,
      code: rawCode || (detail.toLowerCase().includes('missing') ? 'ai_key_missing' : 'invalid_ai_key'),
      detail,
      requestId,
    });
  }

  return new AppError(kindForStatus(status), {
    status,
    code: rawCode ?? (status === 401 ? 'session_expired' : undefined),
    detail,
    requestId,
  });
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
    (error.code === 'welcome_required' || /Welcome Experience/i.test(error.message))
  );
}

export function isAiConfigError(error: unknown): boolean {
  return (
    error instanceof AppError &&
    (error.code === 'ai_key_missing' ||
      error.code === 'invalid_ai_key' ||
      isAiConfigPayload(error.code, error.message))
  );
}

export function isEmailVerificationError(error: unknown): boolean {
  return (
    error instanceof AppError &&
    error.kind === 'forbidden' &&
    error.status === 403 &&
    /email verification/i.test(error.message)
  );
}

export function isSessionExpiredError(error: unknown): boolean {
  return error instanceof AppError && error.kind === 'unauthorized' && !isAiConfigError(error);
}

export function isForbiddenError(error: unknown): boolean {
  return error instanceof AppError && error.kind === 'forbidden';
}

export function isRetryableError(error: unknown): boolean {
  if (!(error instanceof AppError)) return true;
  if (isAiConfigError(error)) return false;
  return (
    error.kind === 'offline' ||
    error.kind === 'timeout' ||
    error.kind === 'server' ||
    error.kind === 'rateLimited'
  );
}

/**
 * Perform a Bearer + cookie-authenticated request against the R1 API.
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

  const activeSessionRef: { current: BridgeableSession | null } = { current: null };

  const perform = async (sessionOverride?: BridgeableSession | null): Promise<Response> => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    if (auth !== 'none') {
      let session = sessionOverride ?? null;
      if (!session) {
        const resolved = await resolveBridgeSession();
        if (!resolved.session && resolved.networkError) {
          throw new AppError('offline', { detail: 'Network unavailable while refreshing session.' });
        }
        session = resolved.session;
      }
      activeSessionRef.current = session;

      const cookieHeader = buildSessionCookieHeader(session, SUPABASE_URL);
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }
      if (cookieHeader) {
        // Send session cookies alongside Authorization: Bearer for full compatibility.
        headers.Cookie = cookieHeader;
      } else if (!session?.access_token && auth === 'required') {
        throw new AppError('unauthorized', {
          status: 401,
          code: 'session_expired',
          detail: 'Your session has expired. Please sign in again.',
        });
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
    const initialBody =
      typeof response.clone === 'function'
        ? await response.clone().text().catch(() => '')
        : await response.text().catch(() => '');
    const parsedInitial = parseApiErrorPayload(path, 401, initialBody);
    if (parsedInitial.kind !== 'unauthorized') {
      throw parsedInitial;
    }

    const activeUid = (activeSessionRef.current?.user as { id?: unknown } | undefined)?.id;
    const refreshed = await refreshSessionDetailedForBridge(
      typeof activeUid === 'string' && activeUid ? activeUid : null,
    );
    if (refreshed.networkError) {
      throw new AppError('offline', { detail: 'Network unavailable while refreshing session.' });
    }
    if (refreshed.session?.access_token) {
      response = await perform(refreshed.session);
    } else if (!raw || typeof response.clone !== 'function') {
      throw parsedInitial;
    }
  }

  if (raw) return response as unknown as T;
  return readAsJson<T>(path, response);
}

/** Shared non-2xx → `AppError` conversion, identical to Agent 1's mapping. */
export function errorForResponse(path: string, response: Response, payload: unknown): AppError {
  const errorPayload = (payload ?? {}) as ErrorPayload;
  const rawCode = typeof errorPayload.code === 'string' ? errorPayload.code : undefined;
  const detail =
    typeof errorPayload.error === 'string' && errorPayload.error
      ? errorPayload.error
      : `${path} → HTTP ${response.status}`;
  const requestId = typeof errorPayload.requestId === 'string' ? errorPayload.requestId : undefined;

  if ((response.status === 401 || response.status === 400) && isAiConfigPayload(rawCode, detail)) {
    return new AppError('validation', {
      status: response.status === 401 ? 400 : response.status,
      code: rawCode || (detail.toLowerCase().includes('missing') ? 'ai_key_missing' : 'invalid_ai_key'),
      detail,
      requestId,
    });
  }

  return new AppError(kindForStatus(response.status), {
    status: response.status,
    code: rawCode ?? (response.status === 401 ? 'session_expired' : undefined),
    detail,
    requestId,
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
