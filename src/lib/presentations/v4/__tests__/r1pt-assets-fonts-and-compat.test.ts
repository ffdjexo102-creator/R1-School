import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { applyCommand } from '../../ops';
import { createPresentation, textFromString } from '../../schema';
import { createGoldenV4HdBundle } from '../__fixtures__/golden-v4';
import {
  AssetRegistry,
  createTrustStore,
  exportLegacyV3ToR1pt,
  exportPresentationToR1pt,
  exportV4ToLegacyV3Portable,
  importPresentationPackageOrLegacy,
  type FontLicenseMetadata,
} from '../index';
import {
  makeUnsafeXssSvgBytes,
  makeValidJpegBytes,
  makeValidPngBytes,
  makeValidSvgBytes,
  makeValidWavBytes,
  makeValidWebpBytes,
  makeValidWoff2Bytes,
} from '../__fixtures__/binary-assets';

const ARABIC_OFL_LICENSE: FontLicenseMetadata = {
  spdx: 'OFL-1.1',
  embeddable: true,
  redistributionAllowed: true,
  family: 'IBM Plex Sans Arabic',
  copyrightNotice: 'Copyright 2021 IBM Corp.',
};

const LATIN_OFL_LICENSE: FontLicenseMetadata = {
  spdx: 'OFL-1.1',
  embeddable: true,
  redistributionAllowed: true,
  family: 'Inter',
  copyrightNotice: 'Copyright 2020 The Inter Project Authors',
};

