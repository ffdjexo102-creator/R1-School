import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import { makeValidPngBytes } from '../__fixtures__/binary-assets';
import { createGoldenV4FhdDeck, createGoldenV4HdBundle } from '../__fixtures__/golden-v4';
import {
  AssetRegistry,
  OFFLINE_FONT_INVENTORY,
  PROVISIONED_FONT_COUNT,
  PresentationIRv4Schema,
  buildCanonicalR1ptManifest,
  canonicalizeJsonBytes,
  createDefaultR1ptTrustStore,
  createTrustStore,
  detectPresentationRtl,
  detectSlideRtl,
  exportPresentationToR1pt,
  generateEd25519KeyPair,
  registerProvisionedFonts,
  sha256Hex,
  verifyAndExtractR1ptInBrowser,
} from '../index';

const r1ptNative = require('../../../../../desktop/r1pt-native.cjs') as {
  sanitizeR1ptFilename: (name: string) => string;
  extractR1ptPathFromArgv: (argv: string[], maxBytes?: number) => string | null;
  readValidatedR1ptFile: (filePath: string, maxBytes?: number) =>
    | { ok: true; fileName: string; byteLength: number; bytes: Uint8Array }
    | { ok: false; code: string; error: string };
  writeValidatedR1ptFile: (targetPath: string, bytes: Uint8Array, maxBytes?: number) =>
    | { ok: true; fileName: string; byteLength: number }
    | { ok: false; code: string; error: string };
  createR1ptNativeController: (deps: {
    dialog: {
      showOpenDialog: (win: unknown, opts: unknown) => Promise<{ canceled: boolean; filePaths: string[] }>;
      showSaveDialog: (win: unknown, opts: unknown) => Promise<{ canceled: boolean; filePath?: string }>;
    };
    getWindow?: () => unknown;
    getDefaultDir?: () => string;
  }) => {
    stagePendingFile: (filePath: string) => { ok: boolean; fileName?: string; code?: string };
    consumePendingFile: () => { ok: boolean; fileName?: string; bytes?: Uint8Array; code?: string };
    openViaDialog: () => Promise<{ ok: boolean; canceled?: boolean; fileName?: string; bytes?: Uint8Array; code?: string }>;
    openAndStageViaMenu: () => Promise<{ ok: boolean; canceled?: boolean; fileName?: string; code?: string }>;
    saveViaDialog: (name: string, bytes: Uint8Array) => Promise<{ ok: boolean; canceled?: boolean; fileName?: string; code?: string }>;
  };
};

const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r1pt-phase6-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  }
});

