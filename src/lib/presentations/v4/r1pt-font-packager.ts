// ─── R1 Presentation Studio 4.0: Redistributable Font & License Packager ─────
// Collects verified locally available Latin and Arabic font binaries from
// AssetRegistry, validates SPDX redistributable licenses (SIL OFL-1.1, Apache-2.0,
// MIT, UFL-1.0, CC0-1.0), preserves license & copyright records under
// META-INF/licenses/, and falls back gracefully to offline system stacks
// when optional fonts are unavailable — never downloading remote fonts or
// inventing license metadata.

import { z } from 'zod';
import { stableId } from '../schema';
import type { AssetRecord, AssetRegistry } from './asset-registry';
import { SHA256_HEX_RE, canonicalizeJsonBytes } from './canonical-json';
import { OFFLINE_FONT_INVENTORY } from './offline-assets';
import {
  R1PT_FONT_LICENSES_PATH,
  type PackageFilePayload,
  validatePackageEntryPath,
} from './package-contract';
import type { FontAssetDescriptor, ThemeSpecV4 } from './theme-stage';

// ─── Constants & Schemas ──────────────────────────────────────────────────────

export const ALLOWED_REDISTRIBUTABLE_FONT_SPDX = [
  'OFL-1.1',
  'Apache-2.0',
  'MIT',
  'UFL-1.0',
  'CC0-1.0',
] as const;

const ALLOWED_SPDX_SET = new Set<string>(ALLOWED_REDISTRIBUTABLE_FONT_SPDX);

export type FontScript = 'latin' | 'arabic' | 'mixed';

export const OFFLINE_FONT_FALLBACK_STACKS = {
  latinDisplay: '"Charter", "Georgia", "Times New Roman", serif',
  latinBody: '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  arabic: '"IBM Plex Sans Arabic", "Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif',
  mono: '"JetBrains Mono", "Consolas", "Liberation Mono", monospace',
} as const;

const ARABIC_FAMILY_RE =
  /arabic|cairo|tajawal|amiri|almarai|changa|noto\s*naskh|noto\s*kufi|ibm\s*plex\s*sans\s*arabic|scheherazade|lateef|harmattan|rubik/i;

export const R1ptFontLicenseRecordSchema = z
  .object({
    assetId: stableId,
    family: z.string().trim().min(1).max(120),
    weight: z.union([z.number().int().min(100).max(900), z.enum(['normal', 'bold'])]),
    style: z.enum(['normal', 'italic']),
    script: z.enum(['latin', 'arabic', 'mixed']),
    format: z.enum(['woff2', 'woff', 'ttf', 'otf']),
    packagePath: z.string().trim().min(1).max(240),
    sha256: z.string().regex(SHA256_HEX_RE, 'font sha256 must be 64 lowercase hex chars'),
    byteLength: z.number().int().positive(),
    spdx: z.string().trim().min(1).max(80),
    embeddable: z.literal(true),
    redistributionAllowed: z.literal(true),
    copyrightNotice: z.string().trim().max(500).optional(),
    licenseNoticePath: z.string().trim().max(240).optional(),
  })
  .strict();
export type R1ptFontLicenseRecord = z.infer<typeof R1ptFontLicenseRecordSchema>;

export const R1ptFontFallbackRecordSchema = z
  .object({
    family: z.string().trim().min(1).max(120),
    script: z.enum(['latin', 'arabic', 'mixed']),
    fallbackStack: z.string().trim().min(1).max(300),
    reason: z.string().trim().min(1).max(300),
  })
  .strict();
export type R1ptFontFallbackRecord = z.infer<typeof R1ptFontFallbackRecordSchema>;

export const R1ptFontLicensesManifestSchema = z
  .object({
    schemaVersion: z.literal('1.0.0'),
    generatedAt: z.string().trim().min(1).max(64),
    fonts: z.array(R1ptFontLicenseRecordSchema).max(200),
    fallbacks: z.array(R1ptFontFallbackRecordSchema).max(200),
    fallbackStacks: z
      .object({
        latinDisplay: z.string(),
        latinBody: z.string(),
        arabic: z.string(),
        mono: z.string(),
      })
      .strict(),
    inventoryNote: z.string().trim().max(500),
  })
  .strict();
export type R1ptFontLicensesManifest = z.infer<typeof R1ptFontLicensesManifestSchema>;

export interface FontPackagingIssue {
  readonly code: 'missing_font_asset' | 'disallowed_font_license' | 'integrity_mismatch' | 'category_mismatch';
  readonly family: string;
  readonly assetId?: string;
  readonly message: string;
}

export interface CollectPackageFontsInput {
  themeSpec: ThemeSpecV4;
  registry: AssetRegistry;
  generatedAt: string;
  fontNoticeTexts?: ReadonlyMap<string, string>;
  strictRequiredFonts?: boolean;
}

