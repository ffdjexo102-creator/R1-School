// ─── R1 Presentation Studio 4.0: Provisioned SIL OFL 1.1 Offline Font Packs ────
// Static inventory & verification helpers for the verified offline Latin and
// Arabic webfont binaries provisioned under `public/fonts/`.
// Zero `node:fs` or `node:crypto` imports so both web/Desktop renderers and
// Node exporters share identical metadata and SHA-256 verification.

import { deriveAssetId, inspectAssetBinary, type AssetRecord, type AssetRegistry } from './asset-registry';
import { sha256Hex } from './canonical-json';
import type { PresentationIRv4 } from './ir';
import type { FontAssetDescriptor } from './theme-stage';

export interface ProvisionedFontPackEntry {
  readonly id: string;
  readonly family: 'Inter' | 'IBM Plex Sans Arabic';
  readonly weight: 400 | 600 | 700;
  readonly style: 'normal';
  readonly script: 'latin' | 'arabic';
  readonly filename: string;
  readonly publicPath: string;
  readonly licensePublicPath: string;
  readonly spdx: 'OFL-1.1';
  readonly copyrightNotice: string;
  readonly sourcePackage: string;
  readonly byteLength: number;
  readonly sha256: string;
}

export const PROVISIONED_FONT_PACKS: readonly ProvisionedFontPackEntry[] = [
  {
    id: 'inter-latin-400',
    family: 'Inter',
    weight: 400,
    style: 'normal',
    script: 'latin',
    filename: 'inter-latin-400-normal.woff2',
    publicPath: '/fonts/inter/inter-latin-400-normal.woff2',
    licensePublicPath: '/fonts/inter/LICENSE.txt',
    spdx: 'OFL-1.1',
    copyrightNotice: 'Copyright 2016 The Inter Project Authors (SIL OFL-1.1)',
    sourcePackage: '@fontsource/inter@5.3.1',
    byteLength: 23664,
    sha256: '8909904ab6c872eb994093482a88a28eca2cd95912d7b6fecd72103b0dc07edc',
  },
  {
    id: 'inter-latin-600',
    family: 'Inter',
    weight: 600,
    style: 'normal',
    script: 'latin',
    filename: 'inter-latin-600-normal.woff2',
    publicPath: '/fonts/inter/inter-latin-600-normal.woff2',
    licensePublicPath: '/fonts/inter/LICENSE.txt',
    spdx: 'OFL-1.1',
    copyrightNotice: 'Copyright 2016 The Inter Project Authors (SIL OFL-1.1)',
    sourcePackage: '@fontsource/inter@5.3.1',
    byteLength: 24452,
    sha256: 'f9a06e79cd3a2a20951c0f0e28f66dd0e6d3fda73911d640a2125c8fcb78f21a',
  },
  {
    id: 'inter-latin-700',
    family: 'Inter',
    weight: 700,
    style: 'normal',
    script: 'latin',
    filename: 'inter-latin-700-normal.woff2',
    publicPath: '/fonts/inter/inter-latin-700-normal.woff2',
    licensePublicPath: '/fonts/inter/LICENSE.txt',
    spdx: 'OFL-1.1',
    copyrightNotice: 'Copyright 2016 The Inter Project Authors (SIL OFL-1.1)',
    sourcePackage: '@fontsource/inter@5.3.1',
    byteLength: 24356,
    sha256: '6f56409fd3d64bb85f7d070bce20749db2d66b6d63cec586cc22d1c761be2491',
  },
  {
    id: 'ibm-plex-sans-arabic-arabic-400',
    family: 'IBM Plex Sans Arabic',
    weight: 400,
    style: 'normal',
    script: 'arabic',
    filename: 'ibm-plex-sans-arabic-arabic-400-normal.woff2',
    publicPath: '/fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-arabic-400-normal.woff2',
    licensePublicPath: '/fonts/ibm-plex-sans-arabic/LICENSE.txt',
    spdx: 'OFL-1.1',
    copyrightNotice: 'Copyright 2019 IBM Corp. All rights reserved. (SIL OFL-1.1)',
    sourcePackage: '@fontsource/ibm-plex-sans-arabic@5.3.1',
    byteLength: 42848,
    sha256: '6010e7fd0dce5d527583951750728cbe3c895efbd16aa0f809ab8c824878c9d8',
  },
  {
    id: 'ibm-plex-sans-arabic-arabic-600',
    family: 'IBM Plex Sans Arabic',
    weight: 600,
    style: 'normal',
    script: 'arabic',
    filename: 'ibm-plex-sans-arabic-arabic-600-normal.woff2',
    publicPath: '/fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-arabic-600-normal.woff2',
    licensePublicPath: '/fonts/ibm-plex-sans-arabic/LICENSE.txt',
    spdx: 'OFL-1.1',
    copyrightNotice: 'Copyright 2019 IBM Corp. All rights reserved. (SIL OFL-1.1)',
    sourcePackage: '@fontsource/ibm-plex-sans-arabic@5.3.1',
    byteLength: 45688,
    sha256: '16734a5adb27b0f363e566cbbeacec480da0dc0baa19c8f0053251c2e2bc0eac',
  },
  {
    id: 'ibm-plex-sans-arabic-arabic-700',
    family: 'IBM Plex Sans Arabic',
    weight: 700,
    style: 'normal',
    script: 'arabic',
    filename: 'ibm-plex-sans-arabic-arabic-700-normal.woff2',
    publicPath: '/fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-arabic-700-normal.woff2',
    licensePublicPath: '/fonts/ibm-plex-sans-arabic/LICENSE.txt',
    spdx: 'OFL-1.1',
    copyrightNotice: 'Copyright 2019 IBM Corp. All rights reserved. (SIL OFL-1.1)',
    sourcePackage: '@fontsource/ibm-plex-sans-arabic@5.3.1',
    byteLength: 44280,
    sha256: '04c730b4292731ccedadd5bd80756124364ae4923895145d9cd7b1f28e443de1',
  },
  {
    id: 'ibm-plex-sans-arabic-latin-400',
    family: 'IBM Plex Sans Arabic',
    weight: 400,
    style: 'normal',
    script: 'latin',
    filename: 'ibm-plex-sans-arabic-latin-400-normal.woff2',
    publicPath: '/fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-latin-400-normal.woff2',
    licensePublicPath: '/fonts/ibm-plex-sans-arabic/LICENSE.txt',
    spdx: 'OFL-1.1',
    copyrightNotice: 'Copyright 2019 IBM Corp. All rights reserved. (SIL OFL-1.1)',
    sourcePackage: '@fontsource/ibm-plex-sans-arabic@5.3.1',
    byteLength: 19164,
    sha256: '9ed8dcb02e6c7246de4c120295fafa39a7bb73085f4951a4524a07dc911069f2',
  },
  {
    id: 'ibm-plex-sans-arabic-latin-700',
    family: 'IBM Plex Sans Arabic',
    weight: 700,
    style: 'normal',
    script: 'latin',
    filename: 'ibm-plex-sans-arabic-latin-700-normal.woff2',
    publicPath: '/fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-latin-700-normal.woff2',
    licensePublicPath: '/fonts/ibm-plex-sans-arabic/LICENSE.txt',
    spdx: 'OFL-1.1',
    copyrightNotice: 'Copyright 2019 IBM Corp. All rights reserved. (SIL OFL-1.1)',
    sourcePackage: '@fontsource/ibm-plex-sans-arabic@5.3.1',
    byteLength: 19504,
    sha256: 'ae2d59f91ecf9f7ed279e4a1fc1a9da8170fb0ce5b9152917a8f759033f5777c',
  },
] as const;

