import type { ApiErrorKind } from '@r1/contracts';

export interface StructuredApiError {
  status?: number;
  code?: string;
  message?: string;
  details?: unknown;
}

const RPD_PATTERN = /PerDay|QuotaExceeded|RequestsPerDay|\bRPD\b|daily\s+quota|quota\s+exceeded/i;
const RPM_PATTERN = /PerMinute|\bRPM\b|\bTPM\b|TokensPerMinute|rate\s*limit/i;
const NETWORK_PATTERN =
  /ECONNRESET|ETIMEDOUT|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|AbortError|TimeoutError|\boffline\b|fetch\s+failed|network\s+error|socket\s+hang\s+up/i;

function serializeError(err: unknown): { status?: number; text: string } {
  if (!err || typeof err !== 'object') {
    return { text: String(err ?? '') };
  }
  const obj = err as StructuredApiError;
  const status = typeof obj.status === 'number' ? obj.status : undefined;
  let detailsStr = '';
  try {
    detailsStr = obj.details !== undefined ? JSON.stringify(obj.details) : '';
  } catch {
    detailsStr = '';
  }
  const text = [obj.code ?? '', obj.message ?? '', detailsStr].join(' ');
  return { status, text };
}

/**
 * Deterministic API Error Classifier (Spec §4.1 Error Matrix).
 * Checks RPD BEFORE RPM on HTTP 429 so daily quota exhaustion is NEVER retried as RPM.
 */
export function classifyApiError(err: unknown): ApiErrorKind {
  const { status, text } = serializeError(err);

  if (status === 429 || /429/.test(text)) {
    // CRITICAL: RPD check MUST precede RPM check
    if (RPD_PATTERN.test(text)) {
      return 'QUOTA_EXHAUSTED_RPD';
    }
    if (RPM_PATTERN.test(text) || status === 429) {
      return 'RATE_LIMIT_RPM';
    }
  }

  if (status === 500 || status === 502 || status === 503 || status === 504) {
    return 'SERVICE_UNAVAILABLE';
  }
  if (/\b(?:500|502|503|504)\b/.test(text) && !NETWORK_PATTERN.test(text)) {
    return 'SERVICE_UNAVAILABLE';
  }

  if (NETWORK_PATTERN.test(text)) {
    return 'NETWORK_ERROR';
  }

  if (/schema|invalid\s+json|unexpected\s+token|zod/i.test(text)) {
    return 'SCHEMA_INVALID';
  }

  return 'NETWORK_ERROR';
}

/**
 * Returns the Unix timestamp (ms) of the next UTC midnight strictly after `nowMs`.
 */
export function nextUtcMidnightMs(nowMs: number): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
}
