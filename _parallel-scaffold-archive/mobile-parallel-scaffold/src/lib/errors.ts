/**
 * Error normalisation for every call into the R1 School API.
 *
 * The web API returns a small, consistent set of shapes (see the guard chain:
 * originGuard → requireAuth → welcomeGate → rateLimit). This module turns any
 * HTTP outcome or transport failure into a single typed error so screens can
 * render honest, specific states instead of a generic "something went wrong".
 */

export type ApiErrorKind =
  | 'configuration'
  | 'unauthorized'
  | 'forbidden'
  | 'welcome_required'
  | 'not_found'
  | 'rate_limited'
  | 'conflict'
  | 'payload_too_large'
  | 'invalid'
  | 'payment_required'
  | 'timeout'
  | 'cancelled'
  | 'network'
  | 'server'
  | 'unknown';

export interface R1ApiErrorInit {
  kind: ApiErrorKind;
  status?: number;
  message: string;
  code?: string;
  retryAfterMs?: number;
  requestId?: string;
  body?: unknown;
}

export class R1ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;
  readonly code?: string;
  readonly retryAfterMs?: number;
  readonly requestId?: string;
  readonly body?: unknown;

  constructor(init: R1ApiErrorInit) {
    super(init.message);
    this.name = 'R1ApiError';
    this.kind = init.kind;
    this.status = init.status;
    this.code = init.code;
    this.retryAfterMs = init.retryAfterMs;
    this.requestId = init.requestId;
    this.body = init.body;
  }
}

/** Pages that are gated behind the R1 welcome flow return this 403 body. */
const WELCOME_MARKERS = ['welcome'];

export function isWelcomeRequiredBody(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const error = (body as { error?: unknown }).error;
  if (typeof error !== 'string') return false;
  const lower = error.toLowerCase();
  return WELCOME_MARKERS.some((marker) => lower.includes(marker));
}

function parseRetryAfterMs(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const seconds = Number.parseInt(headerValue, 10);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(headerValue);
  if (Number.isFinite(date)) {
    const delta = date - Date.now();
    return delta > 0 ? delta : 0;
  }
  return undefined;
}

export interface HeaderLike {
  get(name: string): string | null;
}

/**
 * Map a non-2xx HTTP response to a typed error. `body` is the parsed JSON when
 * available, otherwise the raw text (possibly empty).
 */
export function apiErrorFromResponse(
  status: number,
  body: unknown,
  headers?: HeaderLike
): R1ApiError {
  const bodyError =
    body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
      ? String((body as { error: string }).error)
      : undefined;
  const code =
    body && typeof body === 'object' && typeof (body as { code?: unknown }).code === 'string'
      ? String((body as { code: string }).code)
      : undefined;

  let kind: ApiErrorKind;
  if (status === 401) kind = 'unauthorized';
  else if (status === 402) kind = 'payment_required';
  else if (status === 403) kind = isWelcomeRequiredBody(body) ? 'welcome_required' : 'forbidden';
  else if (status === 404) kind = 'not_found';
  else if (status === 409) kind = 'conflict';
  else if (status === 413) kind = 'payload_too_large';
  else if (status === 422) kind = 'invalid';
  else if (status === 429) kind = 'rate_limited';
  else if (status === 499) kind = 'cancelled';
  else if (status === 504) kind = 'timeout';
  else if (status >= 500) kind = 'server';
  else if (status >= 400) kind = 'invalid';
  else kind = 'unknown';

  return new R1ApiError({
    kind,
    status,
    code,
    message: bodyError ?? `Request failed (${status}).`,
    retryAfterMs: parseRetryAfterMs(headers?.get('retry-after') ?? null),
    requestId: headers?.get('x-request-id') ?? undefined,
    body,
  });
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = (error as { name?: string }).name;
  return name === 'AbortError';
}

/** Transport failure while the request never reached the server. */
export function networkError(error: unknown): R1ApiError {
  const detail = error instanceof Error ? error.message : String(error);
  return new R1ApiError({ kind: 'network', message: `Network request failed: ${detail}` });
}

export function cancelledError(): R1ApiError {
  return new R1ApiError({ kind: 'cancelled', status: 499, message: 'Request cancelled.' });
}

export function configurationError(problems: string[]): R1ApiError {
  return new R1ApiError({
    kind: 'configuration',
    message: `R1 mobile app is not configured. ${problems.join(' ')}`,
  });
}

export function timeoutError(): R1ApiError {
  return new R1ApiError({
    kind: 'timeout',
    status: 504,
    message: 'The request timed out. The server may still be working — retry to check.',
  });
}

/**
 * Whether retrying the same request could plausibly succeed. Used by the retry
 * controls; cancellations and 4xx validation problems are never retryable.
 */
export function isRetryable(error: unknown): boolean {
  if (!(error instanceof R1ApiError)) return false;
  switch (error.kind) {
    case 'network':
    case 'timeout':
    case 'server':
    case 'rate_limited':
      return true;
    default:
      return false;
  }
}

/**
 * i18n message key describing an error. Screens pass the key through `t()`;
 * provider/database detail is never shown verbatim to the user.
 */
export function errorMessageKey(error: unknown): string {
  const kind = error instanceof R1ApiError ? error.kind : 'unknown';
  return `error.${kind}`;
}