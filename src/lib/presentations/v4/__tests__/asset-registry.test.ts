import { describe, expect, it } from 'vitest';
import {
  AssetRegistry,
  auditPresentationAssets,
  deriveAssetId,
  inspectAssetBinary,
} from '../asset-registry';
import {
  makeUnsafeXssSvgBytes,
  makeValidJpegBytes,
  makeValidMp4Bytes,
  makeValidPngBytes,
  makeValidSvgBytes,
  makeValidWavBytes,
  makeValidWebpBytes,
  makeValidWoff2Bytes,
} from '../__fixtures__/binary-assets';
import { OFL_FONT_LICENSE, createGoldenV4HdBundle } from '../__fixtures__/golden-v4';

describe('Asset Registry & Integrity Validation (Phase 1)', () => {
  it('validates magic bytes and registers images, SVG graphics, licensed fonts, audio, and video', () => {
    const registry = new AssetRegistry();

    const png = registry.register({
      bytes: makeValidPngBytes(12, 8),
      declaredMime: 'image/png',
      filename: 'diagram.png',
    });
    const jpg = registry.register({
      bytes: makeValidJpegBytes(24, 16),
      declaredMime: 'image/jpeg',
      filename: 'photo.jpg',
    });
    const webp = registry.register({
      bytes: makeValidWebpBytes(8, 8),
      declaredMime: 'image/webp',
      filename: 'hero.webp',
    });
    const svg = registry.register({
      bytes: makeValidSvgBytes(),
      declaredMime: 'image/svg+xml',
      filename: 'logo.svg',
    });
    const font = registry.register({
      bytes: makeValidWoff2Bytes(3),
      declaredMime: 'font/woff2',
      filename: 'inter.woff2',
      license: OFL_FONT_LICENSE,
    });
    const wav = registry.register({
      bytes: makeValidWavBytes(),
      declaredMime: 'audio/wav',
      filename: 'cue.wav',
    });
    const mp4 = registry.register({
      bytes: makeValidMp4Bytes(5),
      declaredMime: 'video/mp4',
      filename: 'clip.mp4',
    });

    expect(png.category).toBe('image');
    expect(png.assetId).toBe(deriveAssetId(png.sha256));
    expect(png.dimensions).toEqual({ width: 12, height: 8 });
    expect(jpg.mimeType).toBe('image/jpeg');
    expect(webp.mimeType).toBe('image/webp');
    expect(svg.category).toBe('graphic');
    expect(svg.packagePath).toMatch(/^assets\/graphics\/[0-9a-f]{16}\.svg$/);
    expect(font.category).toBe('font');
    expect(font.license?.spdx).toBe('OFL-1.1');
    expect(wav.category).toBe('audio');
    expect(mp4.category).toBe('video');

    // Content-addressed deduplication returns identical record
    const pngDup = registry.register({
      bytes: makeValidPngBytes(12, 8),
      declaredMime: 'image/png',
      filename: 'renamed-copy.png',
    });
    expect(pngDup.assetId).toBe(png.assetId);
    expect(registry.listRecords()).toHaveLength(7);
  });

  it('rejects empty files, corrupted headers, MIME spoofing, and XSS SVGs', () => {
    expect(inspectAssetBinary(new Uint8Array(0)).ok).toBe(false);

    // Corrupted PNG (header claims PNG but truncated)
    const badPng = inspectAssetBinary(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00]), 'image/png', 'x.png');
    expect(badPng.ok).toBe(false);

    // MIME spoofing: PNG bytes claiming audio/wav
    const spoofed = inspectAssetBinary(makeValidPngBytes(), 'audio/wav', 'fake.wav');
    expect(spoofed.ok).toBe(false);
    if (!spoofed.ok) expect(spoofed.code).toBe('mime_mismatch');

    // Hostile XSS SVG with <script>
    const unsafeSvg = inspectAssetBinary(makeUnsafeXssSvgBytes(), 'image/svg+xml', 'evil.svg');
    expect(unsafeSvg.ok).toBe(false);
    if (!unsafeSvg.ok) expect(unsafeSvg.code).toBe('unsafe_graphic');
  });

  it('enforces font license requirements (ADR-007) during registration and pre-packaging audit', () => {
    const registry = new AssetRegistry();
    expect(() =>
      registry.register({
        bytes: makeValidWoff2Bytes(9),
        declaredMime: 'font/woff2',
        filename: 'commercial-restricted.woff2',
        license: {
          spdx: 'PROPRIETARY',
          embeddable: false,
          redistributionAllowed: false,
        },
      }),
    ).toThrow(/forbids embedding or redistribution/);

    // Register font without license metadata -> pre-packaging audit must flag it as missing_font_license
    const { presentation, registry: bundleReg } = createGoldenV4HdBundle();
    const unattestedReg = new AssetRegistry();
    for (const rec of bundleReg.listRecords()) {
      const bytes = bundleReg.getBytes(rec.assetId)!;
      unattestedReg.register({
        bytes,
        declaredMime: rec.mimeType,
        filename: rec.originalFilename,
        // Deliberately omit license on font
      });
    }
    const audit = auditPresentationAssets(presentation, unattestedReg);
    expect(audit.readyForPackaging).toBe(false);
    expect(audit.issues.some((i) => i.code === 'missing_font_license')).toBe(true);
  });

  it('resolves local asset references offline without Supabase or network URLs and detects tampering', () => {
    const { presentation, registry } = createGoldenV4HdBundle();
    const ready = auditPresentationAssets(presentation, registry);
    expect(ready.readyForPackaging).toBe(true);
    expect(ready.issues.filter((i) => i.severity === 'error')).toHaveLength(0);

    // Local ref resolution returns bytes and package path cleanly
    const imgRef = presentation.slides[0].elements.find((e) => e.id === 'el-v4-img')!.assetRef!;
    const resolved = registry.resolveLocalRef(imgRef);
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.packagePath).toMatch(/^assets\/images\/[0-9a-f]{16}\.png$/);
    }

    // Wrong category in AssetRef fails cleanly
    const wrongCategory = registry.resolveLocalRef({
      assetId: imgRef.assetId,
      category: 'font',
    });
    expect(wrongCategory.ok).toBe(false);
    if (!wrongCategory.ok) expect(wrongCategory.code).toBe('category_mismatch');

    // Unresolved remote Supabase signed URL triggers blocking packaging error
    const withRemoteUrl = structuredClone(presentation);
    withRemoteUrl.slides[0].elements.push({
      id: 'el-remote-leak',
      kind: 'image',
      x: 10,
      y: 10,
      w: 200,
      h: 120,
      rotation: 0,
      layerIndex: 99,
      locked: false,
      hidden: false,
      constraints: {},
      appearance: {},
      imageUrl: 'https://pdioqpxvgiotuhkvbchj.supabase.co/storage/v1/object/sign/presentation-images/secret.png?token=abc',
      metadata: {},
    });
    const remoteAudit = auditPresentationAssets(withRemoteUrl, registry);
    expect(remoteAudit.readyForPackaging).toBe(false);
    expect(remoteAudit.issues.some((i) => i.code === 'unresolved_remote_url')).toBe(true);

    // Mutated binary bytes detected by hash verification
    const manifest = registry.toLocalManifest();
    expect(() =>
      AssetRegistry.fromLocalManifest(manifest, (rec) => {
        const bytes = registry.getBytes(rec.assetId)!;
        if (rec.assetId === imgRef.assetId) {
          const mutated = new Uint8Array(bytes);
          mutated[mutated.length - 1] ^= 0xff;
          return mutated;
        }
        return bytes;
      }),
    ).toThrow(/SHA-256 mismatch/);
  });

  it('validates binary glTF (.glb) models and rejects corrupted or MIME-spoofed payloads', () => {
    const jsonText = '{"asset":{"version":"2.0"}} '; // 28 bytes (4-byte aligned)
    const jsonBytes = new TextEncoder().encode(jsonText);
    const totalLen = 12 + 8 + jsonBytes.byteLength;
    const glb = new Uint8Array(totalLen);
    const view = new DataView(glb.buffer);
    glb.set([0x67, 0x6c, 0x54, 0x46], 0); // 'glTF'
    view.setUint32(4, 2, true);
    view.setUint32(8, totalLen, true);
    view.setUint32(12, jsonBytes.byteLength, true);
    view.setUint32(16, 0x4e4f534a, true); // 'JSON'
    glb.set(jsonBytes, 20);

    const registry = new AssetRegistry();
    const rec = registry.register({
      bytes: glb,
      declaredMime: 'model/gltf-binary',
      filename: 'anatomy.glb',
    });
    expect(rec.category).toBe('model');
    expect(rec.mimeType).toBe('model/gltf-binary');
    expect(rec.packagePath).toMatch(/^assets\/models\/[0-9a-f]{16}\.glb$/);

    // Truncated glTF binary fails
    const truncated = glb.slice(0, 16);
    const truncCheck = inspectAssetBinary(truncated, 'model/gltf-binary', 'bad.glb');
    expect(truncCheck.ok).toBe(false);
    if (!truncCheck.ok) expect(truncCheck.code).toBe('corrupted');

    // PNG claiming model/gltf-binary fails MIME check
    const spoofed = inspectAssetBinary(makeValidPngBytes(), 'model/gltf-binary', 'fake.glb');
    expect(spoofed.ok).toBe(false);
    if (!spoofed.ok) expect(spoofed.code).toBe('mime_mismatch');
  });
});
