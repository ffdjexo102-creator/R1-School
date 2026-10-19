/**
 * API error vocabulary.
 *
 * Every failure a screen can hit is normalised here, so a wrong mapping shows up
 * as the wrong state (an offline banner instead of a server error, say). The
 * status→kind table and the message-key mapping are therefore pinned exactly.
 */

import { describe, expect, it } from '@jest/globals';

import { AppError, describeForLog, isAbort, isNetworkFailure, kindForStatus } from '../errors';

describe('kindForStatus', () => {
  it('maps each meaningful status', () => {
    expect(kindForStatus(401)).toBe('unauthorized');
    expect(kindForStatus(403)).toBe('forbidden');
    expect(kindForStatus(404)).toBe('notFound');
    expect(kindForStatus(408)).toBe('timeout');
    expect(kindForStatus(504)).toBe('timeout');
    expect(kindForStatus(429)).toBe('rateLimited');
    expect(kindForStatus(500)).toBe('server');
    expect(kindForStatus(503)).toBe('server');
  });

  it('treats the remaining 4xx as validation and 3xx/2xx as unknown', () => {
    expect(kindForStatus(400)).toBe('validation');
    expect(kindForStatus(422)).toBe('validation');
    expect(kindForStatus(302)).toBe('unknown');
    expect(kindForStatus(200)).toBe('unknown');
  });
});

describe('AppError', () => {
  it('carries a kind and the matching catalogue key', () => {
    const error = new AppError('unauthorized', { status: 401 });
    expect(error.kind).toBe('unauthorized');
    expect(error.status).toBe(401);
    expect(error.messageKey).toBe('error.unauthorized');
    expect(error.name).toBe('AppError');
    expect(error).toBeInstanceOf(Error);
  });

  it('keeps a requestId for support without inventing one', () => {
    expect(new AppError('server', { requestId: 'req_123' }).requestId).toBe('req_123');
    expect(new AppError('server').requestId).toBeUndefined();
  });

  it('defaults the message to the kind and accepts a detail', () => {
    expect(new AppError('offline').message).toBe('offline');
    expect(new AppError('offline', { detail: 'Network request failed' }).message).toBe(
      'Network request failed',
    );
  });
});

describe('isNetworkFailure', () => {
  it('recognises React Native and fetch network failures', () => {
    expect(isNetworkFailure(new TypeError('Network request failed'))).toBe(true);
    expect(isNetworkFailure(new TypeError('fetch failed'))).toBe(true);
    expect(isNetworkFailure(new Error('Failed to fetch'))).toBe(false);
  });

  it('does not classify an abort as a network failure', () => {
    const abort = new Error('Aborted');
    abort.name = 'AbortError';
    expect(isNetworkFailure(abort)).toBe(false);
    expect(isAbort(abort)).toBe(true);
  });

  it('is safe on empty and primitive input', () => {
    expect(isNetworkFailure(null)).toBe(false);
    expect(isNetworkFailure(undefined)).toBe(false);
    expect(isNetworkFailure('boom')).toBe(false);
  });
});

describe('describeForLog', () => {
  it('summarises an AppError without leaking a token', () => {
    expect(describeForLog(new AppError('server', { status: 500 }))).toBe('AppError(server 500)');
    expect(describeForLog(new AppError('offline', { detail: 'secret' }))).toBe('AppError(offline)');
  });

  it('passes through plain errors and primitives', () => {
    expect(describeForLog(new TypeError('Network request failed'))).toBe(
      'TypeError: Network request failed',
    );
    expect(describeForLog('boom')).toBe('boom');
  });
});