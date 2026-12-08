// ─── R1 Presentation Studio 4.0: Package Extractor, Offline Readiness & v3 Bridge ───
// Safely verifies & extracts `.r1pt` packages for offline Desktop & Android
// playback, cross-checks integrity artifacts, audits offline completeness (zero
// remote URLs/fonts/scripts), and bridges legacy `.r1presentation.json` (v1–v3).

import { parsePortableDocument, portableFilename } from '../portable';
import { readSchemaVersion, type Presentation } from '../schema';
import type { AssetAuditReport, AssetRegistry } from './asset-registry';
import { canonicalizeJsonBytes, sha256Hex } from './canonical-json';
import type { PresentationIRv4 } from './ir';
import { PackageAssetLoader } from './offline-assets';
import {
  R1PT_FONT_LICENSES_PATH,
  R1PT_INTEGRITY_PATH,
  R1PT_PRESENTATION_IR_PATH,
  R1PT_THEME_BRIEF_PATH,
  R1PT_THEME_CSS_PATH,
  R1PT_THEME_PATH,
  R1PT_TIMELINE_PATH,
  type CompatibilityVerdict,
  type R1ptManifest,
} from './package-contract';
import {
  RUNTIME_PERMISSIONS,
  SCENE_SANDBOX_FLAGS,
  buildSceneCspHeader,
  verifyR1ptPackageBuffer,
  type R1ptAuthenticityReport,
  type R1ptIntegrityReport,
  type R1ptSignaturePolicy,
  type R1ptTrustState,
  type VerifyR1ptOptions,
} from './package-security';
import {
  R1ptCompiledThemeArtifactSchema,
  R1ptIntegrityArtifactSchema,
  R1ptTimelineArtifactSchema,
  auditOfflinePackageReadiness,
  type OfflineReadinessAudit,
  type R1ptIntegrityArtifact,
} from './r1pt-trust-and-sandbox';
import {
  R1ptFontLicensesManifestSchema,
  type R1ptFontLicensesManifest,
} from './r1pt-font-packager';
import type { SignatureVerificationResult } from './signing';
import { THEME_COMPILER_VERSION, compileThemeV4 } from './theme-compiler';
import {
  createDefaultStageConfig,
  themeV3ToSpecV4,
  type CompiledThemeSystem,
} from './theme-stage';
import {
  compilePresentationTimeline,
  type CompiledSlideTimeline,
  type PresentationTimeline,
} from './timeline-engine';
import { defaultTransitionRegistry } from './transition-registry';
import {
  adaptV3ToV4,
  projectV4ToV3Compat,
  readPresentationAsV4,
} from './v3-adapter';

const UTF8_DECODER = new TextDecoder('utf-8', { fatal: false });

export { auditOfflinePackageReadiness, type OfflineReadinessAudit };

// ─── Package Extraction & Verification ────────────────────────────────────────

export type ExtractR1ptOptions = VerifyR1ptOptions & {
  signaturePolicy?: R1ptSignaturePolicy;
};

export type ExtractR1ptResult =
  | {
      readonly ok: true;
      readonly trustState: R1ptTrustState;
      readonly integrityReport: R1ptIntegrityReport;
      readonly authenticity: R1ptAuthenticityReport;
      readonly signatureVerification?: Extract<SignatureVerificationResult, { ok: true }>;
      readonly compatibility: Extract<CompatibilityVerdict, { compatible: true }>;
      readonly manifest: R1ptManifest;
      readonly presentation: PresentationIRv4;
      readonly compiledTheme: CompiledThemeSystem;
      readonly themeCss: string;
      readonly themeBrief: string;
      readonly timeline: PresentationTimeline;
      readonly registry: AssetRegistry;
      readonly assetLoader: PackageAssetLoader;
      readonly assetAudit: AssetAuditReport;
      readonly fontLicenses?: R1ptFontLicensesManifest;
      readonly integrityArtifact?: R1ptIntegrityArtifact;
      readonly offlineAudit: OfflineReadinessAudit;
      readonly sandboxPolicy: {
        readonly sandbox: typeof SCENE_SANDBOX_FLAGS;
        readonly csp: string;
        readonly permissions: typeof RUNTIME_PERMISSIONS.sceneSandbox;
      };
      readonly extractedFiles: ReadonlyMap<string, Uint8Array>;
    }
  | {
      readonly ok: false;
      readonly code: string;
      readonly error: string;
      readonly details?: readonly string[];
    };

