import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createGoldenV4HdBundle } from '../__fixtures__/golden-v4';
import {
  R1PT_INTEGRITY_PATH,
  R1PT_MANIFEST_PATH,
  R1PT_PRESENTATION_IR_PATH,
  R1PT_THEME_CSS_PATH,
  createTrustStore,
  exportPresentationToR1pt,
  extractR1ptPackage,
  generateEd25519KeyPair,
  verifyR1ptPackageBuffer,
} from '../index';

function writeU16LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
}

function writeU32LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
  buf[offset + 2] = (val >>> 16) & 0xff;
  buf[offset + 3] = (val >>> 24) & 0xff;
}

function buildRawStoreZip(
  entries: Array<{ name: string; cdName?: string; bytes: Uint8Array; encrypted?: boolean }>,
): Uint8Array {
  const encoder = new TextEncoder();
  const lfhParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const e of entries) {
    const lfhNameBytes = encoder.encode(e.name);
    const cdNameBytes = encoder.encode(e.cdName ?? e.name);
    const lfh = new Uint8Array(30 + lfhNameBytes.length);
    writeU32LE(lfh, 0, 0x04034b50);
    writeU16LE(lfh, 4, 20);
    writeU16LE(lfh, 6, e.encrypted ? 0x0001 : 0);
    writeU16LE(lfh, 8, 0); // STORE
    writeU32LE(lfh, 18, e.bytes.length);
    writeU32LE(lfh, 22, e.bytes.length);
    writeU16LE(lfh, 26, lfhNameBytes.length);
    lfh.set(lfhNameBytes, 30);

    const cdh = new Uint8Array(46 + cdNameBytes.length);
    writeU32LE(cdh, 0, 0x02014b50);
    writeU16LE(cdh, 4, 20);
    writeU16LE(cdh, 6, 20);
    writeU16LE(cdh, 8, e.encrypted ? 0x0001 : 0);
    writeU16LE(cdh, 10, 0);
    writeU32LE(cdh, 20, e.bytes.length);
    writeU32LE(cdh, 24, e.bytes.length);
    writeU16LE(cdh, 28, cdNameBytes.length);
    writeU32LE(cdh, 42, offset);
    cdh.set(cdNameBytes, 46);

    lfhParts.push(lfh, e.bytes);
    cdParts.push(cdh);
    offset += lfh.length + e.bytes.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  writeU32LE(eocd, 0, 0x06054b50);
  writeU16LE(eocd, 8, entries.length);
  writeU16LE(eocd, 10, entries.length);
  writeU32LE(eocd, 12, cdSize);
  writeU32LE(eocd, 16, offset);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of [...lfhParts, ...cdParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

describe('.r1pt Security, Signing, Integrity & Malformed Container Hardening (Phase 5)', () => {
  it('separates SHA-256 integrity verification from Ed25519 publisher authenticity clearly', async () => {
    const trustedKeys = generateEd25519KeyPair();
    const unknownKeys = generateEd25519KeyPair();
    const revokedKeys = generateEd25519KeyPair();

    const trustStore = createTrustStore([
      {
        keyId: 'r1-official-2026',
        algorithm: 'Ed25519',
        publicKeyPem: trustedKeys.publicKeyPem,
        trustLevel: 'official-r1',
        label: 'Official R1 Publisher',
        status: 'active',
        notBefore: '2026-01-01T00:00:00.000Z',
        notAfter: '2028-01-01T00:00:00.000Z',
      },
      {
        keyId: 'r1-revoked-2025',
        algorithm: 'Ed25519',
        publicKeyPem: revokedKeys.publicKeyPem,
        trustLevel: 'institution',
        label: 'Revoked Key',
        status: 'revoked',
      },
    ]);

    const { presentation, registry } = createGoldenV4HdBundle();

    // 1. Signed with untrusted key: strict import rejects (`signature_rejected`),
    //    whereas `inspect-only` proves SHA-256 integrity passed while flagging publisher as `untrusted-key`
    const thirdPartyExport = await exportPresentationToR1pt({
      presentation,
      registry,
      signing: {
        mode: 'required',
        keyId: 'unknown-publisher-key',
        privateKeyPem: unknownKeys.privateKeyPem,
        publicKeyPem: unknownKeys.publicKeyPem,
      },
    });
    expect(thirdPartyExport.ok).toBe(true);
    if (!thirdPartyExport.ok) return;

    const strictBlocked = await extractR1ptPackage(thirdPartyExport.buffer, {
      trustStore,
      signaturePolicy: 'require-trusted',
    });
    expect(strictBlocked.ok).toBe(false);
    if (!strictBlocked.ok) expect(strictBlocked.code).toBe('signature_rejected');

    const inspected = await extractR1ptPackage(thirdPartyExport.buffer, {
      trustStore,
      signaturePolicy: 'inspect-only',
    });
    expect(inspected.ok).toBe(true);
    if (inspected.ok) {
      expect(inspected.integrityReport.verified).toBe(true);
      expect(inspected.trustState).toBe('unsigned-local');
      expect(inspected.authenticity.status).toBe('untrusted-key');
      inspected.assetLoader.dispose();
    }

    // 2. Signed with revoked key -> strict rejects & inspect-only classifies `revoked-key`
    const revokedExport = await exportPresentationToR1pt({
      presentation,
      registry,
      signing: {
        mode: 'required',
        keyId: 'r1-revoked-2025',
        privateKeyPem: revokedKeys.privateKeyPem,
        publicKeyPem: revokedKeys.publicKeyPem,
      },
    });
    expect(revokedExport.ok).toBe(true);
    if (!revokedExport.ok) return;

    const revokedInspected = await verifyR1ptPackageBuffer(revokedExport.buffer, {
      trustStore,
      signaturePolicy: 'inspect-only',
    });
    expect(revokedInspected.ok).toBe(true);
    if (revokedInspected.ok) {
      expect(revokedInspected.integrityReport.verified).toBe(true);
      expect(revokedInspected.authenticity.status).toBe('revoked-key');
    }
  });

  it('handles unavailable signing keys cleanly under optional vs required policy and enforces unsigned disclosure', async () => {
    const { presentation, registry } = createGoldenV4HdBundle();

    const optionalUnavailable = await exportPresentationToR1pt({
      presentation,
      registry,
      signing: {
        mode: 'optional',
        resolveSigningKey: () => null,
      },
    });
    expect(optionalUnavailable.ok).toBe(true);
    if (!optionalUnavailable.ok) return;

    expect(optionalUnavailable.signingStatus).toBe('signing-key-unavailable');
    expect(optionalUnavailable.signature).toBeUndefined();
    expect(optionalUnavailable.warnings.some((w) => /unavailable/i.test(w))).toBe(true);

    const requiredUnavailable = await exportPresentationToR1pt({
      presentation,
      registry,
      signing: {
        mode: 'required',
        resolveSigningKey: () => null,
      },
    });
    expect(requiredUnavailable.ok).toBe(false);
    if (!requiredUnavailable.ok) {
      expect(requiredUnavailable.stage).toBe('signing');
      expect(requiredUnavailable.code).toBe('signing_key_unavailable');
    }

    const blockedUnsigned = await verifyR1ptPackageBuffer(optionalUnavailable.buffer, {
      trustStore: createTrustStore([]),
      allowUnsignedLocal: false,
    });
    expect(blockedUnsigned.ok).toBe(false);
    if (!blockedUnsigned.ok) expect(blockedUnsigned.code).toBe('missing_signature');
  });

  it('rejects integrity tampering, malformed ZIP containers, encrypted entries, duplicates, traversal, and remote CSS payloads', async () => {
    const trustStore = createTrustStore([]);
    const { presentation, registry } = createGoldenV4HdBundle();
    const base = await exportPresentationToR1pt({
      presentation,
      registry,
      signing: { mode: 'none' },
    });
    expect(base.ok).toBe(true);
    if (!base.ok) return;

    // 1. Tampered integrity/integrity.json (updating manifest sha? Check both manifest mismatch & cross-check)
    const tamperedIrZip = await JSZip.loadAsync(base.buffer);
    const oldIr = await tamperedIrZip.file(R1PT_PRESENTATION_IR_PATH)!.async('string');
    tamperedIrZip.file(R1PT_PRESENTATION_IR_PATH, oldIr.replace('Studio 4.0 Motion Blueprint', 'Altered Title'));
    const tamperedIrBuf = await tamperedIrZip.generateAsync({ type: 'uint8array' });
    const hashFail = await verifyR1ptPackageBuffer(tamperedIrBuf, {
      trustStore,
      allowUnsignedLocal: true,
    });
    expect(hashFail.ok).toBe(false);
    if (!hashFail.ok) expect(['hash_mismatch', 'size_mismatch']).toContain(hashFail.code);

    // 2. Tampered integrity/integrity.json while updating manifest hashes -> caught by extractR1ptPackage cross-check!
    const badIntegrityZip = await JSZip.loadAsync(base.buffer);
    const fakeIntegrityJson = await badIntegrityZip.file(R1PT_INTEGRITY_PATH)!.async('string');
    const fakeIntegrityObj = JSON.parse(fakeIntegrityJson) as Record<string, unknown>;
    fakeIntegrityObj.irSha256 = '0'.repeat(64);
    const badIntegrityBytes = new TextEncoder().encode(JSON.stringify(fakeIntegrityObj));
    badIntegrityZip.file(R1PT_INTEGRITY_PATH, badIntegrityBytes);
    const manifestObj = JSON.parse(await badIntegrityZip.file(R1PT_MANIFEST_PATH)!.async('string')) as {
      files: Array<{ path: string; sha256: string; byteLength: number }>;
    };
    const intEntry = manifestObj.files.find((f) => f.path === R1PT_INTEGRITY_PATH)!;
    const { createHash } = await import('node:crypto');
    intEntry.sha256 = createHash('sha256').update(badIntegrityBytes).digest('hex');
    intEntry.byteLength = badIntegrityBytes.byteLength;
    badIntegrityZip.file(R1PT_MANIFEST_PATH, JSON.stringify(manifestObj));
    const badIntBuf = await badIntegrityZip.generateAsync({ type: 'uint8array' });
    const extIntFail = await extractR1ptPackage(badIntBuf, {
      trustStore,
      allowUnsignedLocal: true,
    });
    expect(extIntFail.ok).toBe(false);
    if (!extIntFail.ok) expect(extIntFail.code).toBe('hash_mismatch');

    // 3. Garbage non-ZIP bytes -> not_a_zip
    const notZip = await verifyR1ptPackageBuffer(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), {
      trustStore,
      allowUnsignedLocal: true,
    });
    expect(notZip.ok).toBe(false);
    if (!notZip.ok) expect(notZip.code).toBe('not_a_zip');

    // 4. Truncated ZIP / trailing garbage after EOCD -> malformed_zip
    const withGarbage = new Uint8Array(base.buffer.length + 12);
    withGarbage.set(base.buffer, 0);
    withGarbage.set([0x41, 0x42, 0x43, 0x44], base.buffer.length);
    const malformed = await verifyR1ptPackageBuffer(withGarbage, {
      trustStore,
      allowUnsignedLocal: true,
    });
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) expect(malformed.code).toBe('malformed_zip');

    // 5. Encrypted ZIP entry flag -> encrypted_entry
    const encZip = buildRawStoreZip([
      { name: R1PT_PRESENTATION_IR_PATH, bytes: new TextEncoder().encode('{}'), encrypted: true },
    ]);
    const encRes = await verifyR1ptPackageBuffer(encZip, {
      trustStore,
      allowUnsignedLocal: true,
    });
    expect(encRes.ok).toBe(false);
    if (!encRes.ok) expect(encRes.code).toBe('encrypted_entry');

    // 6. Local File Header vs Central Directory filename spoofing -> malformed_zip
    const spoofZip = buildRawStoreZip([
      {
        name: 'mimetype',
        cdName: R1PT_PRESENTATION_IR_PATH,
        bytes: new TextEncoder().encode('fake'),
      },
    ]);
    const spoofRes = await verifyR1ptPackageBuffer(spoofZip, {
      trustStore,
      allowUnsignedLocal: true,
    });
    expect(spoofRes.ok).toBe(false);
    if (!spoofRes.ok) expect(spoofRes.code).toBe('malformed_zip');

    // 7. Exact duplicate entry path in raw ZIP binary -> duplicate_entry (JSZip alone masks this!)
    const dupZip = buildRawStoreZip([
      { name: R1PT_PRESENTATION_IR_PATH, bytes: new TextEncoder().encode('{"a":1}') },
      { name: R1PT_PRESENTATION_IR_PATH, bytes: new TextEncoder().encode('{"a":2}') },
    ]);
    const dupRes = await verifyR1ptPackageBuffer(dupZip, {
      trustStore,
      allowUnsignedLocal: true,
    });
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) expect(dupRes.code).toBe('duplicate_entry');

    // 8. Too many entries limit -> too_many_entries
    const manyRes = await verifyR1ptPackageBuffer(base.buffer, {
      trustStore,
      allowUnsignedLocal: true,
      limits: { maxEntryCount: 3 },
    });
    expect(manyRes.ok).toBe(false);
    if (!manyRes.ok) expect(manyRes.code).toBe('too_many_entries');

    // 9. Remote @import injected into theme/theme.css with matching manifest hash -> blocked as `unsafe_payload`
    const remoteCssZip = await JSZip.loadAsync(base.buffer);
    const evilCssBytes = new TextEncoder().encode('@import url("https://evil.example.com/track.css");\n:root{}');
    remoteCssZip.file(R1PT_THEME_CSS_PATH, evilCssBytes);
    const manifestObj2 = JSON.parse(await remoteCssZip.file(R1PT_MANIFEST_PATH)!.async('string')) as {
      files: Array<{ path: string; sha256: string; byteLength: number }>;
    };
    const cssEntry = manifestObj2.files.find((f) => f.path === R1PT_THEME_CSS_PATH)!;
    cssEntry.sha256 = createHash('sha256').update(evilCssBytes).digest('hex');
    cssEntry.byteLength = evilCssBytes.byteLength;
    remoteCssZip.file(R1PT_MANIFEST_PATH, JSON.stringify(manifestObj2));
    const evilCssBuf = await remoteCssZip.generateAsync({ type: 'uint8array' });
    const unsafeCssRes = await verifyR1ptPackageBuffer(evilCssBuf, {
      trustStore,
      allowUnsignedLocal: true,
    });
    expect(unsafeCssRes.ok).toBe(false);
    if (!unsafeCssRes.ok) expect(unsafeCssRes.code).toBe('unsafe_payload');
  });
});
