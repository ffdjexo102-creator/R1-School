import { describe, expect, it } from 'vitest';
import type { R1ptManifest } from '@r1/contracts';
import {
  PINNED_PUBLIC_KEYS,
  buildPlayerCspHeader,
  computeSha256Hex,
  generateEd25519KeyPair,
  sanitizeSvg,
  signManifest,
  validateZipEntries,
  verifyPackageAuthenticity,
  verifySha256Hex,
} from './index';

const baseManifest: Omit<R1ptManifest, 'signature'> = {
  schemaVersion: '3.2.1',
  minPlayerVersion: '3.2.1',
  deckId: 'deck-01',
  title: 'Security Test Deck',
  createdAt: '2026-12-19T00:00:00.000Z',
  assets: {},
  files: {
    'deck.json': computeSha256Hex(Buffer.from('{}')),
  },
};

describe('@r1/security — SHA-256, Ed25519, SVG sanitizer, CSP, ZIP guard', () => {
  it('computes and verifies SHA-256 digests in constant time', () => {
    const data = new Uint8Array(Buffer.from('r1-engine-v3.2.1'));
    const digest = computeSha256Hex(data);
    expect(verifySha256Hex(data, digest)).toBe(true);

    const tampered = new Uint8Array(data);
    tampered[0] = (tampered[0] ?? 0) ^ 0xff;
    expect(verifySha256Hex(tampered, digest)).toBe(false);
    expect(verifySha256Hex(data, 'not-a-hex')).toBe(false);
  });

  it('distinguishes VERIFIED_OFFICIAL, UNSIGNED_LOCAL, unknown key, invalid/malformed signature, and keeps PINNED_PUBLIC_KEYS empty', () => {
    expect(Object.keys(PINNED_PUBLIC_KEYS)).toHaveLength(0);

    const { publicKeyPem, privateKeyPem } = generateEd25519KeyPair();
    const pinned = { 'r1-official-2026': publicKeyPem };

    // 1. Unsigned
    expect(verifyPackageAuthenticity(baseManifest, pinned)).toEqual({ status: 'UNSIGNED_LOCAL' });

    // 2. Valid pinned signature
    const signed = signManifest(baseManifest, 'r1-official-2026', privateKeyPem);
    expect(verifyPackageAuthenticity(signed, pinned)).toEqual({
      status: 'VERIFIED_OFFICIAL',
      keyId: 'r1-official-2026',
    });

    // 3. Default unprovisioned PINNED_PUBLIC_KEYS NEVER trusts any signed archive
    const defaultCheck = verifyPackageAuthenticity(signed);
    expect(defaultCheck).toMatchObject({
      status: 'INVALID_SIGNATURE',
      reasonCode: 'UNKNOWN_KEY',
      keyId: 'r1-official-2026',
    });

    // 4. Tampered manifest -> INVALID_SIGNATURE (CRYPTO_VERIFICATION_FAILED)
    const tampered = { ...signed, title: 'Tampered Title' };
    expect(verifyPackageAuthenticity(tampered, pinned)).toMatchObject({
      status: 'INVALID_SIGNATURE',
      reasonCode: 'CRYPTO_VERIFICATION_FAILED',
      keyId: 'r1-official-2026',
    });

    // 5. Malformed signature bytes length -> INVALID_SIGNATURE (MALFORMED_SIGNATURE)
    const malformed = {
      ...signed,
      signature: { ...signed.signature!, value: Buffer.from('short').toString('base64') },
    };
    expect(verifyPackageAuthenticity(malformed, pinned)).toMatchObject({
      status: 'INVALID_SIGNATURE',
      reasonCode: 'MALFORMED_SIGNATURE',
      keyId: 'r1-official-2026',
    });

    // 6. Unknown keyId -> INVALID_SIGNATURE (UNKNOWN_KEY)
    const unknownKey = signManifest(baseManifest, 'untrusted-key', privateKeyPem);
    expect(verifyPackageAuthenticity(unknownKey, pinned)).toMatchObject({
      status: 'INVALID_SIGNATURE',
      reasonCode: 'UNKNOWN_KEY',
      keyId: 'untrusted-key',
    });

    // 7. Private key mistakenly supplied in pinned ring -> INVALID_SIGNATURE (VERIFICATION_ERROR)
    const privRing = verifyPackageAuthenticity(signed, { 'r1-official-2026': privateKeyPem });
    expect(privRing).toMatchObject({
      status: 'INVALID_SIGNATURE',
      reasonCode: 'VERIFICATION_ERROR',
      keyId: 'r1-official-2026',
    });
  });

  it('strips active XSS payloads, foreignObject, event handlers, and external URLs from SVG', () => {
    const dirty = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" onload="alert(1)">
        <script>alert('xss')</script>
        <foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><script>evil()</script></body></foreignObject>
        <image href="https://evil.example/tracker.png" onerror="alert(2)" />
        <a xlink:href="javascript:alert(3)"><rect width="10" height="10" style="fill:url(https://evil.example/x)" /></a>
        <use href="#safe-symbol" />
      </svg>
    `;
    const result = sanitizeSvg(dirty);
    expect(result.safe).toBe(false);
    expect(result.sanitizedSvg).not.toMatch(/<script/i);
    expect(result.sanitizedSvg).not.toMatch(/foreignObject/i);
    expect(result.sanitizedSvg).not.toMatch(/onload|onerror/i);
    expect(result.sanitizedSvg).not.toMatch(/javascript:/i);
    expect(result.sanitizedSvg).not.toMatch(/evil\.example/i);
    expect(result.sanitizedSvg).toContain('#safe-symbol');
  });

  it('builds the locked zero-trust Player CSP header', () => {
    const csp = buildPlayerCspHeader();
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("img-src 'self' blob: data:");
  });

  it('rejects traversal, duplicates, oversized images, oversized packages, and ZIP bombs', () => {
    expect(() =>
      validateZipEntries([
        { path: 'manifest.json', uncompressedBytes: 100 },
        { path: 'assets/media/a.webp', uncompressedBytes: 5000 },
      ]),
    ).not.toThrow();

    expect(() => validateZipEntries([{ path: '../escape.json', uncompressedBytes: 10 }])).toThrow();
    expect(() =>
      validateZipEntries([
        { path: 'deck.json', uncompressedBytes: 10 },
        { path: 'DECK.JSON', uncompressedBytes: 10 },
      ]),
    ).toThrow();
    expect(() =>
      validateZipEntries([{ path: 'assets/big.webp', uncompressedBytes: 2 * 1024 * 1024 + 1 }]),
    ).toThrow();
    expect(() =>
      validateZipEntries([{ path: 'deck.json', uncompressedBytes: 50 * 1024 * 1024 + 1 }]),
    ).toThrow();
    expect(() =>
      validateZipEntries([
        { path: 'deck.json', uncompressedBytes: 20 * 1024 * 1024, compressedBytes: 1024 },
      ]),
    ).toThrow();
  });
});
