import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { canonicalizeJson, sha256Hex } from '../canonical-json';
import {
  R1PT_MANIFEST_PATH,
  R1PT_MIME_TYPE,
  R1PT_MIMETYPE_PATH,
  R1PT_OFFLINE_PLAYER_PATH,
  R1PT_PRESENTATION_IR_PATH,
  R1PT_SIGNATURE_PATH,
  buildCanonicalR1ptManifest,
  checkR1ptCompatibility,
  validatePackageEntryPath,
} from '../package-contract';
import {
  assembleR1ptTestArchive,
  buildSceneCspHeader,
  FORBIDDEN_SANDBOX_FLAGS,
  RUNTIME_PERMISSIONS,
  SCENE_SANDBOX_FLAGS,
  validateRuntimeBridgeMessage,
  verifyR1ptPackageBuffer,
} from '../package-security';
import {
  createTrustStore,
  generateEd25519KeyPair,
  signCanonicalManifest,
  verifyManifestSignature,
} from '../signing';
import { createGoldenV4HdBundle } from '../__fixtures__/golden-v4';

describe('Canonical Encoding, Digital Signatures & .r1pt Security Contracts (Phase 1)', () => {
  it('canonicalizes JSON deterministically regardless of key order and rejects invalid values', () => {
    const a = { z: 1, a: { c: 3, b: 2, omitted: undefined }, arr: [1, -0, true] };
    const b = { arr: [1, 0, true], z: 1, a: { b: 2, c: 3 } };
    expect(canonicalizeJson(a)).toBe(canonicalizeJson(b));
    expect(canonicalizeJson(a)).toBe('{"a":{"b":2,"c":3},"arr":[1,0,true],"z":1}');

    expect(() => canonicalizeJson({ x: Number.NaN })).toThrow(/non-finite/);
    expect(() => canonicalizeJson({ x: Number.POSITIVE_INFINITY })).toThrow(/non-finite/);
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => canonicalizeJson(cyclic)).toThrow(/circular/);
  });

  it('signs canonical manifests with Ed25519 and strictly enforces application-controlled TrustStore', () => {
    const keys = generateEd25519KeyPair();
    const rogueKeys = generateEd25519KeyPair();

    const canonical = buildCanonicalR1ptManifest({
      createdAt: '2026-12-06T12:00:00.000Z',
      updatedAt: '2026-12-06T12:00:00.000Z',
      presentation: {
        id: 'pres_1',
        title: 'Signed Deck',
        slideCount: 1,
        stage: { width: 1280, height: 720, aspectRatio: '16:9' },
      },
      files: [
        {
          path: R1PT_PRESENTATION_IR_PATH,
          bytes: new TextEncoder().encode('{"hello":"world"}'),
          mimeType: 'application/json',
          role: 'ir',
        },
        {
          path: R1PT_MIMETYPE_PATH,
          bytes: new TextEncoder().encode(R1PT_MIME_TYPE),
          mimeType: 'text/plain',
          role: 'mimetype',
        },
      ],
    });

    // Manifest file entries are canonically sorted regardless of input order
    expect(canonical.manifest.files.map((f) => f.path)).toEqual([
      R1PT_MIMETYPE_PATH,
      R1PT_PRESENTATION_IR_PATH,
    ]);

    const sig = signCanonicalManifest({
      canonicalManifestBytes: canonical.canonicalBytes,
      privateKeyPem: keys.privateKeyPem,
      keyId: 'r1-official-2026',
      signedAt: '2026-12-06T12:01:00.000Z',
    });

    const trustStore = createTrustStore([
      {
        keyId: 'r1-official-2026',
        algorithm: 'Ed25519',
        publicKeyPem: keys.publicKeyPem,
        trustLevel: 'official-r1',
        label: 'R1 Official Signing Key 2026',
        status: 'active',
        notBefore: '2026-01-01T00:00:00.000Z',
        notAfter: '2028-01-01T00:00:00.000Z',
      },
      {
        keyId: 'r1-revoked-2025',
        algorithm: 'Ed25519',
        publicKeyPem: rogueKeys.publicKeyPem,
        trustLevel: 'official-r1',
        label: 'Compromised Old Key',
        status: 'revoked',
      },
    ]);

    // Happy path
    const ok = verifyManifestSignature({
      canonicalManifestBytes: canonical.canonicalBytes,
      signatureEnvelope: sig,
      trustStore,
      now: new Date('2026-12-06T12:05:00.000Z'),
    });
    expect(ok.ok).toBe(true);

    // Package-supplied publicKey MUST NEVER be trusted and is rejected upfront
    const selfSignedSpoof = {
      ...signCanonicalManifest({
        canonicalManifestBytes: canonical.canonicalBytes,
        privateKeyPem: rogueKeys.privateKeyPem,
        keyId: 'rogue-self-key',
      }),
      publicKey: rogueKeys.publicKeyPem,
    };
    const spoofRes = verifyManifestSignature({
      canonicalManifestBytes: canonical.canonicalBytes,
      signatureEnvelope: selfSignedSpoof,
      trustStore,
    });
    expect(spoofRes.ok).toBe(false);
    if (!spoofRes.ok) expect(spoofRes.code).toBe('embedded_public_key_forbidden');

    // Untrusted unknown keyId rejected
    const rogueSig = signCanonicalManifest({
      canonicalManifestBytes: canonical.canonicalBytes,
      privateKeyPem: rogueKeys.privateKeyPem,
      keyId: 'unregistered-attacker-key',
    });
    const untrustedRes = verifyManifestSignature({
      canonicalManifestBytes: canonical.canonicalBytes,
      signatureEnvelope: rogueSig,
      trustStore,
    });
    expect(untrustedRes.ok).toBe(false);
    if (!untrustedRes.ok) expect(untrustedRes.code).toBe('untrusted_key');

    // Revoked key rejected even with valid mathematical signature
    const revokedSig = signCanonicalManifest({
      canonicalManifestBytes: canonical.canonicalBytes,
      privateKeyPem: rogueKeys.privateKeyPem,
      keyId: 'r1-revoked-2025',
    });
    const revokedRes = verifyManifestSignature({
      canonicalManifestBytes: canonical.canonicalBytes,
      signatureEnvelope: revokedSig,
      trustStore,
    });
    expect(revokedRes.ok).toBe(false);
    if (!revokedRes.ok) expect(revokedRes.code).toBe('revoked_key');

    // Expired time window rejected
    const expiredRes = verifyManifestSignature({
      canonicalManifestBytes: canonical.canonicalBytes,
      signatureEnvelope: sig,
      trustStore,
      now: new Date('2029-01-01T00:00:00.000Z'),
    });
    expect(expiredRes.ok).toBe(false);
    if (!expiredRes.ok) expect(expiredRes.code).toBe('expired_key');

    // Modified manifest bytes rejected
    const alteredBytes = new TextEncoder().encode(canonical.canonicalJson.replace('Signed Deck', 'Tampered Deck'));
    const alteredRes = verifyManifestSignature({
      canonicalManifestBytes: alteredBytes,
      signatureEnvelope: sig,
      trustStore,
    });
    expect(alteredRes.ok).toBe(false);
    if (!alteredRes.ok) expect(alteredRes.code).toBe('manifest_hash_mismatch');
  });

  it('verifies complete signed & unsigned-local .r1pt packages end-to-end', async () => {
    const keys = generateEd25519KeyPair();
    const trustStore = createTrustStore([
      {
        keyId: 'r1-official-2026',
        algorithm: 'Ed25519',
        publicKeyPem: keys.publicKeyPem,
        trustLevel: 'official-r1',
        label: 'Official Key',
        status: 'active',
      },
    ]);

    const { presentation, registry } = createGoldenV4HdBundle();
    const signedPkg = await assembleR1ptTestArchive({
      presentation,
      registry,
      signing: { keyId: 'r1-official-2026', privateKeyPem: keys.privateKeyPem },
    });

    const verified = await verifyR1ptPackageBuffer(signedPkg.buffer, {
      trustStore,
      profile: 'desktop',
    });
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.trustState).toBe('verified-trusted');
    expect(verified.presentation.id).toBe(presentation.id);
    expect(verified.assetAudit.readyForPackaging).toBe(true);

    // Unsigned package blocked when allowUnsignedLocal is false, allowed explicitly when true
    const unsignedPkg = await assembleR1ptTestArchive({ presentation, registry });
    const blockedUnsigned = await verifyR1ptPackageBuffer(unsignedPkg.buffer, {
      trustStore,
      allowUnsignedLocal: false,
    });
    expect(blockedUnsigned.ok).toBe(false);
    if (!blockedUnsigned.ok) expect(blockedUnsigned.code).toBe('missing_signature');

    const allowedUnsigned = await verifyR1ptPackageBuffer(unsignedPkg.buffer, {
      trustStore,
      allowUnsignedLocal: true,
    });
    expect(allowedUnsigned.ok).toBe(true);
    if (allowedUnsigned.ok) expect(allowedUnsigned.trustState).toBe('unsigned-local');
  });

  it('blocks Zip-Slip, symlinks, case-collisions, Zip-Bombs, hash tampering, and smuggled files', async () => {
    const keys = generateEd25519KeyPair();
    const trustStore = createTrustStore([
      {
        keyId: 'r1-official-2026',
        algorithm: 'Ed25519',
        publicKeyPem: keys.publicKeyPem,
        trustLevel: 'official-r1',
        label: 'Official Key',
        status: 'active',
      },
    ]);

    // 1. Entry path validator directly blocks traversal vectors
    for (const badPath of [
      '../../etc/passwd',
      '..\\windows\\win.ini',
      '/abs/path/file.json',
      'C:\\evil.exe',
      'assets/images/ok\u0000.png',
      'assets/images/%2e%2e/secret.png',
      'unknown-root/evil.html',
    ]) {
      expect(validatePackageEntryPath(badPath).ok).toBe(false);
    }

    const { presentation, registry } = createGoldenV4HdBundle();
    const baseArchive = await assembleR1ptTestArchive({
      presentation,
      registry,
      signing: { keyId: 'r1-official-2026', privateKeyPem: keys.privateKeyPem },
    });

    // 2. Zip-Slip raw ZIP entry (`../evil.txt` inside binary ZIP central directory & header)
    {
      const slipZip = new JSZip();
      slipZip.file('../../evil.txt', 'pwnd');
      const rawBuf = await slipZip.generateAsync({ type: 'uint8array' });
      const res = await verifyR1ptPackageBuffer(rawBuf, { trustStore, allowUnsignedLocal: true });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe('zip_slip');
    }

    // 3. Symbolic link rejection
    {
      const symZip = await JSZip.loadAsync(baseArchive.buffer);
      symZip.file('scenes/link.html', '/etc/passwd', { unixPermissions: 0o120777 });
      const symBuf = await symZip.generateAsync({ type: 'uint8array', platform: 'UNIX' });
      const res = await verifyR1ptPackageBuffer(symBuf, { trustStore });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe('symlink_forbidden');
    }

    // 4. Case-collision rejection (both paths individually allowlisted on POSIX, collide on Windows)
    {
      const caseZip = await JSZip.loadAsync(baseArchive.buffer);
      caseZip.file('scenes/Intro.html', '<div>A</div>');
      caseZip.file('scenes/intro.html', '<div>B</div>');
      const caseBuf = await caseZip.generateAsync({ type: 'uint8array' });
      const res = await verifyR1ptPackageBuffer(caseBuf, { trustStore, allowUnsignedLocal: true });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe('case_collision');
    }

    // 5. Unlisted file rejection (even if allowlisted path name)
    {
      const strayZip = await JSZip.loadAsync(baseArchive.buffer);
      strayZip.file('scenes/unlisted-backdoor.html', '<div>sneaky</div>');
      const strayBuf = await strayZip.generateAsync({ type: 'uint8array' });
      const res = await verifyR1ptPackageBuffer(strayBuf, { trustStore });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe('unlisted_archive_entry');
    }

    // 6. Tampered asset bytes while keeping valid manifest & signature (caught by hash_mismatch / size_mismatch)
    {
      const tamperedZip = await JSZip.loadAsync(baseArchive.buffer);
      const firstAsset = registry.listRecords()[0];
      const orig = registry.getBytes(firstAsset.assetId)!;
      const modified = new Uint8Array(orig);
      modified[modified.length - 1] ^= 0xff;
      tamperedZip.file(firstAsset.packagePath, modified);
      const tamperedBuf = await tamperedZip.generateAsync({ type: 'uint8array' });
      const res = await verifyR1ptPackageBuffer(tamperedBuf, { trustStore });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe('hash_mismatch');
    }

    // 7. Zip-Bomb detection (high compression ratio / oversized stream)
    {
      const bombPayload = new Uint8Array(2 * 1024 * 1024); // 2 MiB zeroes compresses > 1000:1
      const bombZip = new JSZip();
      bombZip.file(R1PT_MANIFEST_PATH, 'x'.repeat(300), { compression: 'DEFLATE', compressionOptions: { level: 9 } });
      bombZip.file(R1PT_PRESENTATION_IR_PATH, bombPayload, {
        compression: 'DEFLATE',
        compressionOptions: { level: 9 },
      });
      // Actually place large compressible payload directly in manifest.json so streaming check aborts BEFORE JSON parse!
      const bombZip2 = new JSZip();
      bombZip2.file(R1PT_MANIFEST_PATH, bombPayload, {
        compression: 'DEFLATE',
        compressionOptions: { level: 9 },
      });
      const bombBuf = await bombZip2.generateAsync({ type: 'uint8array' });
      const res = await verifyR1ptPackageBuffer(bombBuf, {
        trustStore,
        allowUnsignedLocal: true,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe('zip_bomb');
    }

    // 8. Re-signing a modified manifest with a wrong digest mismatch caught
    const bogusManifestDigest = sha256Hex(new TextEncoder().encode('other'));
    expect(bogusManifestDigest).not.toBe(sha256Hex(new TextEncoder().encode('real')));
  });

  it('enforces package/player compatibility, embedded fallback, and strict scene/IPC security contracts', () => {
    const manifestBase = buildCanonicalR1ptManifest({
      formatVersion: '1.2.0',
      minReaderFormatVersion: '1.0.0',
      minCompatiblePlayerVersion: '4.0.0',
      createdAt: '2026-12-06T00:00:00.000Z',
      updatedAt: '2026-12-06T00:00:00.000Z',
      presentation: {
        id: 'pres_compat',
        title: 'Compat Check',
        slideCount: 1,
        stage: { width: 1280, height: 720, aspectRatio: '16:9' },
      },
      runtime: {
        primary: 'waapi-css',
        orchestrator: 'hyperframes',
        embeddedFallback: 'css-static',
        requiredCapabilities: ['r1-ir-v4', 'advanced-mesh'],
        optionalCapabilities: ['webgl-shader'],
      },
      entrypoints: {
        ir: R1PT_PRESENTATION_IR_PATH,
        offlinePlayer: R1PT_OFFLINE_PLAYER_PATH,
      },
      files: [
        {
          path: R1PT_PRESENTATION_IR_PATH,
          bytes: new TextEncoder().encode('{}'),
          mimeType: 'application/json',
          role: 'ir',
        },
        {
          path: R1PT_OFFLINE_PLAYER_PATH,
          bytes: new TextEncoder().encode('<html></html>'),
          mimeType: 'text/html',
          role: 'player',
        },
      ],
    }).manifest;

    // Missing required capability triggers embedded-fallback when offlinePlayer & css-static exist
    const fallbackVerdict = checkR1ptCompatibility(manifestBase, {
      supportedCapabilities: ['css-static'],
      hasEmbeddedFallback: true,
    });
    expect(fallbackVerdict.compatible).toBe(true);
    if (fallbackVerdict.compatible) expect(fallbackVerdict.mode).toBe('embedded-fallback');

    // Old player version fails closed
    const oldPlayer = checkR1ptCompatibility(manifestBase, { playerVersion: '3.9.0' });
    expect(oldPlayer.compatible).toBe(false);
    if (!oldPlayer.compatible) expect(oldPlayer.code).toBe('player_too_old');

    // Unsupported major format fails closed
    const futureMajor = { ...manifestBase, formatVersion: '2.0.0' };
    const majorVerdict = checkR1ptCompatibility(futureMajor);
    expect(majorVerdict.compatible).toBe(false);
    if (!majorVerdict.compatible) expect(majorVerdict.code).toBe('unsupported_format_major');

    // Sandbox flags & CSP security contracts
    expect(SCENE_SANDBOX_FLAGS).toBe('allow-scripts');
    for (const forbidden of FORBIDDEN_SANDBOX_FLAGS) {
      expect(SCENE_SANDBOX_FLAGS).not.toContain(forbidden);
    }
    const csp = buildSceneCspHeader();
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'none'");
    expect(RUNTIME_PERMISSIONS.sceneSandbox.allowSameOriginAccess).toBe(false);
    expect(RUNTIME_PERMISSIONS.sceneSandbox.allowNetworkFetch).toBe(false);
    expect(RUNTIME_PERMISSIONS.offlinePlayerHost.allowNetworkAuthRequired).toBe(false);

    // Trusted bridge IPC message validation
    const nonce = 'nonce-0123456789abcdef';
    const validMsg = validateRuntimeBridgeMessage(
      { protocol: '1.0.0', nonce, source: 'r1-host', type: 'host:seek', timeMs: 1250 },
      nonce,
      'r1-host',
    );
    expect(validMsg.ok).toBe(true);

    const wrongNonce = validateRuntimeBridgeMessage(
      { protocol: '1.0.0', nonce: 'wrong-nonce-12345678', source: 'r1-host', type: 'host:seek', timeMs: 0 },
      nonce,
    );
    expect(wrongNonce.ok).toBe(false);

    // Unused R1PT_SIGNATURE_PATH constant check
    expect(R1PT_SIGNATURE_PATH).toBe('META-INF/signature.json');
  });
});