export const PROVISIONED_FONT_COUNT = PROVISIONED_FONT_PACKS.length;

export interface RegisterProvisionedFontsResult {
  readonly records: readonly AssetRecord[];
  readonly descriptors: readonly FontAssetDescriptor[];
  readonly noticeTexts: ReadonlyMap<string, string>;
}

/**
 * Verify and register provisioned SIL OFL 1.1 `.woff2` binaries into an
 * `AssetRegistry` using a caller-supplied synchronous or preloaded byte reader
 * (e.g. `fs.readFileSync` in Node/test scripts or cached bytes in the player).
 */
export function registerProvisionedFonts(
  registry: AssetRegistry,
  readFontBytes: (entry: ProvisionedFontPackEntry) => Uint8Array | null | undefined,
  options: {
    scripts?: readonly ('latin' | 'arabic')[];
    readLicenseText?: (licensePublicPath: string) => string | null | undefined;
  } = {},
): RegisterProvisionedFontsResult {
  const allowedScripts = options.scripts ? new Set(options.scripts) : null;
  const records: AssetRecord[] = [];
  const descriptors: FontAssetDescriptor[] = [];
  const noticeTexts = new Map<string, string>();
  const licenseCache = new Map<string, string>();

  for (const entry of PROVISIONED_FONT_PACKS) {
    if (allowedScripts && !allowedScripts.has(entry.script)) continue;

    const bytes = readFontBytes(entry);
    if (!bytes) continue;

    if (bytes.byteLength !== entry.byteLength) {
      throw new Error(
        `Provisioned font "${entry.filename}" byteLength mismatch: expected ${entry.byteLength}, got ${bytes.byteLength}.`,
      );
    }
    const actualSha = sha256Hex(bytes);
    if (actualSha !== entry.sha256) {
      throw new Error(
        `Provisioned font "${entry.filename}" SHA-256 mismatch: expected ${entry.sha256}, got ${actualSha}.`,
      );
    }

    const binCheck = inspectAssetBinary(bytes, 'font/woff2', entry.filename);
    if (!binCheck.ok) {
      throw new Error(`Provisioned font "${entry.filename}" failed wOF2 magic verification: ${binCheck.error}`);
    }

    const rec = registry.register({
      bytes,
      declaredMime: 'font/woff2',
      filename: entry.filename,
      license: {
        spdx: entry.spdx,
        embeddable: true,
        redistributionAllowed: true,
        family: entry.family,
        copyrightNotice: entry.copyrightNotice,
        licenseFileRef: entry.licensePublicPath,
      },
      sourceOrigin: 'embedded',
    });

    const assetId = deriveAssetId(actualSha);
    records.push(rec);
    descriptors.push({
      family: entry.family,
      assetId,
      weight: entry.weight,
      style: entry.style,
      licenseSpdx: entry.spdx,
      embeddable: true,
      fallbackStack:
        entry.family === 'IBM Plex Sans Arabic'
          ? '"IBM Plex Sans Arabic", "Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif'
          : '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    });

    if (options.readLicenseText) {
      let licText = licenseCache.get(entry.licensePublicPath);
      if (licText === undefined) {
        const fetched = options.readLicenseText(entry.licensePublicPath);
        if (typeof fetched === 'string' && fetched.trim()) {
          licText = fetched;
          licenseCache.set(entry.licensePublicPath, licText);
        }
      }
      if (licText) {
        noticeTexts.set(assetId, licText);
        noticeTexts.set(entry.family, licText);
      }
    }
  }

  return { records, descriptors, noticeTexts };
}

// ─── Arabic Script & RTL Detection ────────────────────────────────────────────

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** Returns true when `text` contains Arabic/Persian/Urdu Unicode characters. */
export function detectArabicScript(text: string | null | undefined): boolean {
  if (!text) return false;
  return ARABIC_CHAR_RE.test(text);
}

/** Detect whether a Slide or full Presentation IR v4 contains Arabic text requiring RTL layout. */
export function detectSlideRtl(slide: PresentationIRv4['slides'][number] | null | undefined): boolean {
  if (!slide) return false;
  if (
    detectArabicScript(slide.name) ||
    detectArabicScript(slide.notes) ||
    detectArabicScript(slide.narrative?.keyMessage) ||
    detectArabicScript(slide.narrative?.purpose) ||
    detectArabicScript(slide.scene?.source?.html)
  ) {
    return true;
  }
  for (const el of slide.elements) {
    if (el.text) {
      for (const p of el.text.paragraphs) {
        for (const r of p.runs) {
          if (detectArabicScript(r.text)) return true;
        }
      }
    }
    if (el.tableData) {
      for (const h of el.tableData.headers) {
        if (detectArabicScript(h)) return true;
      }
      for (const row of el.tableData.rows) {
        for (const cell of row) {
          if (detectArabicScript(cell)) return true;
        }
      }
    }
    if (el.chartData) {
      for (const lbl of el.chartData.labels) {
        if (detectArabicScript(lbl)) return true;
      }
      for (const s of el.chartData.series) {
        if (detectArabicScript(s.name)) return true;
      }
    }
    if (detectArabicScript(el.code?.html)) return true;
  }
  return false;
}

export function detectPresentationRtl(doc: PresentationIRv4): boolean {
  if (
    detectArabicScript(doc.title) ||
    detectArabicScript(doc.story?.topic) ||
    detectArabicScript(doc.story?.goal)
  ) {
    return true;
  }
  return doc.slides.some((s) => detectSlideRtl(s));
}
