import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  IntegrityError,
  SignatureError,
  type DeckDocument,
  type DesignTokens,
} from '@r1/contracts';
import { buildR1ptPackage } from '@r1/packager';
import { generateEd25519KeyPair } from '@r1/security';
import { readR1ptPackageBrowser } from './browser-reader';

const tokens: DesignTokens = {
  palette: {
    primary: '#FAF8F5',
    secondary: '#1C1917',
    accent: '#166549',
    text: '#1C1917',
    mutedText: '#57534E',
    surface: '#FFFFFF',
    border: '#E7E5E4',
  },
  fonts: {
    latin: 'Inter',
    arabic: 'IBM Plex Sans Arabic',
  },
  baseRadiusPx: 12,
};

const deck: DeckDocument = {
  schemaVersion: '3.2.1',
  deckId: 'web-trust-audit',
  title: 'Trust Audit Deck',
  dir: 'ltr',
  slides: [
    {
      id: 's1',
      dir: 'ltr',
      elements: [
        {
          id: 'e1',
          primitive: 'HeroHeadline',
          gridArea: { colStart: 1, colSpan: 10, rowStart: 1, rowSpan: 2 },
          props: { title: 'Ed25519 Audit', align: 'start', emphasis: 'display' },
        },
      ],
    },
  ],
};

describe('@r1/web-play — Web Crypto Ed25519 trust states & SHA-256 independence', () => {
  it('distinguishes unsigned, unknown-key, invalid-signature, malformed-signature, and valid pinned signature', async () => {
    const { publicKeyPem, privateKeyPem } = generateEd25519KeyPair();
    const pinnedKeys = { 'test-audit-key': publicKeyPem };

    // 1. Unsigned package -> UNSIGNED_LOCAL (allowed when requireTrustedSignature is false)
    const unsigned = await buildR1ptPackage({
      deck,
      tokens,
      createdAt: '2026-12-19T00:00:00.000Z',
    });
    const loadedUnsigned = await readR1ptPackageBrowser(unsigned.bytes, { pinnedKeys });
    expect(loadedUnsigned.authenticity).toEqual({ status: 'UNSIGNED_LOCAL' });

    // Unsigned package blocked when requireTrustedSignature is true
    try {
      await readR1ptPackageBrowser(unsigned.bytes, { pinnedKeys, requireTrustedSignature: true });
      throw new Error('Expected SignatureError for unsigned package under strict policy');
    } catch (err) {
      expect(err).toBeInstanceOf(SignatureError);
      expect((err as SignatureError).details?.reasonCode).toBe('UNSIGNED_BLOCKED_BY_POLICY');
    }

    // 2. Valid pinned signature -> VERIFIED_OFFICIAL
    const signed = await buildR1ptPackage({
      deck,
      tokens,
      createdAt: '2026-12-19T00:00:00.000Z',
      signingKey: { keyId: 'test-audit-key', privateKeyPem },
    });
    const loadedSigned = await readR1ptPackageBrowser(signed.bytes, {
      pinnedKeys,
      requireTrustedSignature: true,
    });
    expect(loadedSigned.authenticity).toEqual({
      status: 'VERIFIED_OFFICIAL',
      keyId: 'test-audit-key',
    });

    // 3. Default empty pinnedKeys NEVER trusts a signed archive (UNKNOWN_KEY)
    try {
      await readR1ptPackageBrowser(signed.bytes);
      throw new Error('Expected SignatureError when pinnedKeys is empty');
    } catch (err) {
      expect(err).toBeInstanceOf(SignatureError);
      expect((err as SignatureError).details?.reasonCode).toBe('UNKNOWN_KEY');
    }

    // 4. Unknown keyId -> SignatureError (UNKNOWN_KEY)
    const unknownSigned = await buildR1ptPackage({
      deck,
      tokens,
      createdAt: '2026-12-19T00:00:00.000Z',
      signingKey: { keyId: 'other-key', privateKeyPem },
    });
    try {
      await readR1ptPackageBrowser(unknownSigned.bytes, { pinnedKeys });
      throw new Error('Expected SignatureError for unknown key');
    } catch (err) {
      expect(err).toBeInstanceOf(SignatureError);
      expect((err as SignatureError).details?.reasonCode).toBe('UNKNOWN_KEY');
    }

    // 5. Corrupted Ed25519 signature bytes (same keyId, valid manifest SHA-256) -> CRYPTO_VERIFICATION_FAILED
    const corruptSigZip = await JSZip.loadAsync(signed.bytes);
    const manifestJson = JSON.parse(await corruptSigZip.file('manifest.json')!.async('string'));
    const rawSig = Buffer.from(manifestJson.signature.value, 'base64');
    rawSig[0] = (rawSig[0] ?? 0) ^ 0xff;
    manifestJson.signature.value = rawSig.toString('base64');
    corruptSigZip.file('manifest.json', JSON.stringify(manifestJson));
    const corruptSigBytes = await corruptSigZip.generateAsync({ type: 'uint8array' });
    try {
      await readR1ptPackageBrowser(corruptSigBytes, { pinnedKeys });
      throw new Error('Expected SignatureError for corrupted signature');
    } catch (err) {
      expect(err).toBeInstanceOf(SignatureError);
      expect((err as SignatureError).details?.reasonCode).toBe('CRYPTO_VERIFICATION_FAILED');
    }

    // 6. Malformed signature length -> MALFORMED_SIGNATURE
    const shortSigZip = await JSZip.loadAsync(signed.bytes);
    const shortManifest = JSON.parse(await shortSigZip.file('manifest.json')!.async('string'));
    shortManifest.signature.value = Buffer.from('bad').toString('base64');
    shortSigZip.file('manifest.json', JSON.stringify(shortManifest));
    const shortSigBytes = await shortSigZip.generateAsync({ type: 'uint8array' });
    try {
      await readR1ptPackageBrowser(shortSigBytes, { pinnedKeys });
      throw new Error('Expected SignatureError for malformed signature');
    } catch (err) {
      expect(err).toBeInstanceOf(SignatureError);
      expect((err as SignatureError).details?.reasonCode).toBe('MALFORMED_SIGNATURE');
    }

    // 7. SHA-256 integrity verification fails independently on BOTH unsigned AND signed archives
    for (const candidate of [unsigned.bytes, signed.bytes]) {
      const tamZip = await JSZip.loadAsync(candidate);
      tamZip.file('deck.json', JSON.stringify({ ...deck, title: 'Tampered Payload' }));
      const tamperedBytes = await tamZip.generateAsync({ type: 'uint8array' });
      await expect(readR1ptPackageBrowser(tamperedBytes, { pinnedKeys })).rejects.toBeInstanceOf(
        IntegrityError,
      );
    }
  });
});