export interface CollectPackageFontsResult {
  readonly ok: boolean;
  readonly embeddedRecords: readonly AssetRecord[];
  readonly packagedFontAssets: readonly FontAssetDescriptor[];
  readonly licenseManifest: R1ptFontLicensesManifest;
  readonly licenseFiles: readonly PackageFilePayload[];
  readonly warnings: readonly string[];
  readonly errors: readonly FontPackagingIssue[];
}

export function inferFontScript(family: string): FontScript {
  if (ARABIC_FAMILY_RE.test(family)) return 'arabic';
  return 'latin';
}

function defaultFallbackForFamily(family: string, script: FontScript, customStack?: string): string {
  if (customStack && customStack.trim()) return customStack.trim();
  if (script === 'arabic') return OFFLINE_FONT_FALLBACK_STACKS.arabic;
  if (/mono|code|jetbrains|fira/i.test(family)) return OFFLINE_FONT_FALLBACK_STACKS.mono;
  if (/serif|charter|georgia|editorial|playfair|garamond/i.test(family)) {
    return OFFLINE_FONT_FALLBACK_STACKS.latinDisplay;
  }
  return OFFLINE_FONT_FALLBACK_STACKS.latinBody;
}

function safeLicenseNoticePath(family: string, shortHash: string): string {
  const slug =
    family
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'font';
  const candidate = `META-INF/licenses/${slug}-${shortHash.slice(0, 8)}-license.txt`;
  if (!validatePackageEntryPath(candidate).ok) {
    return `META-INF/licenses/font-${shortHash.slice(0, 12)}-license.txt`;
  }
  return candidate;
}

function toFontFormat(ext: string): 'woff2' | 'woff' | 'ttf' | 'otf' {
  if (ext === 'woff2' || ext === 'woff' || ext === 'ttf' || ext === 'otf') return ext;
  return 'woff2';
}

/**
 * Inspect `themeSpec.typography.fontAssets` against the local `AssetRegistry`,
 * enforce redistributable SPDX license attestation (ADR-007), preserve license
 * artifacts under `META-INF/licenses/`, and record safe system fallbacks.
 */
