/**
 * The SSR session-cookie bridge.
 *
 * These assertions pin the exact cookie the *installed* `@supabase/ssr@0.1.0`
 * writes, because the whole feature suite depends on the Next.js route
 * handlers recognising what we send. If a dependency bump changes the format
 * these tests must fail loudly rather than the app 401ing mysteriously.
 *
 * Fidelity reference: `node_modules/@supabase/ssr/dist/index.mjs`
 * (`createBrowserClient` → `serialize()` → `createChunks()`).
 */

import { describe, expect, it } from '@jest/globals';

import {
  buildSessionCookieHeader,
  clearSessionCookieHeader,
  createChunks,
  encodeCookieValue,
  projectRefFromUrl,
  sessionStorageKey,
  SSR_MAX_CHUNK_SIZE,
} from '../session-cookie';

const URL_ = 'https://pdioqpxvgiotuhkvbchj.supabase.co';

function session(extra: Record<string, unknown> = {}) {
  return {
    access_token: 'at-123',
    refresh_token: 'rt-456',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: 1_700_000_000,
    user: { id: 'user-1' },
    ...extra,
  };
}

describe('project key', () => {
  it('derives the project ref from the Supabase URL', () => {
    expect(projectRefFromUrl(URL_)).toBe('pdioqpxvgiotuhkvbchj');
  });

  it('builds the same cookie name supabase-js uses as its storage key', () => {
    expect(sessionStorageKey(URL_)).toBe('sb-pdioqpxvgiotuhkvbchj-auth-token');
  });

  it('degrades to the unsuffixed key rather than throwing on a bad URL', () => {
    expect(sessionStorageKey('not a url')).toBe('sb-auth-token');
  });
});

describe('value encoding', () => {
  it('encodes exactly like the cookie package serialize() path', () => {
    // encodeURIComponent output is *selectively* decoded again: `cookie`'s
    // encode() puts %23 (#), %26 (&), %2B (+), %3D (=), %5E (^), %60 (`) and
    // %7C (|) back, while parentheses are escaped. Reproducing this exactly is
    // what makes our header byte-identical to what @supabase/ssr writes.
    expect(encodeCookieValue('(a)#`%')).toBe('%28a%29#`%25');
    // %23 %24 %26 %2B %5E %60 %7C are all decoded back; %3D (=) and %20 stay.
    expect(encodeCookieValue('a&b=c|d^e')).toBe('a&b%3Dc|d^e');
    expect(encodeCookieValue('normal value')).toBe('normal%20value');
  });
});

describe('chunking', () => {
  it('returns a single unsuffixed cookie when the value fits the budget', () => {
    const chunks = createChunks('k', 'small-value');
    expect(chunks).toEqual([{ name: 'k', value: 'small-value' }]);
  });

  it('splits an oversized value into numbered chunks within the budget', () => {
    const value = JSON.stringify(session({ user: { id: 'x'.repeat(5000) } }));
    const chunks = createChunks('k', value);

    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((chunk, index) => {
      expect(chunk.name).toBe(`k.${index}`);
      expect(encodeURIComponent(chunk.value).length).toBeLessThanOrEqual(SSR_MAX_CHUNK_SIZE);
    });

    // Chunk boundaries must reassemble into the original string — an escaped
    // '%' split across chunks would decode into garbage and 401.
    expect(chunks.map((c) => c.value).join('')).toBe(value);
  });

  it('never splits a percent-escape sequence', () => {
    const value = '%'.repeat(SSR_MAX_CHUNK_SIZE * 2);
    const chunks = createChunks('k', value);
    for (const chunk of chunks) {
      expect(() => decodeURIComponent(encodeURIComponent(chunk.value))).not.toThrow();
    }
    expect(chunks.map((c) => c.value).join('')).toBe(value);
  });

  it('honours an explicit budget', () => {
    expect(createChunks('k', 'abcdef', 3).map((c) => c.name)).toEqual(['k.0', 'k.1']);
  });
});

describe('header assembly', () => {
  it('produces a name=value pair per chunk joined with "; "', () => {
    const header = buildSessionCookieHeader(session(), URL_);
    expect(header).toBe(
      `sb-pdioqpxvgiotuhkvbchj-auth-token=${encodeCookieValue(JSON.stringify(session()))}`,
    );
  });

  it('returns null when signed out, so callers can require auth honestly', () => {
    expect(buildSessionCookieHeader(null, URL_)).toBeNull();
    expect(buildSessionCookieHeader(undefined, URL_)).toBeNull();
    expect(buildSessionCookieHeader({}, URL_)).toBeNull();
  });

  it('clears every chunk on sign-out', () => {
    const header = clearSessionCookieHeader(URL_);
    expect(header).toContain('sb-pdioqpxvgiotuhkvbchj-auth-token=');
    expect(header).toContain('sb-pdioqpxvgiotuhkvbchj-auth-token.3=');
    expect(header.split('; ')).toHaveLength(9);
  });
});