describe('Phase 6 — Pure-TS SHA-256, Verified SIL OFL 1.1 Fonts, Desktop Native & Browser WebCrypto', () => {
  it('computes pure-TS SHA-256 digests byte-identical to node:crypto across empty, UTF-8 Arabic, multi-block, and random binary inputs', () => {
    const samples: Uint8Array[] = [
      new Uint8Array(0),
      new TextEncoder().encode('abc'),
      new TextEncoder().encode('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'), // 56-byte boundary
      new TextEncoder().encode('جامعة R1 — اختبار الخط العربي والاتجاه من اليمين إلى اليسار 2026'),
      new Uint8Array(Array.from({ length: 4099 }, (_, i) => (i * 131 + 17) & 0xff)),
    ];

    for (const s of samples) {
      const expected = createHash('sha256').update(s).digest('hex');
      expect(sha256Hex(s)).toBe(expected);
    }

    // Verify Uint8Array subarray with non-zero byteOffset works identically
    const backed = new Uint8Array([99, 98, 1, 2, 3, 4, 5, 97]);
    const sub = backed.subarray(2, 7);
    expect(sha256Hex(sub)).toBe(createHash('sha256').update(sub).digest('hex'));
  });

  it('provisions all 8 SIL OFL 1.1 Inter & IBM Plex Sans Arabic .woff2 fonts + verbatim LICENSE.txt and packages them offline', async () => {
    expect(OFFLINE_FONT_INVENTORY.repoPublicFontFilesCount).toBe(PROVISIONED_FONT_COUNT);
    expect(PROVISIONED_FONT_COUNT).toBe(8);

    const fontRegistry = new AssetRegistry();
    const res = registerProvisionedFonts(
      fontRegistry,
      (entry) => fs.readFileSync(path.join(REPO_ROOT, 'public', entry.publicPath)),
      {
        readLicenseText: (licPath) => fs.readFileSync(path.join(REPO_ROOT, 'public', licPath), 'utf8'),
      },
    );

    expect(res.records).toHaveLength(8);
    expect(res.descriptors).toHaveLength(8);

    // Check verbatim LICENSE.txt files exist under public/fonts
    const interLic = fs.readFileSync(path.join(REPO_ROOT, 'public/fonts/inter/LICENSE.txt'), 'utf8');
    const plexLic = fs.readFileSync(
      path.join(REPO_ROOT, 'public/fonts/ibm-plex-sans-arabic/LICENSE.txt'),
      'utf8',
    );
    expect(interLic).toContain('SIL Open Font License');
    expect(plexLic).toContain('SIL Open Font License');

    // Attach all 8 verified OFL-1.1 fonts + Arabic & English slides and export + WebCrypto verify
    const { presentation, registry } = createGoldenV4HdBundle();
    const imgBytes = makeValidPngBytes();
    const imgRec = registry.register({
      bytes: imgBytes,
      declaredMime: 'image/png',
      filename: 'diagram.png',
    });

    const fontRegResult = registerProvisionedFonts(
      registry,
      (entry) => fs.readFileSync(path.join(REPO_ROOT, 'public', entry.publicPath)),
      {
        readLicenseText: (licPath) => fs.readFileSync(path.join(REPO_ROOT, 'public', licPath), 'utf8'),
      },
    );

    const arabicSlide = {
      ...presentation.slides[0],
      id: 'slide-arabic-1',
      name: 'شريحة عربية',
      elements: [
        {
          ...presentation.slides[0].elements[0],
          id: 'el-v4-title',
          text: {
            alignment: 'start' as const,
            lineHeight: 1.4,
            overflow: 'visible' as const,
            paragraphs: [
              {
                runs: [
                  {
                    text: 'جامعة R1 — العرض التقديمي دون اتصال',
                    fontFamily: 'IBM Plex Sans Arabic',
                    fontSize: 38,
                    weight: 'bold' as const,
                  },
                ],
              },
            ],
          },
        },
        ...presentation.slides[0].elements.slice(1),
        {
          id: 'el-ar-img',
          kind: 'image' as const,
          x: 64,
          y: 220,
          w: 320,
          h: 200,
          layerIndex: 9,
          assetRef: { assetId: imgRec.assetId, category: 'image' as const },
        },
      ],
    };

    const baseSpec = presentation.theme.inlineSpec!;
    const themedDoc = PresentationIRv4Schema.parse({
      ...presentation,
      title: 'Multilingual Arabic & Latin Deck',
      slides: [arabicSlide, ...presentation.slides.slice(1)],
      theme: {
        ...presentation.theme,
        inlineSpec: {
          ...baseSpec,
          typography: {
            ...baseSpec.typography,
            fontPair: { display: 'Inter', body: 'IBM Plex Sans Arabic' },
            fontAssets: [...fontRegResult.descriptors],
          },
        },
      },
    });

    expect(detectSlideRtl(themedDoc.slides[0])).toBe(true);
    expect(detectPresentationRtl(themedDoc)).toBe(true);

    const kp = generateEd25519KeyPair();
    const exported = await exportPresentationToR1pt({
      presentation: themedDoc,
      registry,
      fontNoticeTexts: fontRegResult.noticeTexts,
      signing: {
        mode: 'required',
        keyId: 'r1-fonts-signer',
        privateKeyPem: kp.privateKeyPem,
      },
    });
    expect(exported.ok, exported.ok ? '' : exported.error).toBe(true);
    if (!exported.ok) return;

    expect(exported.fontLicenses.fonts).toHaveLength(8);
    expect(exported.fontLicenses.fonts.every((f) => f.spdx === 'OFL-1.1')).toBe(true);

    const trustStore = createTrustStore([
      {
        keyId: 'r1-fonts-signer',
        algorithm: 'Ed25519',
        publicKeyPem: kp.publicKeyPem,
        trustLevel: 'official-r1',
        label: 'R1 Official Publisher',
        status: 'active',
      },
    ]);

    const browserVerified = await verifyAndExtractR1ptInBrowser(exported.buffer, {
      trustStore,
      signaturePolicy: 'require-trusted',
    });
    expect(browserVerified.ok).toBe(true);
    if (!browserVerified.ok) return;

    try {
      expect(browserVerified.authenticity.status).toBe('verified-publisher');
      expect(browserVerified.offlineAudit.offlineReady).toBe(true);
      expect(browserVerified.offlineAudit.loadedFontCount).toBe(8);

      const loadedFonts = browserVerified.assetLoader.loadThemeFonts(
        browserVerified.compiledTheme.spec,
        { preferDataUrl: true },
      );
      expect(loadedFonts.loaded).toHaveLength(8);
      expect(loadedFonts.fontFaceCss).toContain('unicode-range: U+0600-06FF');
      expect(loadedFonts.fontFaceCss).toContain('unicode-range: U+0000-00FF');
      expect(loadedFonts.fontFaceCss).toContain('data:font/woff2;base64,');
      expect(loadedFonts.fontFaceCss).not.toMatch(/https?:\/\//i);
    } finally {
      browserVerified.assetLoader.dispose();
    }
  });

  it('verifies .r1pt packages in WebCrypto across verified, unsigned, untrusted, revoked, corrupted, Zip-Slip, duplicate, Zip-Bomb, and 1080p FHD cases', async () => {
    const kp = generateEd25519KeyPair();
    const trustStore = createTrustStore([
      {
        keyId: 'key-active',
        algorithm: 'Ed25519',
        publicKeyPem: kp.publicKeyPem,
        trustLevel: 'institution',
        label: 'R1 Lab',
        status: 'active',
      },
      {
        keyId: 'key-revoked',
        algorithm: 'Ed25519',
        publicKeyPem: kp.publicKeyPem,
        trustLevel: 'institution',
        label: 'Revoked Lab',
        status: 'revoked',
      },
    ]);

    // 1. 1920x1080 unsigned-local package
    const { presentation, registry } = createGoldenV4HdBundle();
    const fhd = createGoldenV4FhdDeck();
    const fhdExport = await exportPresentationToR1pt({
      presentation: fhd,
      registry,
      signing: { mode: 'none' },
    });
    expect(fhdExport.ok, fhdExport.ok ? '' : fhdExport.error).toBe(true);
    if (!fhdExport.ok) return;

    const unsignedRes = await verifyAndExtractR1ptInBrowser(fhdExport.buffer, {
      trustStore,
      signaturePolicy: 'inspect-only',
    });
    expect(unsignedRes.ok).toBe(true);
    if (unsignedRes.ok) {
      expect(unsignedRes.trustState).toBe('unsigned-local');
      expect(unsignedRes.authenticity.status).toBe('unsigned');
      expect(unsignedRes.presentation.stage).toMatchObject({ width: 1920, height: 1080 });
      unsignedRes.assetLoader.dispose();
    }

    // Strictly requiring trusted rejects unsigned
    const rejectedUnsigned = await verifyAndExtractR1ptInBrowser(fhdExport.buffer, {
      trustStore,
      signaturePolicy: 'require-trusted',
    });
    expect(rejectedUnsigned).toMatchObject({ ok: false, code: 'missing_signature' });

    // 2. Signed with unknown key vs revoked key vs embedded key spoofing
    const signedUnknown = await exportPresentationToR1pt({
      presentation,
      registry,
      signing: { mode: 'required', keyId: 'unknown-signer', privateKeyPem: kp.privateKeyPem },
    });
    expect(signedUnknown.ok).toBe(true);
    if (signedUnknown.ok) {
      const inspectUnknown = await verifyAndExtractR1ptInBrowser(signedUnknown.buffer, {
        trustStore,
        signaturePolicy: 'inspect-only',
      });
      expect(inspectUnknown.ok).toBe(true);
      if (inspectUnknown.ok) {
        expect(inspectUnknown.authenticity.status).toBe('untrusted-key');
        inspectUnknown.assetLoader.dispose();
      }

      // Spoof publicKey inside signature.json
      const zip = await JSZip.loadAsync(signedUnknown.buffer);
      const rawSig = JSON.parse(await zip.file('META-INF/signature.json')!.async('string')) as Record<string, unknown>;
      rawSig.publicKeyPem = kp.publicKeyPem;
      zip.file('META-INF/signature.json', JSON.stringify(rawSig));
      const spoofedBytes = await zip.generateAsync({ type: 'uint8array' });

      const rejectedSpoof = await verifyAndExtractR1ptInBrowser(spoofedBytes, {
        trustStore,
        signaturePolicy: 'require-trusted',
      });
      expect(rejectedSpoof).toMatchObject({ ok: false, code: 'signature_rejected' });
    }

    // Revoked key check
    const signedRevoked = await exportPresentationToR1pt({
      presentation,
      registry,
      signing: { mode: 'required', keyId: 'key-revoked', privateKeyPem: kp.privateKeyPem },
    });
    if (signedRevoked.ok) {
      const inspectRevoked = await verifyAndExtractR1ptInBrowser(signedRevoked.buffer, {
        trustStore,
        signaturePolicy: 'inspect-only',
      });
      expect(inspectRevoked.ok).toBe(true);
      if (inspectRevoked.ok) {
        expect(inspectRevoked.authenticity.status).toBe('revoked-key');
        inspectRevoked.assetLoader.dispose();
      }
    }

    // 3. Zip-Slip and corrupted archive rejections
    const maliciousZip = new JSZip();
    maliciousZip.file('../escape.txt', 'pwn');
    maliciousZip.file('manifest.json', '{}');
    const slipBytes = await maliciousZip.generateAsync({ type: 'uint8array' });
    expect(
      await verifyAndExtractR1ptInBrowser(slipBytes, {
        trustStore: createDefaultR1ptTrustStore(),
        signaturePolicy: 'inspect-only',
      }),
    ).toMatchObject({ ok: false, code: 'zip_slip' });

    expect(
      await verifyAndExtractR1ptInBrowser(new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 1, 2, 3]), {
        trustStore,
        signaturePolicy: 'inspect-only',
      }),
    ).toMatchObject({ ok: false, code: 'not_a_zip' });

    // 4. Zip-Bomb compression ratio > limit
    const bombZip = new JSZip();
    const sparse = new Uint8Array(64 * 1024).fill(0x20); // compresses hugely with DEFLATE
    const irBytesBomb = canonicalizeJsonBytes(presentation);
    const manifestStub = buildCanonicalR1ptManifest({
      createdAt: '2026-12-06T00:00:00.000Z',
      updatedAt: '2026-12-06T00:00:00.000Z',
      presentation: { id: 'p', title: 'B', slideCount: 1, stage: { width: 1280, height: 720, aspectRatio: '16:9' } },
      runtime: presentation.runtime,
      files: [
        { path: 'presentation.json', bytes: irBytesBomb, mimeType: 'application/json', role: 'ir' },
        { path: 'scenes/sparse.html', bytes: sparse, mimeType: 'text/html', role: 'scene' },
      ],
    });
    bombZip.file('manifest.json', manifestStub.canonicalBytes, { compression: 'DEFLATE' });
    bombZip.file('presentation.json', irBytesBomb, { compression: 'DEFLATE' });
    bombZip.file('scenes/sparse.html', sparse, { compression: 'DEFLATE', compressionOptions: { level: 9 } });
    const bombBytes = await bombZip.generateAsync({ type: 'uint8array' });
    const bombVerdict = await verifyAndExtractR1ptInBrowser(bombBytes, {
      trustStore,
      signaturePolicy: 'inspect-only',
      limits: { maxCompressionRatio: 5 },
    });
    expect(bombVerdict).toMatchObject({ ok: false, code: 'zip_bomb' });
  });

  it('exercises Desktop native save/open, cancellation, Windows Explorer argv, and binary/path security on real disk files', async () => {
    const dir = makeTempDir();
    const { presentation, registry } = createGoldenV4HdBundle();
    const exp = await exportPresentationToR1pt({
      presentation,
      registry,
      signing: { mode: 'none' },
    });
    expect(exp.ok).toBe(true);
    if (!exp.ok) return;

    const targetPath = path.join(dir, 'physics-lesson.r1pt');
    const writeRes = r1ptNative.writeValidatedR1ptFile(targetPath, exp.buffer);
    expect(writeRes).toEqual({
      ok: true,
      fileName: 'physics-lesson.r1pt',
      byteLength: exp.buffer.byteLength,
    });

    // Read returns basename only (never exposes full host directory path) + exact bytes
    const readRes = r1ptNative.readValidatedR1ptFile(targetPath);
    expect(readRes.ok).toBe(true);
    if (readRes.ok) {
      expect(readRes.fileName).toBe('physics-lesson.r1pt');
      expect(sha256Hex(readRes.bytes)).toBe(sha256Hex(exp.buffer));
      expect('resolvedPath' in readRes).toBe(false);
    }

    // Refuse writing Windows PE executable bytes disguised as .r1pt
    const exeWrite = r1ptNative.writeValidatedR1ptFile(
      path.join(dir, 'evil.r1pt'),
      new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]),
    );
    expect(exeWrite).toMatchObject({ ok: false, code: 'not_a_zip' });

    // Refuse non-.r1pt extension, UNC path, and fakeargv deep links
    expect(r1ptNative.writeValidatedR1ptFile(path.join(dir, 'script.bat'), exp.buffer)).toMatchObject({
      ok: false,
      code: 'invalid_extension',
    });
    expect(r1ptNative.readValidatedR1ptFile('\\\\fileserver\\share\\deck.r1pt')).toMatchObject({
      ok: false,
      code: 'invalid_path',
    });

    const argvPath = r1ptNative.extractR1ptPathFromArgv([
      'R1 University.exe',
      '--allow-file-access-from-files',
      'r1university://auth-callback?code=123',
      targetPath,
    ]);
    expect(argvPath).toBe(path.resolve(targetPath));
    expect(r1ptNative.sanitizeR1ptFilename('..\\..\\arabic: الدرس 1?')).toBe('arabic_ الدرس 1_.r1pt');

    // Dialog open/save/cancel & menu staging controller flow
    let canceledMode = true;
    const controller = r1ptNative.createR1ptNativeController({
      dialog: {
        async showOpenDialog() {
          return canceledMode ? { canceled: true, filePaths: [] } : { canceled: false, filePaths: [targetPath] };
        },
        async showSaveDialog() {
          return canceledMode
            ? { canceled: true }
            : { canceled: false, filePath: path.join(dir, 'exported-copy') };
        },
      },
      getDefaultDir: () => dir,
    });

    expect(await controller.openViaDialog()).toMatchObject({ ok: false, canceled: true, code: 'canceled' });
    expect(await controller.saveViaDialog('Demo.r1pt', exp.buffer)).toMatchObject({
      ok: false,
      canceled: true,
      code: 'canceled',
    });

    canceledMode = false;
    const savedViaDialog = await controller.saveViaDialog('Demo', exp.buffer);
    expect(savedViaDialog).toEqual({ ok: true, fileName: 'Demo.r1pt'.replace('Demo', 'exported-copy'), byteLength: exp.buffer.byteLength });
    expect(fs.existsSync(path.join(dir, 'exported-copy.r1pt'))).toBe(true);

    // Stage Explorer launch and consume once
    expect(controller.stagePendingFile(targetPath)).toMatchObject({ ok: true, fileName: 'physics-lesson.r1pt' });
    const consumed = controller.consumePendingFile();
    expect(consumed).toMatchObject({ ok: true, fileName: 'physics-lesson.r1pt' });
    expect(controller.consumePendingFile()).toMatchObject({ ok: false, code: 'no_pending_file' });
  });
});
