import { describe, expect, it } from 'vitest';
import {
  classifyClientError,
  parseRequestUrl,
  summarizeSetCookieHeaders,
} from '../../../scripts/r1-server-diagnostics.mjs';

/**
 * Regression tests for the custom server's diagnostics module.
 *
 * Covers the three runtime-error families investigated on 2026-10-20:
 *   - DEP0169 (`url.parse`) — replaced by the WHATWG `URL` API in
 *     parseRequestUrl, while keeping the legacy object SHAPE Next 14's
 *     `handle(req, res, parsedUrl)` expects.
 *   - `large-set-cookie` — the historical warning (chunks ≈3307 + 1404 chars
 *     on /auth/callback) fired on EVERY normal login because the threshold
 *     summed ALL Set-Cookie headers. Chunked cookies are normal; only a
 *     single entry above the browser's per-cookie limit (~4093 B) is risky.
 *   - clientError ECONNRESET/ECONNABORTED — browser-side connection
 *     cancellations are labelled client-closed; real malformed requests
 *     (HPE_*) still get the 400 + detail treatment.
 */

describe('parseRequestUrl (WHATWG, legacy shape)', () => {
  it('parses pathname + query like url.parse(url, true)', () => {
    const parsed = parseRequestUrl('/auth/callback?code=abc&next=/community&v=42');
    expect(parsed.pathname).toBe('/auth/callback');
    expect(parsed.query).toEqual({ code: 'abc', next: '/community', v: '42' });
  });

  it('repeated query keys map to arrays (url.parse(url, true) semantics)', () => {
    const parsed = parseRequestUrl('/a?tag=x&tag=y');
    expect(parsed.query).toEqual({ tag: ['x', 'y'] });
  });

  it('decodes + as space and percent escapes like the legacy parser', () => {
    const parsed = parseRequestUrl('/s?q=hello+world&n=a%2Bb');
    expect(parsed.query).toEqual({ q: 'hello world', n: 'a+b' });
  });

  it('keys without values map to an empty string', () => {
    const parsed = parseRequestUrl('/a?flag&x=1');
    expect(parsed.query).toEqual({ flag: '', x: '1' });
  });

  it('handles a plain path without query', () => {
    const parsed = parseRequestUrl('/auth/login');
    expect(parsed.pathname).toBe('/auth/login');
    expect(parsed.query).toEqual({});
  });

  it('degrades gracefully for malformed targets (e.g. OPTIONS *)', () => {
    const parsed = parseRequestUrl('*');
    expect(parsed.pathname).toBe('*');
    expect(parsed.query).toEqual({});
  });

  it('handles undefined urls without throwing', () => {
    const parsed = parseRequestUrl(undefined);
    expect(parsed.pathname).toBe('');
    expect(parsed.query).toEqual({});
  });

  it('still parses absolute-form request targets', () => {
    const parsed = parseRequestUrl('http://localhost:3000/auth/callback?code=abc');
    expect(parsed.pathname).toBe('/auth/callback');
    expect(parsed.query).toEqual({ code: 'abc' });
  });
});

describe('summarizeSetCookieHeaders (per-cookie browser limit)', () => {
  const chunkedLogin = [
    'sb-pdioqpxvgiotuhkvbchj-auth-token.0=encodedSessionPart0; Path=/; HttpOnly; Max-Age=400d',
    'sb-pdioqpxvgiotuhkvbchj-auth-token.1=encodedSessionPart1; Path=/; HttpOnly; Max-Age=400d',
  ];

  it('treats the normal chunked login (/auth/callback ≈3307+1404 chars) as safe', () => {
    const result = summarizeSetCookieHeaders(chunkedLogin);
    expect(result.oversized).toEqual([]);
    expect(result.entries.map((e) => e.name)).toEqual([
      'sb-pdioqpxvgiotuhkvbchj-auth-token.0',
      'sb-pdioqpxvgiotuhkvbchj-auth-token.1',
    ]);
    expect(result.totalBytes).toBeGreaterThan(0);
  });

  it('flags ONE oversized Set-Cookie entry (browser would silently drop it)', () => {
    const giantCookiePrefix = 'x'.repeat(4000);
    const oneTooBig = [
      'sb-pdioqpxvgiotuhkvbchj-auth-token.0=nearLimitValueButOk; Path=/',
      `theme=${giantCookiePrefix}${giantCookiePrefix}; Path=/`, // > 3900 B
    ];
    const result = summarizeSetCookieHeaders(oneTooBig);
    expect(result.oversized).toHaveLength(1);
    expect(result.oversized[0].name).toBe('theme');
    expect(result.oversized[0].bytes).toBeGreaterThan(3900);
  });

  it('respects an explicit perCookieLimit', () => {
    const result = summarizeSetCookieHeaders(chunkedLogin, { perCookieLimit: 10 });
    expect(result.oversized).toHaveLength(2);
  });

  it('tolerates undefined / null entries', () => {
    const result = summarizeSetCookieHeaders(undefined as unknown as string[]);
    expect(result.entries).toEqual([]);
    expect(result.oversized).toEqual([]);
  });
});

describe('classifyClientError', () => {
  it('labels ECONNRESET as a benign client-closed event', () => {
    const result = classifyClientError({ name: 'Error', code: 'ECONNRESET', message: 'read ECONNRESET' });
    expect(result.kind).toBe('client-closed');
    expect(result.benign).toBe(true);
  });

  it('labels ECONNABORTED as a benign client-closed event', () => {
    const result = classifyClientError({ name: 'Error', code: 'ECONNABORTED', message: 'write ECONNABORTED' });
    expect(result.kind).toBe('client-closed');
    expect(result.benign).toBe(true);
  });

  it('keeps a real HTTP parse failure (HPE_*) as a 400-worthy malformed request', () => {
    const result = classifyClientError({
      name: 'Error',
      code: 'HPE_HEADER_OVERFLOW',
      message: 'Parse Error: Header overflow',
      rawPacket: Buffer.from('harmless-summary-bytes'),
    });
    expect(result.kind).toBe('malformed-request');
    expect(result.benign).toBe(false);
  });

  it('falls back to unknown for anything else', () => {
    const result = classifyClientError({ name: 'Error', code: 'ETIMEDOUT', message: 'socket timeout' });
    expect(result.kind).toBe('unknown');
    expect(result.benign).toBe(false);
  });
});
