// ─── R1 Presentation Studio 4.0: Offline Asset & Font Package Loader ──────────
// Resolves package-relative assets (`assets/images/*`, `assets/graphics/*`,
// `assets/fonts/*`) purely from local AssetRegistry bytes without network
// access, builds `@font-face` CSS rules strictly obeying FontLicenseMetadata
// (ADR-007), and provides deterministic `URL.revokeObjectURL` disposal.
//
// Honest Font Inventory: 8 verified SIL OFL 1.1 .woff2 font binaries are
// provisioned locally under `public/fonts/inter/` (3 weights) and
// `public/fonts/ibm-plex-sans-arabic/` (5 Latin + Arabic subsets) alongside
// verbatim SIL OFL 1.1 `LICENSE.txt` notices, plus math KaTeX fonts (MIT)
// under `node_modules/katex/dist/fonts/`. PackageAssetLoader resolves embedded
// `.r1pt` fonts locally with zero external network calls.

import type { AssetRecord, AssetRef, AssetRegistry } from './asset-registry';
import type { FontAssetDescriptor, ThemeSpecV4 } from './theme-stage';

// ─── Honest Repository Font Inventory ─────────────────────────────────────────

export const OFFLINE_FONT_INVENTORY = {
  repoPublicFontFilesCount: 8 as const,
  availableSystemFallbacks: true as const,
  provisionedFamilies: ['Inter', 'IBM Plex Sans Arabic'] as const,
  provisionedLicense: 'OFL-1.1' as const,
  bundledThirdPartyMathFonts: {
    package: 'katex',
    license: 'MIT',
    directory: 'node_modules/katex/dist/fonts/',
    purpose: 'math-typesetting-only',
  },
  note:
    'Eight verified SIL OFL-1.1 .woff2 font binaries are provisioned under public/fonts/inter/ and public/fonts/ibm-plex-sans-arabic/ with verbatim LICENSE.txt notices. PackageAssetLoader loads embedded theme fonts strictly from local AssetRegistry / .r1pt assets without external CDN downloads.',
} as const;

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ResolvedAssetUrlResult {
  readonly ok: true;
  readonly assetId: string;
  readonly packagePath: string;
  readonly mimeType: string;
  readonly url: string;
  readonly urlKind: 'blob' | 'data';
  readonly record: AssetRecord;
}

export type ResolveAssetUrlVerdict =
  | ResolvedAssetUrlResult
  | { readonly ok: false; readonly error: string };

export interface LoadedFontEntry {
  readonly assetId: string;
  readonly family: string;
  readonly weight: number | 'normal' | 'bold';
  readonly style: 'normal' | 'italic';
  readonly packagePath: string;
  readonly url: string;
  readonly format: 'woff2' | 'woff' | 'ttf' | 'otf';
  readonly licenseSpdx: string;
  readonly cssRule: string;
}

export interface LoadThemeFontsResult {
  readonly loaded: readonly LoadedFontEntry[];
  readonly skipped: ReadonlyArray<{ readonly family: string; readonly assetId?: string; readonly reason: string }>;
  readonly fontFaceCss: string;
}

// ─── Encoding Helpers ─────────────────────────────────────────────────────────

const UNICODE_RANGE_ARABIC =
  'U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF, U+200C-200E, U+2010-2011, U+204F, U+2E41';
const UNICODE_RANGE_LATIN =
  'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';

function inferUnicodeRange(record: AssetRecord): string | undefined {
  const hint = `${record.originalFilename ?? ''} ${record.packagePath}`.toLowerCase();
  if (hint.includes('-arabic-')) return UNICODE_RANGE_ARABIC;
  if (hint.includes('-latin-')) return UNICODE_RANGE_LATIN;
  return undefined;
}

const FONT_EXT_FORMAT: Record<string, 'woff2' | 'woff' | 'ttf' | 'otf'> = {
  woff2: 'woff2',
  woff: 'woff',
  ttf: 'ttf',
  otf: 'otf',
};

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function escapeCssQuoted(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\n\r]/g, '');
}

function isAllowedSafeAssetUrl(url: string): boolean {
  return /^(?:blob:|data:(?:font|image|audio|video|application\/(?:font-|octet-stream))|assets\/)/i.test(
    url.trim(),
  );
}

// ─── PackageAssetLoader ───────────────────────────────────────────────────────

export class PackageAssetLoader {
  private readonly registry: AssetRegistry;
  private readonly urlCache = new Map<string, { url: string; kind: 'blob' | 'data'; record: AssetRecord }>();
  private readonly blobUrls: string[] = [];
  private disposed = false;

  constructor(registry: AssetRegistry) {
    this.registry = registry;
  }

