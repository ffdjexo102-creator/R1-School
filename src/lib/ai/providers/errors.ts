import type { ProviderErrorCategory } from './types';

const FALLBACK_ELIGIBLE: Record<ProviderErrorCategory, boolean> = {
  rate_limited: true,
  timeout: true,
  provider_unavailable: true,
  server_error: true,
  network_error: true,
  invalid_model: true,
  unknown: true,
  authentication_error: false,
  invalid_request: false,
  content_policy: false,
  cancelled: false,
};

const CATEGORY_MESSAGE: Record<ProviderErrorCategory, string> = {
  authentication_error:
    'The provider rejected the configured credentials. Check the API key for this connection.',
  invalid_model: 'The selected model is not available on this provider.',
  rate_limited: 'AI rate limit exceeded. Please wait a moment and try again.',
  timeout: 'The AI provider timed out. Please try again.',
  provider_unavailable: 'The AI provider is temporarily unavailable. Please try again shortly.',
  invalid_request: 'The request was rejected by the AI provider as invalid.',
  content_policy: 'The response was blocked by the provider safety filters. Please rephrase.',
  server_error: 'The AI provider returned an error. Please try again.',
  network_error: 'Could not reach the AI provider. Please check connectivity and try again.',
  cancelled: 'The request was cancelled.',
  unknown: 'The AI request failed. Please try again.',
};

const CATEGORY_STATUS: Record<ProviderErrorCategory, number> = {
  authentication_error: 401,
  invalid_model: 404,
  rate_limited: 429,
  timeout: 504,
  provider_unavailable: 503,
  invalid_request: 400,
  content_policy: 422,
  server_error: 502,
  network_error: 502,
  cancelled: 499,
  unknown: 500,
};

export interface ProviderErrorOptions {
  category: ProviderErrorCategory;
  status?: number;
  providerId?: string;
  modelId?: string;
  retryAfterMs?: number;
  cause?: unknown;
}

export class ProviderError extends Error {
  readonly category: ProviderErrorCategory;
  readonly status?: number;
  readonly providerId?: string;
  readonly modelId?: string;
  readonly retryAfterMs?: number;

  constructor(message: string, options: ProviderErrorOptions) {
    super(message);
    this.name = 'ProviderError';
    this.category = options.category;
    this.status = options.status;
    this.providerId = options.providerId;
    this.modelId = options.modelId;
    this.retryAfterMs = options.retryAfterMs;
    if (options.cause !== undefined) (this as { cause?: unknown }).cause = options.cause;
  }

  get clientStatus(): number {
    return CATEGORY_STATUS[this.category];
  }

  toClientMessage(): string {
    return CATEGORY_MESSAGE[this.category];
  }
}

export function isProviderError(err: unknown): err is ProviderError {
  return err instanceof ProviderError;
}

export function isFallbackEligible(category: ProviderErrorCategory): boolean {
  return FALLBACK_ELIGIBLE[category] === true;
}

export function clientMessageFor(err: unknown): string {
  if (isProviderError(err)) return err.toClientMessage();
  return CATEGORY_MESSAGE.unknown;
}

export function statusForError(err: unknown): number {
  if (isProviderError(err)) return err.clientStatus;
  return CATEGORY_STATUS.unknown;
}

interface ClassifyOptions {
  providerId?: string;
  modelId?: string;
  retryAfterMs?: number;
}

export function parseRetryAfterHeader(headerValue: string | null | undefined): number | undefined {
  if (!headerValue || typeof headerValue !== 'string') return undefined;
  const trimmed = headerValue.trim();
  if (!trimmed) return undefined;
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(60_000, Math.round(seconds * 1000));
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - Date.now();
    return delta > 0 ? Math.min(60_000, delta) : 0;
  }
  return undefined;
}

function bodyHints(bodyText: string): {
  contentPolicy: boolean;
  invalidModel: boolean;
  invalidKey: boolean;
  rateLimited: boolean;
} {
  const body = (bodyText || '').toLowerCase();
  return {
    contentPolicy:
      body.includes('safety') ||
      body.includes('blocked') ||
      body.includes('content_policy') ||
      body.includes('content policy') ||
      body.includes('prohibited') ||
      body.includes('recitation'),
    invalidModel:
      body.includes('model_not_found') ||
      body.includes('model not found') ||
      body.includes('not found: models/') ||
      body.includes('unknown model') ||
      body.includes('no such model') ||
      body.includes('does not exist') ||
      body.includes('unsupported model'),
    invalidKey:
      body.includes('api_key_invalid') ||
      body.includes('api key not valid') ||
      body.includes('invalid api key') ||
      body.includes('incorrect api key') ||
      body.includes('unauthenticated'),
    rateLimited: body.includes('resource_exhausted') || body.includes('quota'),
  };
}