export function collectPackageFonts(input: CollectPackageFontsInput): CollectPackageFontsResult {
  const { themeSpec, registry, generatedAt, fontNoticeTexts, strictRequiredFonts = true } = input;
  const embeddedRecordsMap = new Map<string, AssetRecord>();
  const packagedFontAssets: FontAssetDescriptor[] = [];
  const licenseRecords: R1ptFontLicenseRecord[] = [];
  const fallbacks: R1ptFontFallbackRecord[] = [];
  const licenseFiles: PackageFilePayload[] = [];
  const writtenLicensePaths = new Set<string>();
  const warnings: string[] = [];
  const errors: FontPackagingIssue[] = [];

  for (const fa of themeSpec.typography.fontAssets) {
    const script = inferFontScript(fa.family);
    const fbStack = defaultFallbackForFamily(fa.family, script, fa.fallbackStack);

    // Optional unembedded system font descriptor — graceful offline fallback
    if (!fa.assetId) {
      fallbacks.push({
        family: fa.family,
        script,
        fallbackStack: fbStack,
        reason: fa.embeddable
          ? 'No local font binary bound; offline system fallback stack active.'
          : 'Font marked non-embeddable; offline system fallback stack active.',
      });
      warnings.push(
        `Font "${fa.family}" is not bundled locally and will resolve offline via fallback stack (${fbStack}).`,
      );
      packagedFontAssets.push({
        ...fa,
        embeddable: false,
        fallbackStack: fbStack,
      });
      continue;
    }

    if (!fa.embeddable) {
      errors.push({
        code: 'disallowed_font_license',
        family: fa.family,
        assetId: fa.assetId,
        message: `Font "${fa.family}" specifies assetId "${fa.assetId}" while embeddable=false; refusing unembeddable redistribution.`,
      });
      continue;
    }

    const resolved = registry.resolveLocalRef(
      { assetId: fa.assetId, category: 'font' },
      { verifyHash: true },
    );
    if (!resolved.ok) {
      if (resolved.code === 'missing_asset' && !strictRequiredFonts) {
        fallbacks.push({
          family: fa.family,
          script,
          fallbackStack: fbStack,
          reason: `Optional font "${fa.assetId}" absent from local registry; downgraded to system fallback stack.`,
        });
        warnings.push(
          `Optional font "${fa.family}" (${fa.assetId}) was unavailable locally; using fallback stack (${fbStack}).`,
        );
        packagedFontAssets.push({
          family: fa.family,
          weight: fa.weight,
          style: fa.style,
          licenseSpdx: fa.licenseSpdx,
          embeddable: false,
          fallbackStack: fbStack,
        });
        continue;
      }

      errors.push({
        code: resolved.code === 'missing_asset' ? 'missing_font_asset' : resolved.code,
        family: fa.family,
        assetId: fa.assetId,
        message: resolved.message,
      });
      continue;
    }

    const lic = resolved.record.license;
    if (!lic) {
      errors.push({
        code: 'disallowed_font_license',
        family: fa.family,
        assetId: fa.assetId,
        message: `Font "${fa.family}" (${fa.assetId}) lacks required SPDX license metadata.`,
      });
      continue;
    }
    if (!lic.embeddable || !lic.redistributionAllowed) {
      errors.push({
        code: 'disallowed_font_license',
        family: fa.family,
        assetId: fa.assetId,
        message: `Font "${fa.family}" (${lic.spdx}) disallows embedding or redistribution in .r1pt packages.`,
      });
      continue;
    }
    if (!ALLOWED_SPDX_SET.has(lic.spdx)) {
      errors.push({
        code: 'disallowed_font_license',
        family: fa.family,
        assetId: fa.assetId,
        message: `Font "${fa.family}" carries non-allowlisted SPDX license "${lic.spdx}". Allowed: ${ALLOWED_REDISTRIBUTABLE_FONT_SPDX.join(', ')}.`,
      });
      continue;
    }
    if (fa.licenseSpdx && fa.licenseSpdx !== lic.spdx) {
      errors.push({
        code: 'disallowed_font_license',
        family: fa.family,
        assetId: fa.assetId,
        message: `Font "${fa.family}" theme licenseSpdx "${fa.licenseSpdx}" conflicts with verified registry license "${lic.spdx}".`,
      });
      continue;
    }

    let noticePath: string | undefined;
    const noticeText =
      fontNoticeTexts?.get(fa.assetId) ??
      fontNoticeTexts?.get(fa.family) ??
      (lic.copyrightNotice
        ? `${fa.family}\nLicense: ${lic.spdx}\n${lic.copyrightNotice}\n`
        : undefined);
    if (noticeText) {
      const candidatePath = safeLicenseNoticePath(fa.family, resolved.record.sha256);
      noticePath = candidatePath;
      if (!writtenLicensePaths.has(candidatePath)) {
        writtenLicensePaths.add(candidatePath);
        licenseFiles.push({
          path: candidatePath,
          bytes: new TextEncoder().encode(noticeText),
          mimeType: 'text/plain',
          role: 'license',
        });
      }
    }

    embeddedRecordsMap.set(resolved.record.assetId, resolved.record);
    packagedFontAssets.push({
      ...fa,
      licenseSpdx: lic.spdx,
      embeddable: true,
      fallbackStack: fbStack,
    });
    licenseRecords.push(
      R1ptFontLicenseRecordSchema.parse({
        assetId: resolved.record.assetId,
        family: fa.family,
        weight: fa.weight,
        style: fa.style,
        script,
        format: toFontFormat(resolved.record.extension),
        packagePath: resolved.record.packagePath,
        sha256: resolved.record.sha256,
        byteLength: resolved.record.byteLength,
        spdx: lic.spdx,
        embeddable: true,
        redistributionAllowed: true,
        ...(lic.copyrightNotice ? { copyrightNotice: lic.copyrightNotice } : {}),
        ...(noticePath ? { licenseNoticePath: noticePath } : {}),
      }),
    );
  }

  // Always record default offline script fallback coverage even when theme lists no fontAssets
  if (themeSpec.typography.fontAssets.length === 0) {
    fallbacks.push(
      {
        family: themeSpec.typography.fontPair.display,
        script: inferFontScript(themeSpec.typography.fontPair.display),
        fallbackStack: OFFLINE_FONT_FALLBACK_STACKS.latinDisplay,
        reason: 'No binary font assets attached; display stack resolves locally.',
      },
      {
        family: themeSpec.typography.fontPair.body,
        script: inferFontScript(themeSpec.typography.fontPair.body),
        fallbackStack: OFFLINE_FONT_FALLBACK_STACKS.latinBody,
        reason: 'No binary font assets attached; body stack resolves locally.',
      },
    );
  }

  licenseRecords.sort(
    (a, b) => a.family.localeCompare(b.family) || a.assetId.localeCompare(b.assetId),
  );

  const licenseManifest = R1ptFontLicensesManifestSchema.parse({
    schemaVersion: '1.0.0',
    generatedAt,
    fonts: licenseRecords,
    fallbacks,
    fallbackStacks: { ...OFFLINE_FONT_FALLBACK_STACKS },
    inventoryNote: OFFLINE_FONT_INVENTORY.note,
  });

  licenseFiles.push({
    path: R1PT_FONT_LICENSES_PATH,
    bytes: canonicalizeJsonBytes(licenseManifest),
    mimeType: 'application/json',
    role: 'license',
  });

  return {
    ok: errors.length === 0,
    embeddedRecords: [...embeddedRecordsMap.values()].sort((a, b) =>
      a.assetId.localeCompare(b.assetId),
    ),
    packagedFontAssets,
    licenseManifest,
    licenseFiles,
    warnings,
    errors,
  };
}
