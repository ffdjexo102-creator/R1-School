/**
 * R1 API client — URL building, the bearer-route allowlist and the honest
 * failure when the API origin is not configured.
 *
 * The Supabase client module is mocked: these assertions are about the HTTP
 * client's own logic, and the real module would drag in the whole auth stack.
 */

import { describe, expect, it, jest } from '@jest/globals';

import { AppError } from '../errors';
import {
  BEARER_SUPPORTED_ROUTES,
  assertBearerSupported,
  buildUrl,
  isBearerSupported,
} from '../client';

// Hoisted above the imports by babel-plugin-jest-hoist at transform time, so the
// module under test receives the stub. Declared after the imports to satisfy
// `import/first`.
jest.mock('@/lib/supabase/client', () => ({
  getAccessToken: jest.fn(async () => null),
}));

describe('buildUrl', () => {
  it('joins an origin and an absolute path', () => {
    expect(buildUrl('/api/plans/me', undefined, 'https://r1.test')).toBe(
      'https://r1.test/api/plans/me',
    );
  });

  it('normalises trailing slashes on the origin and a missing leading slash on the path', () => {
    expect(buildUrl('api/plans/me', undefined, 'https://r1.test///')).toBe(
      'https://r1.test/api/plans/me',
    );
  });

  it('appends only the defined query values, encoded', () => {
    const url = buildUrl(
      '/api/things',
      { page: 2, flag: true, q: 'a b', skip: undefined, gone: null },
      'https://r1.test',
    );
    expect(url).toBe('https://r1.test/api/things?page=2&flag=true&q=a+b');
    expect(url).not.toContain('skip');
    expect(url).not.toContain('gone');
  });

  it('omits the query separator when there is nothing to add', () => {
    expect(buildUrl('/api/things', {}, 'https://r1.test')).toBe('https://r1.test/api/things');
  });
});

describe('bearer route allowlist', () => {
  it('lists exactly the routes verified to accept a bearer token', () => {
    // If this ever needs to change, the server route must be updated first —
    // see docs/expo-mobile-agent-contract.md §API integration.
    expect([...BEARER_SUPPORTED_ROUTES]).toEqual(['/api/plans/me', '/api/plans/select']);
  });

  it('accepts an allowlisted path, with or without a query string', () => {
    expect(isBearerSupported('/api/plans/me')).toBe(true);
    expect(isBearerSupported('/api/plans/me?x=1')).toBe(true);
    expect(isBearerSupported('/api/plans/select')).toBe(true);
  });

  it('rejects everything else, including a prefix match', () => {
    expect(isBearerSupported('/api/plans')).toBe(false);
    expect(isBearerSupported('/api/plans/me/extra')).toBe(false);
    expect(isBearerSupported('/api/chat')).toBe(false);
    expect(isBearerSupported('/api/lessons/generate')).toBe(false);
  });

  it('throws a forbidden AppError for an unsupported route instead of 401ing later', () => {
    expect(() => assertBearerSupported('/api/chat')).toThrow(AppError);
    try {
      assertBearerSupported('/api/chat');
    } catch (error) {
      expect((error as AppError).kind).toBe('forbidden');
      expect((error as AppError).message).toContain('session cookie');
    }
  });

  it('does not throw for a supported route', () => {
    expect(() => assertBearerSupported('/api/plans/me')).not.toThrow();
  });
});