export function classifyHttpStatus(
  status: number,
  bodyText = '',
  options: ClassifyOptions = {},
): ProviderError {
  const hints = bodyHints(bodyText);
  const base = { status, providerId: options.providerId, modelId: options.modelId };

  if (hints.invalidKey && (status === 400 || status === 401 || status === 403)) {
    return new ProviderError('Provider rejected the configured credentials.', {
      ...base,
      category: 'authentication_error',
    });
  }
  if (hints.contentPolicy && (status === 400 || status === 403 || status === 422)) {
    return new ProviderError('Provider blocked the request for policy reasons.', {
      ...base,
      category: 'content_policy',
    });
  }
  if (status === 401 || status === 403) {
    return new ProviderError('Provider rejected the configured credentials.', {
      ...base,
      category: hints.invalidModel ? 'invalid_model' : 'authentication_error',
    });
  }
  if (status === 404 || hints.invalidModel) {
    return new ProviderError('Model or endpoint not found on provider.', {
      ...base,
      category: 'invalid_model',
    });
  }
  if (status === 408) {
    return new ProviderError('Provider timed out.', { ...base, category: 'timeout' });
  }
  if (status === 429) {
    return new ProviderError('Provider rate limit exceeded.', {
      ...base,
      category: 'rate_limited',
      retryAfterMs: options.retryAfterMs ?? parseRetryAfter(bodyText),
    });
  }
  if (status === 502 || status === 503 || status === 504) {
    return new ProviderError('Provider temporarily unavailable.', {
      ...base,
      category: 'provider_unavailable',
      retryAfterMs: options.retryAfterMs,
    });
  }
  if (status >= 500) {
    return new ProviderError(`Provider server error (${status}).`, {
      ...base,
      category: 'server_error',
    });
  }
  if (status === 400 || status === 413 || status === 422) {
    if (hints.rateLimited && status === 400) {
      return new ProviderError('Provider quota exceeded.', { ...base, category: 'rate_limited' });
    }
    return new ProviderError('Provider rejected the request as invalid.', {
      ...base,
      category: 'invalid_request',
    });
  }
  return new ProviderError(`Unexpected provider response (${status}).`, {
    ...base,
    category: 'unknown',
  });
}

function parseRetryAfter(bodyText: string): number | undefined {
  const match = /retry[_-]?after["'\s:=]+(\d+)/i.exec(bodyText || '');
  if (!match) return undefined;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) ? seconds * 1000 : undefined;
}

export function toProviderError(err: unknown, options: ClassifyOptions = {}): ProviderError {
  if (isProviderError(err)) return err;
  const anyErr = err as { name?: string; message?: string; cause?: { code?: string } } | null;
  if (anyErr?.name === 'AbortError' || anyErr?.name === 'TimeoutError') {
    return new ProviderError('Request timed out or was cancelled.', {
      category: 'timeout',
      providerId: options.providerId,
      modelId: options.modelId,
      cause: err,
    });
  }
  const code = anyErr?.cause?.code;
  const message = typeof anyErr?.message === 'string' ? anyErr.message : '';
  if (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'EAI_AGAIN' ||
    message.includes('fetch failed') ||
    anyErr?.name === 'TypeError'
  ) {
    return new ProviderError('Could not reach the provider.', {
      category: 'network_error',
      providerId: options.providerId,
      modelId: options.modelId,
      cause: err,
    });
  }
  return new ProviderError(message || 'Unknown provider failure.', {
    category: 'unknown',
    providerId: options.providerId,
    modelId: options.modelId,
    cause: err,
  });
}

export function providerFailure(
  message: string,
  category: ProviderErrorCategory,
  options: ClassifyOptions & { status?: number; retryAfterMs?: number } = {},
): ProviderError {
  return new ProviderError(message, { ...options, category });
}
