/**
 * Public runtime configuration.
 *
 * `isValidApiOrigin` guards a value a human types into `.env.local`, so it has
 * to reject the near-misses (a bare host, a `next build` placeholder, a
 * trailing-whitespace paste) without being clever about real URLs.
 */

import { describe, expect, it } from '@jest/globals';

import { IS_API_ORIGIN_CONFIGURED, SUPABASE_ANON_KEY, SUPABASE_URL, isValidApiOrigin } from '../env';

describe('isValidApiOrigin', () => {
  it('accepts http(s) origins', () => {
    expect(isValidApiOrigin('https://r1.example.com')).toBe(true);
    expect(isValidApiOrigin('http://localhost:3000')).toBe(true);
    expect(isValidApiOrigin('https://r1.example.com/')).toBe(true);
  });

  it('rejects a bare host, a non-http scheme and a placeholder', () => {
    expect(isValidApiOrigin('r1.example.com')).toBe(false);
    expect(isValidApiOrigin('ftp://r1.example.com')).toBe(false);
    expect(isValidApiOrigin('your-r1-deployment.example')).toBe(false);
    expect(isValidApiOrigin('')).toBe(false);
  });
});

describe('public Supabase config', () => {
  it('always resolves a URL and a publishable key (safe in a client bundle)', () => {
    expect(SUPABASE_URL).toMatch(/^https:\/\//);
    expect(SUPABASE_ANON_KEY.trim()).not.toBe('');
  });

  it('never carries a service-role secret into the bundle', () => {
    expect(SUPABASE_ANON_KEY).not.toMatch(/service_role/i);
    expect(SUPABASE_URL).not.toMatch(/service_role/i);
  });

  it('reports a boolean for whether the API origin is set', () => {
    expect(typeof IS_API_ORIGIN_CONFIGURED).toBe('boolean');
  });
});