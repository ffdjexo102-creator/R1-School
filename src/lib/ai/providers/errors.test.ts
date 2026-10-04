import { describe, expect, it } from 'vitest';
import {
  ProviderError,
  classifyHttpStatus,
  clientMessageFor,
  isFallbackEligible,
  isProviderError,
  providerFailure,
  statusForError,
  toProviderError,
} from './errors';

describe('classifyHttpStatus', () => {
  it('maps 401/403 to authentication_error (terminal)', () => {
    const err = classifyHttpStatus(401, 'nope');
    expect(err.category).toBe('authentication_error');
    expect(isFallbackEligible(err.category)).toBe(false);
    expect(err.clientStatus).toBe(401);
  });

  it('maps 404 and model-not-found bodies to invalid_model (fallback eligible)', () => {
    expect(classifyHttpStatus(404).category).toBe('invalid_model');
    const byBody = classifyHttpStatus(400, '{"error":{"code":"model_not_found"}}');
    expect(byBody.category).toBe('invalid_model');
    expect(isFallbackEligible(byBody.category)).toBe(true);
  });

  it('maps 408 to timeout and 429 to rate_limited with retry-after', () => {
    expect(classifyHttpStatus(408).category).toBe('timeout');
    const limited = classifyHttpStatus(429, 'retry-after: 30');
    expect(limited.category).toBe('rate_limited');
    expect(limited.retryAfterMs).toBe(30_000);
  });

  it('maps 502/503/504 to provider_unavailable and 5xx to server_error', () => {
    expect(classifyHttpStatus(502).category).toBe('provider_unavailable');
    expect(classifyHttpStatus(503).category).toBe('provider_unavailable');
    expect(classifyHttpStatus(504).category).toBe('provider_unavailable');
    expect(classifyHttpStatus(500).category).toBe('server_error');
    expect(classifyHttpStatus(599).category).toBe('server_error');
  });

  it('maps safety bodies on 400/403/422 to content_policy (terminal)', () => {
    const err = classifyHttpStatus(400, 'blocked for safety reasons');
    expect(err.category).toBe('content_policy');
    expect(isFallbackEligible(err.category)).toBe(false);
  });

  it('maps quota hints on 400 to rate_limited, plain 400/413/422 to invalid_request', () => {
    expect(classifyHttpStatus(400, 'RESOURCE_EXHAUSTED: quota exceeded').category).toBe('rate_limited');
    expect(classifyHttpStatus(400).category).toBe('invalid_request');
    expect(classifyHttpStatus(413).category).toBe('invalid_request');
    expect(classifyHttpStatus(422).category).toBe('invalid_request');
    expect(isFallbackEligible('invalid_request')).toBe(false);
  });

  it('never leaks upstream body text into client-facing messages', () => {
    const secret = 'sk-super-secret-upstream-detail';
    const err = classifyHttpStatus(500, secret);
    expect(err.toClientMessage()).toBe('The AI provider returned an error. Please try again.');
    expect(err.toClientMessage()).not.toContain(secret);
    expect(err.message).not.toContain(secret);
    const authErr = classifyHttpStatus(401, `${secret} invalid api key`);
    expect(authErr.message).not.toContain(secret);
    expect(authErr.toClientMessage()).not.toContain(secret);
  });
});

describe('toProviderError', () => {
  it('passes ProviderError through unchanged', () => {
    const original = providerFailure('x', 'rate_limited');
    expect(toProviderError(original)).toBe(original);
  });

  it('maps AbortError/TimeoutError to timeout', () => {
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    expect(toProviderError(abort).category).toBe('timeout');
    const timeout = new Error('timed out');
    timeout.name = 'TimeoutError';
    expect(toProviderError(timeout).category).toBe('timeout');
  });

  it('maps fetch/cause codes to network_error', () => {
    expect(toProviderError(new TypeError('fetch failed')).category).toBe('network_error');
    const refused = new Error('connect failed');
    (refused as { cause?: unknown }).cause = { code: 'ECONNREFUSED' };
    expect(toProviderError(refused).category).toBe('network_error');
    const dns = new Error('getaddrinfo');
    (dns as { cause?: unknown }).cause = { code: 'ENOTFOUND' };
    expect(toProviderError(dns).category).toBe('network_error');
  });

  it('falls back to unknown for generic errors', () => {
    expect(toProviderError(new Error('boom')).category).toBe('unknown');
    expect(toProviderError(null).category).toBe('unknown');
  });
});

describe('fallback eligibility policy', () => {
  it('keeps the approved eligible set', () => {
    for (const category of [
      'rate_limited',
      'timeout',
      'provider_unavailable',
      'server_error',
      'network_error',
      'invalid_model',
      'unknown',
    ] as const) {
      expect(isFallbackEligible(category)).toBe(true);
    }
  });

  it('keeps the approved terminal set (stops the whole chain)', () => {
    for (const category of [
      'authentication_error',
      'invalid_request',
      'content_policy',
      'cancelled',
    ] as const) {
      expect(isFallbackEligible(category)).toBe(false);
    }
  });
});

describe('error helpers', () => {
  it('clientMessageFor/statusForError degrade safely for non-ProviderError', () => {
    expect(clientMessageFor(new Error('internal'))).toBe(
      'The AI request failed. Please try again.',
    );
    expect(statusForError(new Error('internal'))).toBe(500);
  });

  it('isProviderError narrows correctly', () => {
    expect(isProviderError(providerFailure('x', 'timeout'))).toBe(true);
    expect(isProviderError(new Error('x'))).toBe(false);
  });

  it('clientStatus maps every category', () => {
    const statuses: Array<[ProviderError['category'], number]> = [
      ['authentication_error', 401],
      ['invalid_model', 404],
      ['rate_limited', 429],
      ['timeout', 504],
      ['provider_unavailable', 503],
      ['invalid_request', 400],
      ['content_policy', 422],
      ['server_error', 502],
      ['network_error', 502],
      ['cancelled', 499],
      ['unknown', 500],
    ];
    for (const [category, status] of statuses) {
      const err = new ProviderError('x', { category });
      expect(err.clientStatus).toBe(status);
    }
  });
});