describe('.r1pt Assets, Latin/Arabic Fonts, Missing Assets & Legacy v3 Compat (Phase 5)', () => {
  it('collects PNG/JPEG/WebP/SVG/WAV assets cleanly while blocking missing binaries, executables, XSS SVGs, and remote URLs', async () => {
    const { presentation, registry } = createGoldenV4HdBundle();
    const jpgRec = registry.register({
      bytes: makeValidJpegBytes(32, 20),
      declaredMime: 'image/jpeg',
      filename: 'campus.jpg',
    });
    const webpRec = registry.register({
      bytes: makeValidWebpBytes(16, 16),
      declaredMime: 'image/webp',
      filename: 'thumb.webp',
    });

    const multiAssetDoc = {
      ...presentation,
      slides: [
        presentation.slides[0],
        {
          ...presentation.slides[1],
          elements: [
            ...presentation.slides[1].elements,
            {
              id: 'el-jpg',
              kind: 'image' as const,
              x: 40,
              y: 100,
              w: 320,
              h: 200,
              rotation: 0,
              layerIndex: 1,
              layerId: presentation.slides[1].layers[2].id,
              assetRef: { assetId: jpgRec.assetId, category: 'image' as const },
              fit: 'fill' as const,
            },
            {
              id: 'el-webp',
              kind: 'image' as const,
              x: 400,
              y: 100,
              w: 240,
              h: 240,
              rotation: 0,
              layerIndex: 2,
              layerId: presentation.slides[1].layers[2].id,
              assetRef: { assetId: webpRec.assetId, category: 'image' as const },
              fit: 'fit' as const,
            },
          ],
        },
      ],
    };

    const okRes = await exportPresentationToR1pt({
      presentation: multiAssetDoc,
      registry,
      signing: { mode: 'none' },
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(Object.keys(okRes.integrityArtifact.assetDigests)).toHaveLength(6);
    }

    // 1. Remote HTTPS image URL without local assetRef is blocked explicitly
    const remoteDoc = {
      ...presentation,
      slides: [
        {
          ...presentation.slides[0],
          elements: [
            ...presentation.slides[0].elements,
            {
              id: 'el-remote-img',
              kind: 'image' as const,
              x: 100,
              y: 200,
              w: 300,
              h: 200,
              rotation: 0,
              layerIndex: 3,
              imageUrl: 'https://cdn.example.com/unbundled-image.png',
            },
          ],
        },
      ],
    };
    const remoteErr = await exportPresentationToR1pt({ presentation: remoteDoc, registry });
    expect(remoteErr.ok).toBe(false);
    if (!remoteErr.ok) {
      expect(remoteErr.stage).toBe('asset-collection');
      expect(remoteErr.code).toBe('unresolved_remote_url');
    }

    // 2. Missing asset binary (never silently falling back to remote URL)
    const missingReg = new AssetRegistry();
    const missingErr = await exportPresentationToR1pt({
      presentation,
      registry: missingReg,
      strictRequiredFonts: true,
    });
    expect(missingErr.ok).toBe(false);
    if (!missingErr.ok) {
      expect(['missing_font_asset', 'missing_asset']).toContain(missingErr.code);
    }

    // 3. AssetRegistry itself blocks executable MZ payloads & XSS SVGs before export
    const peBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    expect(() =>
      registry.register({ bytes: peBytes, declaredMime: 'image/png', filename: 'malware.exe' }),
    ).toThrow(/rejected/i);
    expect(() =>
      registry.register({
        bytes: makeUnsafeXssSvgBytes(),
        declaredMime: 'image/svg+xml',
        filename: 'xss.svg',
      }),
    ).toThrow(/unsafe_graphic|rejected/i);

    // 4. Extracting a .r1pt package with a dropped asset fails cleanly as `missing_manifest_file`
    if (okRes.ok) {
      const brokenZip = await JSZip.loadAsync(okRes.buffer);
      brokenZip.remove(jpgRec.packagePath);
      const brokenBuf = await brokenZip.generateAsync({ type: 'uint8array' });
      const importBroken = await importPresentationPackageOrLegacy(brokenBuf, {
        trustStore: createTrustStore([]),
        allowUnsignedLocal: true,
      });
      expect(importBroken.ok).toBe(false);
      if (!importBroken.ok) {
        expect(importBroken.code).toBe('missing_manifest_file');
      }
    }
  });

  it('packages redistributable Latin and Arabic fonts with SPDX license files, rejects proprietary fonts, and handles optional fallbacks gracefully', async () => {
    const { presentation } = createGoldenV4HdBundle();
    const reg = new AssetRegistry();

    const pngRec = reg.register({
      bytes: makeValidPngBytes(16, 9),
      declaredMime: 'image/png',
      filename: 'hero-diagram.png',
    });
    const svgRec = reg.register({
      bytes: makeValidSvgBytes(),
      declaredMime: 'image/svg+xml',
      filename: 'vector-badge.svg',
    });
    const wavRec = reg.register({
      bytes: makeValidWavBytes(),
      declaredMime: 'audio/wav',
      filename: 'transition-cue.wav',
    });

    const latinFont = reg.register({
      bytes: makeValidWoff2Bytes(11),
      declaredMime: 'font/woff2',
      filename: 'inter-regular.woff2',
      license: LATIN_OFL_LICENSE,
    });
    const arabicFont = reg.register({
      bytes: makeValidWoff2Bytes(22),
      declaredMime: 'font/woff2',
      filename: 'ibm-plex-sans-arabic-regular.woff2',
      license: ARABIC_OFL_LICENSE,
    });

    const bilingualDoc = {
      ...presentation,
      theme: {
        ...presentation.theme,
        inlineSpec: {
          ...presentation.theme.inlineSpec!,
          typography: {
            ...presentation.theme.inlineSpec!.typography,
            fontAssets: [
              {
                family: 'Inter',
                weight: 400 as const,
                style: 'normal' as const,
                assetId: latinFont.assetId,
                licenseSpdx: 'OFL-1.1',
                embeddable: true,
                fallbackStack: 'Inter, system-ui, sans-serif',
              },
              {
                family: 'IBM Plex Sans Arabic',
                weight: 400 as const,
                style: 'normal' as const,
                assetId: arabicFont.assetId,
                licenseSpdx: 'OFL-1.1',
                embeddable: true,
                fallbackStack: '"IBM Plex Sans Arabic", "Segoe UI", sans-serif',
              },
              {
                // Optional system-only font without binary -> graceful system fallback
                family: 'Charter',
                weight: 700 as const,
                style: 'normal' as const,
                embeddable: false,
                fallbackStack: '"Charter", "Georgia", serif',
              },
            ],
          },
        },
      },
      slides: [
        {
          ...presentation.slides[0],
          elements: [
            presentation.slides[0].elements[0],
            { ...presentation.slides[0].elements[1], assetRef: { assetId: pngRec.assetId, category: 'image' as const } },
            { ...presentation.slides[0].elements[2], assetRef: { assetId: svgRec.assetId, category: 'graphic' as const } },
          ],
        },
        {
          ...presentation.slides[1],
          elements: [
            { ...presentation.slides[1].elements[0], assetRef: { assetId: wavRec.assetId, category: 'audio' as const } },
          ],
        },
      ],
      assets: { manifestVersion: '1.0.0' as const, assets: {} },
    };

    const noticeMap = new Map<string, string>([
      [latinFont.assetId, 'SIL OPEN FONT LICENSE Version 1.1 — Inter Project'],
      [arabicFont.assetId, 'SIL OPEN FONT LICENSE Version 1.1 — IBM Plex Sans Arabic'],
    ]);

    const res = await exportPresentationToR1pt({
      presentation: bilingualDoc,
      registry: reg,
      fontNoticeTexts: noticeMap,
      signing: { mode: 'none' },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.fontLicenses.fonts).toHaveLength(2);
    expect(res.fontLicenses.fonts.map((f) => f.script).sort()).toEqual(['arabic', 'latin']);
    expect(res.fontLicenses.fonts.every((f) => f.spdx === 'OFL-1.1')).toBe(true);
    expect(res.fontLicenses.fallbacks).toHaveLength(1);
    expect(res.fontLicenses.fallbacks[0].family).toBe('Charter');
    expect(res.manifest.files.some((f) => f.path.startsWith('META-INF/licenses/') && f.path.endsWith('.txt'))).toBe(true);

    // Proprietary/non-allowlisted SPDX font registered directly or unmarked is rejected cleanly
    expect(() =>
      reg.register({
        bytes: makeValidWoff2Bytes(33),
        declaredMime: 'font/woff2',
        filename: 'commercial.woff2',
        license: {
          spdx: 'Commercial-Restricted',
          embeddable: false,
          redistributionAllowed: false,
          family: 'CommercialSans',
        },
      }),
    ).toThrow(/forbids embedding/i);

    const commercialDoc = {
      ...bilingualDoc,
      theme: {
        ...bilingualDoc.theme,
        inlineSpec: {
          ...bilingualDoc.theme.inlineSpec!,
          typography: {
            ...bilingualDoc.theme.inlineSpec!.typography,
            fontAssets: [
              {
                family: 'MissingFont',
                weight: 400 as const,
                style: 'normal' as const,
                assetId: 'asset_0123456789abcdef',
                embeddable: true,
                fallbackStack: 'sans-serif',
              },
            ],
          },
        },
      },
    };
    // Optional fallback mode (`strictRequiredFonts: false`) gracefully downgrades missing font to system stack
    const graceful = await exportPresentationToR1pt({
      presentation: commercialDoc,
      registry: reg,
      strictRequiredFonts: false,
    });
    expect(graceful.ok).toBe(true);
    if (graceful.ok) {
      expect(graceful.fontLicenses.fallbacks.some((f) => f.family === 'MissingFont')).toBe(true);
    }
  });

  it('supports legacy v3 import, v3 -> .r1pt export, and explicit v4 -> v3 downgrade warnings', async () => {
    let v3 = createPresentation('Legacy v3 Briefing', 'owner-v3');
    v3 = applyCommand(v3, {
      type: 'create_slide',
      label: 'slide',
      payload: { slideId: 'v3-slide-1', name: 'Roadmap' },
    });
    v3 = applyCommand(v3, {
      type: 'add_element',
      label: 'title',
      payload: {
        slideId: v3.slides[0].id,
        kind: 'heading',
        x: 64,
        y: 80,
        w: 800,
        h: 90,
        props: { text: textFromString('Legacy Curriculum Roadmap') },
      },
    });

    // 1. Legacy v3 JSON import through unified importer
    const legacyImported = await importPresentationPackageOrLegacy(JSON.stringify(v3), {
      trustStore: createTrustStore([]),
      allowUnsignedLocal: true,
    });
    expect(legacyImported.ok).toBe(true);
    if (!legacyImported.ok || legacyImported.format !== 'legacy-v3-json') return;
    expect(legacyImported.convertedFromVersion).toBe(3);
    expect(legacyImported.presentation.slides[0].elements[0].id).toBe(v3.slides[0].elements[0].id);

    // 2. Legacy v3 directly exported to `.r1pt` and re-imported
    const exportedFromV3 = await exportLegacyV3ToR1pt(v3, { signing: { mode: 'none' } });
    expect(exportedFromV3.ok).toBe(true);
    if (!exportedFromV3.ok) return;
    expect(exportedFromV3.convertedFromVersion).toBe(3);

    const reimported = await importPresentationPackageOrLegacy(exportedFromV3.buffer, {
      trustStore: createTrustStore([]),
      allowUnsignedLocal: true,
    });
    expect(reimported.ok).toBe(true);
    if (reimported.ok) {
      expect(reimported.format).toBe('r1pt');
      expect(reimported.presentation.title).toBe('Legacy v3 Briefing');
      expect(reimported.presentation.metadata.migratedFromSchemaVersion).toBe(3);
    }

    // 3. Downgrading Golden IR v4 -> legacy v3 JSON surfaces explicit downgrade warnings
    const { presentation } = createGoldenV4HdBundle();
    const downgraded = exportV4ToLegacyV3Portable(presentation);
    expect(downgraded.filename).toBe('Studio 4.0 Motion Blueprint.r1presentation.json');
    expect(downgraded.warnings.some((w) => /WAAPI keyframe tracks/i.test(w))).toBe(true);
    expect(downgraded.warnings.some((w) => /HyperFrames scene/i.test(w))).toBe(true);
    expect(downgraded.warnings.some((w) => /binary asset\(s\)/i.test(w))).toBe(true);
    expect(downgraded.warnings.some((w) => /font descriptor\(s\)/i.test(w))).toBe(true);
  });
});