/**
 * Safely verify and extract an untrusted `.r1pt` ZIP archive into an offline-ready
 * bundle (`PresentationIRv4`, `CompiledThemeSystem`, `PresentationTimeline`,
 * `AssetRegistry`, `PackageAssetLoader`, license metadata, and sandbox policy).
 * Never executes imported scripts in the host application origin.
 */
export async function extractR1ptPackage(
  archiveBytes: Uint8Array,
  options: ExtractR1ptOptions,
): Promise<ExtractR1ptResult> {
  const verified = await verifyR1ptPackageBuffer(archiveBytes, options);
  if (!verified.ok) {
    return {
      ok: false,
      code: verified.code,
      error: verified.error,
      details: verified.details,
    };
  }

  const { presentation, manifest, extractedFiles, registry } = verified;

  // 1. Parse optional theme/theme.css & theme/frame.md & theme/theme.json
  const themeCssBytes = extractedFiles.get(R1PT_THEME_CSS_PATH);
  const themeBriefBytes = extractedFiles.get(R1PT_THEME_BRIEF_PATH);
  const themeJsonBytes = extractedFiles.get(R1PT_THEME_PATH);

  const fallbackSpec =
    presentation.theme.inlineSpec ??
    themeV3ToSpecV4(presentation.theme.legacyTheme ?? { name: 'R1 Editorial' });
  const freshCompiledTheme = compileThemeV4(fallbackSpec, {
    stage: presentation.stage ?? createDefaultStageConfig('hd-720p'),
    includeFontFaces: false,
  });

  let compiledTheme: CompiledThemeSystem = freshCompiledTheme;
  if (themeJsonBytes) {
    let rawThemeJson: unknown;
    try {
      rawThemeJson = JSON.parse(UTF8_DECODER.decode(themeJsonBytes));
    } catch {
      return {
        ok: false,
        code: 'invalid_manifest',
        error: `${R1PT_THEME_PATH} is not valid UTF-8 JSON.`,
      };
    }
    const parsedThemeArtifact = R1ptCompiledThemeArtifactSchema.safeParse(rawThemeJson);
    if (!parsedThemeArtifact.success) {
      return {
        ok: false,
        code: 'invalid_manifest',
        error: `${R1PT_THEME_PATH} failed schema validation.`,
      };
    }
    const cssText = themeCssBytes
      ? UTF8_DECODER.decode(themeCssBytes)
      : freshCompiledTheme.stylesheetText;
    const briefText = themeBriefBytes
      ? UTF8_DECODER.decode(themeBriefBytes)
      : freshCompiledTheme.frameMarkdown;
    const art = parsedThemeArtifact.data;
    compiledTheme = {
      spec: art.spec,
      metadata: {
        ...freshCompiledTheme.metadata,
        ...(art.metadata as unknown as CompiledThemeSystem['metadata']),
      },
      tokens: art.tokens as unknown as CompiledThemeSystem['tokens'],
      typography: art.typography as unknown as CompiledThemeSystem['typography'],
      layout: art.layout as unknown as CompiledThemeSystem['layout'],
      motion: art.motion as unknown as CompiledThemeSystem['motion'],
      contrast: art.contrast as unknown as CompiledThemeSystem['contrast'],
      cssCustomProperties:
        (art.tokens as { semantic?: Record<string, string> }).semantic ??
        freshCompiledTheme.cssCustomProperties,
      stylesheetText: cssText,
      fontFaceRuleCount: 0,
      frameMarkdown: briefText,
      agentPromptBrief: briefText,
      contentHash: art.contentHash,
    };
  }

  const themeCss = themeCssBytes
    ? UTF8_DECODER.decode(themeCssBytes)
    : compiledTheme.stylesheetText;
  const themeBrief = themeBriefBytes
    ? UTF8_DECODER.decode(themeBriefBytes)
    : compiledTheme.frameMarkdown;

  // 2. Parse optional timeline/timeline.json (or compile cleanly if minimal Phase 1 package)
  const timelineBytes = extractedFiles.get(R1PT_TIMELINE_PATH);
  let timeline: PresentationTimeline;
  if (timelineBytes) {
    let rawTimeline: unknown;
    try {
      rawTimeline = JSON.parse(UTF8_DECODER.decode(timelineBytes));
    } catch {
      return {
        ok: false,
        code: 'invalid_ir',
        error: `${R1PT_TIMELINE_PATH} is not valid UTF-8 JSON.`,
      };
    }
    const parsedTimeline = R1ptTimelineArtifactSchema.safeParse(rawTimeline);
    if (!parsedTimeline.success) {
      return {
        ok: false,
        code: 'invalid_ir',
        error: `${R1PT_TIMELINE_PATH} failed schema validation.`,
      };
    }
    if (parsedTimeline.data.presentationId !== presentation.id) {
      return {
        ok: false,
        code: 'invalid_ir',
        error: `${R1PT_TIMELINE_PATH} presentationId mismatch.`,
      };
    }
    const hydratedSlides: CompiledSlideTimeline[] = parsedTimeline.data.slides.map((rawSlide) => {
      const s = rawSlide as unknown as CompiledSlideTimeline;
      const irSlide = presentation.slides.find((ps) => ps.id === s.slideId);
      const trKind =
        s.transition?.sourceKind && s.transition.sourceKind !== 'none'
          ? s.transition.sourceKind
          : s.transition?.id ?? irSlide?.transition ?? 'fade';
      const resolvedPlan = defaultTransitionRegistry.resolve(
        {
          transition: trKind as NonNullable<typeof irSlide>['transition'],
          transitionSpec: irSlide?.transitionSpec,
        },
        {
          motion: compiledTheme.motion,
          direction: s.transition?.direction ?? 'forward',
          rtl: s.transition?.rtl ?? false,
          reducedMotion: s.transition?.reducedMotionApplied ?? false,
        },
      );
      return {
        ...s,
        transition: {
          ...resolvedPlan,
          ...(s.transition ?? {}),
          evaluateAt: resolvedPlan.evaluateAt,
        },
      };
    });

    timeline = {
      presentationId: parsedTimeline.data.presentationId,
      title: presentation.title,
      totalDurationMs: parsedTimeline.data.totalDurationMs,
      stage: parsedTimeline.data.stage,
      motion: parsedTimeline.data.motion as unknown as CompiledThemeSystem['motion'],
      slides: hydratedSlides,
    };
  } else {
    timeline = compilePresentationTimeline(presentation, compiledTheme);
  }

  // 3. Parse optional META-INF/licenses/fonts.json
  let fontLicenses: R1ptFontLicensesManifest | undefined;
  const fontLicBytes = extractedFiles.get(R1PT_FONT_LICENSES_PATH);
  if (fontLicBytes) {
    let rawFontLic: unknown;
    try {
      rawFontLic = JSON.parse(UTF8_DECODER.decode(fontLicBytes));
    } catch {
      return {
        ok: false,
        code: 'invalid_manifest',
        error: `${R1PT_FONT_LICENSES_PATH} is not valid UTF-8 JSON.`,
      };
    }
    const parsedFontLic = R1ptFontLicensesManifestSchema.safeParse(rawFontLic);
    if (!parsedFontLic.success) {
      return {
        ok: false,
        code: 'invalid_manifest',
        error: `${R1PT_FONT_LICENSES_PATH} failed schema validation.`,
      };
    }
    fontLicenses = parsedFontLic.data;
  }

  // 4. Parse & cross-verify optional integrity/integrity.json
  let integrityArtifact: R1ptIntegrityArtifact | undefined;
  const integrityBytes = extractedFiles.get(R1PT_INTEGRITY_PATH);
  if (integrityBytes) {
    let rawInt: unknown;
    try {
      rawInt = JSON.parse(UTF8_DECODER.decode(integrityBytes));
    } catch {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH} is not valid UTF-8 JSON.`,
      };
    }
    const parsedInt = R1ptIntegrityArtifactSchema.safeParse(rawInt);
    if (!parsedInt.success) {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH} failed schema validation.`,
      };
    }
    integrityArtifact = parsedInt.data;

    const irActual = sha256Hex(extractedFiles.get(R1PT_PRESENTATION_IR_PATH)!);
    if (irActual !== integrityArtifact.irSha256) {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH}.irSha256 disagrees with verified ${R1PT_PRESENTATION_IR_PATH}.`,
      };
    }
    if (themeJsonBytes && sha256Hex(themeJsonBytes) !== integrityArtifact.themeSha256) {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH}.themeSha256 disagrees with verified ${R1PT_THEME_PATH}.`,
      };
    }
    if (themeCssBytes && sha256Hex(themeCssBytes) !== integrityArtifact.themeCssSha256) {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH}.themeCssSha256 disagrees with verified ${R1PT_THEME_CSS_PATH}.`,
      };
    }
    if (timelineBytes && sha256Hex(timelineBytes) !== integrityArtifact.timelineSha256) {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH}.timelineSha256 disagrees with verified ${R1PT_TIMELINE_PATH}.`,
      };
    }
    if (fontLicBytes && sha256Hex(fontLicBytes) !== integrityArtifact.fontLicensesSha256) {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH}.fontLicensesSha256 disagrees with verified ${R1PT_FONT_LICENSES_PATH}.`,
      };
    }
    for (const [assetId, digestInfo] of Object.entries(integrityArtifact.assetDigests)) {
      const actualAsset = extractedFiles.get(digestInfo.path);
      if (!actualAsset || sha256Hex(actualAsset) !== digestInfo.sha256) {
        return {
          ok: false,
          code: 'hash_mismatch',
          error: `${R1PT_INTEGRITY_PATH}.assetDigests["${assetId}"] failed integrity check.`,
        };
      }
    }
  }

  // Ensure compiler metadata version defaults cleanly on extracted packages
  if (!compiledTheme.metadata.compilerVersion) {
    compiledTheme = {
      ...compiledTheme,
      metadata: {
        ...compiledTheme.metadata,
        compilerVersion: THEME_COMPILER_VERSION,
      },
    };
  }

  const assetLoader = new PackageAssetLoader(registry);
  const offlineAudit = auditOfflinePackageReadiness({
    presentation,
    registry,
    themeCss,
    extractedFiles,
  });

  return {
    ok: true,
    trustState: verified.trustState,
    integrityReport: verified.integrityReport,
    authenticity: verified.authenticity,
    ...(verified.signatureVerification
      ? { signatureVerification: verified.signatureVerification }
      : {}),
    compatibility: verified.compatibility,
    manifest,
    presentation,
    compiledTheme,
    themeCss,
    themeBrief,
    timeline,
    registry,
    assetLoader,
    assetAudit: verified.assetAudit,
    ...(fontLicenses ? { fontLicenses } : {}),
    ...(integrityArtifact ? { integrityArtifact } : {}),
    offlineAudit,
    sandboxPolicy: {
      sandbox: SCENE_SANDBOX_FLAGS,
      csp: buildSceneCspHeader({ allowBlobMedia: true, allowWebglEval: false }),
      permissions: RUNTIME_PERMISSIONS.sceneSandbox,
    },
    extractedFiles,
  };
}

// ─── Legacy v3 Import & v4-to-v3 Downgrade Export Helpers ─────────────────────

export type UnifiedPresentationImportResult =
  | {
      readonly ok: true;
      readonly format: 'r1pt';
      readonly presentation: PresentationIRv4;
      readonly extracted: Extract<ExtractR1ptResult, { ok: true }>;
      readonly warnings: readonly string[];
    }
  | {
      readonly ok: true;
      readonly format: 'ir-v4-json' | 'legacy-v3-json';
      readonly presentation: PresentationIRv4;
      readonly legacyDocument?: Presentation;
      readonly convertedFromVersion?: 1 | 2 | 3;
      readonly warnings: readonly string[];
    }
  | {
      readonly ok: false;
      readonly code: string;
      readonly error: string;
      readonly details?: readonly string[];
    };

function looksLikeZip(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

/**
 * Import either a native `.r1pt` ZIP archive, a standalone IR v4 JSON file, or
 * a legacy `.r1presentation.json` (v1/v2/v3) document using one safe entrypoint.
 */
export async function importPresentationPackageOrLegacy(
  input: Uint8Array | string | unknown,
  options: ExtractR1ptOptions,
): Promise<UnifiedPresentationImportResult> {
  if (input instanceof Uint8Array) {
    if (looksLikeZip(input)) {
      const extracted = await extractR1ptPackage(input, options);
      if (!extracted.ok) {
        return {
          ok: false,
          code: extracted.code,
          error: extracted.error,
          details: extracted.details,
        };
      }
      return {
        ok: true,
        format: 'r1pt',
        presentation: extracted.presentation,
        extracted,
        warnings: [...extracted.compatibility.warnings, ...extracted.offlineAudit.issues],
      };
    }
    try {
      const jsonObj = JSON.parse(UTF8_DECODER.decode(input));
      return importPresentationPackageOrLegacy(jsonObj, options);
    } catch {
      return {
        ok: false,
        code: 'not_a_zip',
        error: 'Binary file is neither a valid .r1pt ZIP archive nor UTF-8 presentation JSON.',
      };
    }
  }

  let rawObj: unknown = input;
  if (typeof input === 'string') {
    try {
      rawObj = JSON.parse(input);
    } catch {
      return { ok: false, code: 'invalid_json', error: 'Presentation file is not valid JSON.' };
    }
  }

  let claimedVersion: number;
  try {
    claimedVersion = readSchemaVersion(rawObj);
  } catch (err) {
    return {
      ok: false,
      code: 'invalid_schema_version',
      error: err instanceof Error ? err.message : 'Unable to determine presentation schemaVersion.',
    };
  }

  if (claimedVersion >= 4) {
    const v4 = readPresentationAsV4(rawObj);
    if (!v4.ok) {
      return {
        ok: false,
        code: 'invalid_ir',
        error: v4.errors[0] ?? 'Invalid IR v4 document.',
        details: v4.errors,
      };
    }
    return {
      ok: true,
      format: 'ir-v4-json',
      presentation: v4.doc,
      warnings: v4.warnings,
    };
  }

  const legacy = parsePortableDocument(rawObj);
  if (!legacy.ok) {
    return { ok: false, code: 'invalid_legacy_v3', error: legacy.error };
  }
  const adapted = adaptV3ToV4(legacy.doc, {
    sourceVersion: claimedVersion as 1 | 2 | 3,
  });
  return {
    ok: true,
    format: 'legacy-v3-json',
    presentation: adapted.doc,
    legacyDocument: legacy.doc,
    convertedFromVersion: claimedVersion as 1 | 2 | 3,
    warnings: adapted.warnings,
  };
}

/**
 * Project a Studio 4.0 Presentation IR v4 document into a validated legacy v3
 * `.r1presentation.json` payload with explicit feature-downgrade warnings.
 */
export function exportV4ToLegacyV3Portable(doc: PresentationIRv4): {
  doc: Presentation;
  jsonBytes: Uint8Array;
  json: string;
  filename: string;
  warnings: readonly string[];
} {
  const projected = projectV4ToV3Compat(doc);
  const warnings = [...projected.warnings];

  if (doc.stage.width !== 1280 || doc.stage.height !== 720) {
    warnings.push(
      `Stage dimensions (${doc.stage.width}x${doc.stage.height}) and responsive scalingMode ("${doc.stage.scalingMode}") are simplified to legacy v3 settings.size.`,
    );
  }
  const embeddedAssetCount = Object.keys(doc.assets.assets).length;
  if (embeddedAssetCount > 0) {
    warnings.push(
      `${embeddedAssetCount} content-addressed binary asset(s) from .r1pt manifest cannot be embedded inside JSON-only v3 .r1presentation.json.`,
    );
  }
  const fontCount = doc.theme.inlineSpec?.typography.fontAssets.length ?? 0;
  if (fontCount > 0) {
    warnings.push(
      `${fontCount} Studio 4.0 font descriptor(s) with SPDX license attestations downgraded to v3 fontPair stack strings.`,
    );
  }

  const jsonBytes = canonicalizeJsonBytes(projected.doc);
  const json = JSON.stringify(projected.doc, null, 2);
  return {
    doc: projected.doc,
    jsonBytes,
    json,
    filename: portableFilename(projected.doc.title),
    warnings,
  };
}
