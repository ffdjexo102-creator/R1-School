import { describe, expect, it } from 'vitest';
import {
  MAX_SHARE_TOKEN_LENGTH,
  MIN_SHARE_TOKEN_LENGTH,
  decryptPublicToken,
  encryptPublicToken,
  hashPublicToken,
  isPublicTokenShape,
  isUsingDevelopmentShareKey,
  newPublicToken,
} from './share-token-server';

// The public secret of a shared deck is a capability. These tests pin the
// properties the whole sharing system relies on: unpredictable, hashable,
// recoverable by the owner and impossible to forge from a leaked hash.

describe('public share tokens', () => {
  it('mints 256 bits of entropy in a URL-safe shape', () => {
    const a = newPublicToken();
    const b = newPublicToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(MIN_SHARE_TOKEN_LENGTH);
    expect(a.length).toBeLessThanOrEqual(MAX_SHARE_TOKEN_LENGTH);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
    // base64url of 32 bytes -> 43 characters.
    expect(a).toHaveLength(43);
  });

  it('mints unique tokens in bulk', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i += 1) seen.add(newPublicToken());
    expect(seen.size).toBe(2000);
  });

  it('hashes deterministically and never leaks the secret', () => {
    const token = newPublicToken();
    const hash = hashPublicToken(token);
    expect(hash).toBe(hashPublicToken(token));
    expect(hash).toHaveLength(64);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    expect(hashPublicToken(newPublicToken())).not.toBe(hash);
  });

  it('round-trips the secret through the owner-facing encryption', () => {
    const token = newPublicToken();
    const cipher = encryptPublicToken(token);
    expect(cipher).not.toContain(token);
    expect(cipher.startsWith('v1.')).toBe(true);
    expect(decryptPublicToken(cipher)).toBe(token);
  });

  it('never returns the same ciphertext twice', () => {
    const token = newPublicToken();
    expect(encryptPublicToken(token)).not.toBe(encryptPublicToken(token));
  });

  it('fails closed on a tampered ciphertext', () => {
    const token = newPublicToken();
    const cipher = encryptPublicToken(token);
    const parts = cipher.split('.');
    const tampered = [parts[0], parts[1], parts[2], parts[3].slice(0, -2) + 'xy'].join('.');
    expect(decryptPublicToken(tampered)).toBeNull();
    expect(decryptPublicToken('not-a-cipher')).toBeNull();
    expect(decryptPublicToken('')).toBeNull();
  });

  it('rejects anything that is not a minted secret', () => {
    expect(isPublicTokenShape('short')).toBe(false);
    expect(isPublicTokenShape('a'.repeat(200))).toBe(false);
    expect(isPublicTokenShape('has spaces in it here')).toBe(false);
    expect(isPublicTokenShape(42)).toBe(false);
    expect(isPublicTokenShape(undefined)).toBe(false);
    expect(isPublicTokenShape(newPublicToken())).toBe(true);
  });

  it('reports when it runs without a real server secret', () => {
    // The dev fallback exists so a local box still runs; it is flagged so the
    // deployment can be audited.
    expect(typeof isUsingDevelopmentShareKey()).toBe('boolean');
  });
});