  resolveAssetUrl(
    ref: AssetRef,
    options: { preferDataUrl?: boolean; verifyHash?: boolean } = {},
  ): ResolveAssetUrlVerdict {
    if (this.disposed) {
      return { ok: false, error: 'PackageAssetLoader has been disposed.' };
    }

    const cacheKey = `${ref.category}:${ref.assetId}:${options.preferDataUrl ? 'data' : 'auto'}`;
    const cached = this.urlCache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        assetId: cached.record.assetId,
        packagePath: cached.record.packagePath,
        mimeType: cached.record.mimeType,
        url: cached.url,
        urlKind: cached.kind,
        record: cached.record,
      };
    }

    const resolved = this.registry.resolveLocalRef(ref, {
      verifyHash: options.verifyHash ?? true,
    });
    if (!resolved.ok) {
      return { ok: false, error: resolved.message };
    }

    let url: string;
    let urlKind: 'blob' | 'data';
    const canBlob =
      !options.preferDataUrl &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function' &&
      typeof Blob !== 'undefined';

    if (canBlob) {
      const copy = new Uint8Array(resolved.bytes);
      const blob = new Blob([copy], { type: resolved.record.mimeType });
      url = URL.createObjectURL(blob);
      urlKind = 'blob';
      this.blobUrls.push(url);
    } else {
      const b64 = bytesToBase64(resolved.bytes);
      url = `data:${resolved.record.mimeType};base64,${b64}`;
      urlKind = 'data';
    }

    this.urlCache.set(cacheKey, { url, kind: urlKind, record: resolved.record });
    return {
      ok: true,
      assetId: resolved.record.assetId,
      packagePath: resolved.packagePath,
      mimeType: resolved.record.mimeType,
      url,
      urlKind,
      record: resolved.record,
    };
  }

  loadThemeFonts(
    themeSpec: ThemeSpecV4,
    options: { preferDataUrl?: boolean; registerDocumentFonts?: boolean } = {},
  ): LoadThemeFontsResult {
    const loaded: LoadedFontEntry[] = [];
    const skipped: Array<{ family: string; assetId?: string; reason: string }> = [];

    for (const fa of themeSpec.typography.fontAssets) {
      if (!fa.embeddable) {
        skipped.push({
          family: fa.family,
          assetId: fa.assetId,
          reason: 'Font descriptor sets embeddable=false.',
        });
        continue;
      }
      if (!fa.assetId) {
        skipped.push({
          family: fa.family,
          reason: 'No local assetId specified; system fallback stack will be used.',
        });
        continue;
      }

      const verdict = this.resolveAssetUrl(
        { assetId: fa.assetId, category: 'font' },
        { preferDataUrl: options.preferDataUrl ?? false, verifyHash: true },
      );
      if (!verdict.ok) {
        skipped.push({
          family: fa.family,
          assetId: fa.assetId,
          reason: verdict.error,
        });
        continue;
      }

      const lic = verdict.record.license;
      if (!lic || !lic.embeddable || !lic.redistributionAllowed) {
        skipped.push({
          family: fa.family,
          assetId: fa.assetId,
          reason: !lic
            ? 'Missing SPDX license attestation (ADR-007 requires embeddable + redistributionAllowed license).'
            : `License (${lic.spdx}) forbids embedding or redistribution.`,
        });
        continue;
      }

      const format = FONT_EXT_FORMAT[verdict.record.extension] ?? 'woff2';
      if (!isAllowedSafeAssetUrl(verdict.url)) {
        skipped.push({
          family: fa.family,
          assetId: fa.assetId,
          reason: 'Resolved asset URL scheme is not permitted for offline font loading.',
        });
        continue;
      }
      const safeFamily = escapeCssQuoted(fa.family);
      const safeUrl = escapeCssQuoted(verdict.url);
      const unicodeRange = inferUnicodeRange(verdict.record);
      const cssRule = [
        `@font-face {`,
        `  font-family: "${safeFamily}";`,
        `  src: url("${safeUrl}") format("${format}");`,
        `  font-weight: ${String(fa.weight)};`,
        `  font-style: ${fa.style};`,
        ...(unicodeRange ? [`  unicode-range: ${unicodeRange};`] : []),
        `  font-display: swap;`,
        `}`,
      ].join('\n');

      if (
        options.registerDocumentFonts &&
        typeof FontFace !== 'undefined' &&
        typeof document !== 'undefined' &&
        document.fonts
      ) {
        try {
          const face = new FontFace(safeFamily, `url("${safeUrl}") format("${format}")`, {
            weight: String(fa.weight),
            style: fa.style,
            ...(unicodeRange ? { unicodeRange } : {}),
          });
          document.fonts.add(face);
        } catch {
          // `@font-face` CSS rule still covers DOM styling cleanly
        }
      }

      loaded.push({
        assetId: fa.assetId,
        family: fa.family,
        weight: fa.weight,
        style: fa.style,
        packagePath: verdict.packagePath,
        url: verdict.url,
        format,
        licenseSpdx: lic.spdx,
        cssRule,
      });
    }

    return {
      loaded,
      skipped,
      fontFaceCss: loaded.map((entry) => entry.cssRule).join('\n\n'),
    };
  }

  /** Build a `resolveFontUrl` callback compatible with Phase 2 `compileThemeV4`. */
  createThemeCompileFontResolver(options: { preferDataUrl?: boolean } = {}) {
    return (assetId: string, descriptor: FontAssetDescriptor): string | null => {
      if (!descriptor.embeddable) return null;
      const verdict = this.resolveAssetUrl(
        { assetId, category: 'font' },
        { preferDataUrl: options.preferDataUrl ?? false, verifyHash: true },
      );
      if (!verdict.ok) return null;
      const lic = verdict.record.license;
      if (!lic || !lic.embeddable || !lic.redistributionAllowed) return null;
      return verdict.url;
    };
  }

  getActiveBlobUrlCount(): number {
    return this.blobUrls.length;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const blobUrl of this.blobUrls) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // ignore revoke failures
        }
      }
    }
    this.blobUrls.length = 0;
    this.urlCache.clear();
  }
}
