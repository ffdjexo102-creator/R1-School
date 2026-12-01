/**
 * Uniform error vocabulary for the mobile data layer.
 *
 * Every failure a screen can hit — a dead network, a 401 after the refresh
 * token expired, a 500 from the API — is normalised into one shape with a
 * stable `kind` and a message key from the catalogue. Screens therefore render
 * `t(err.messageKey)` and never have to guess at a raw string, and the
 * offline/unauthorized branches are explicit rather than accidental.
 */

import type { MessageKey } from '@/lib/i18n/messages';

export type ErrorKind =
  | 'offline'
  | 'timeout'
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'rateLimited'
  | 'server'
  | 'validation'
  | 'unknown';

const MESSAGE_KEYS: Record<ErrorKind, MessageKey> = {
  offline: 'error.network',
  timeout: 'error.timeout',
  unauthorized: 'error.unauthorized',
  forbidden: 'error.forbidden',
  notFound: 'state.notFoundTitle',
  rateLimited: 'error.rateLimited',
  server: 'error.server',
  validation: 'error.unknown',
  unknown: 'error.unknown',
};

export class AppError extends Error {
  readonly kind: ErrorKind;
  readonly status?: number;
  readonly code?: string;
  readonly messageKey: MessageKey;
  /** Server-provided `requestId`, surfaced for support without leaking detail. */
  readonly requestId?: string;

  constructor(
    kind: ErrorKind,
    options: { status?: number; code?: string; detail?: string; requestId?: string } = {},
  ) {
    super(options.detail ?? kind);
    this.name = 'AppError';
    this.kind = kind;
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId;
    this.messageKey = MESSAGE_KEYS[kind];
  }
}

/** Pure: HTTP status → error kind. */
export function kindForStatus(status: number): ErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'notFound';
  if (status === 408 || status === 504) return 'timeout';
  if (status === 429) return 'rateLimited';
  if (status >= 500) return 'server';
  if (status >= 400) return 'validation';
  return 'unknown';
}

/**
 * Pure: is this a connectivity failure rather than a server verdict?
 * React Native reports fetch failures as `TypeError: Network request failed`;
 * an aborted timeout surfaces as `AbortError`.
 */
export function isNetworkFailure(error: unknown): boolean {
  const e = error as { name?: string; message?: string } | null | undefined;
  if (!e) return false;
  if (e.name === 'AbortError') return false;
  return (
    e.name === 'TypeError' ||
    typeof e.message === 'string' &&
      (e.message.includes('Network request failed') || e.message.includes('fetch failed'))
  );
}

export function isAbort(error: unknown): boolean {
  return (error as { name?: string } | null | undefined)?.name === 'AbortError';
}

/** Concrete, user-facing detail for logs. Never contains a token. */
export function describeForLog(error: unknown): string {
  if (error instanceof AppError) return `AppError(${error.kind}${error.status ? ` ${error.status}` : ''})`;
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}