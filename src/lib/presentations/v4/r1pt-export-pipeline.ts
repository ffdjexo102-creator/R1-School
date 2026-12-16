// ─── R1 Presentation Studio 4.0: Native .r1pt Export Pipeline ─────────────────
// Executes the deterministic 10-stage Studio 4.0 export pipeline:
//   PresentationIRv4 / v3
//     → Validation
//     → Theme Compilation
//     → Timeline Compilation
//     → Asset Collection
//     → Font Collection
//     → Package Manifest
//     → Integrity Generation
//     → Signing (optional/required Ed25519 without bundled secrets)
//     → Deterministic ZIP Assembly
//     → Final Package Validation
// Produces reproducible, offline-ready `.r1pt` Uint8Array archives.

import { createPublicKey } from 'node:crypto';
import JSZip from 'jszip';
import { z } from 'zod';
import { stableId } from '../schema';
import type { Studio4EnrichmentResult } from './agent-pipeline-v4';
import {
  AssetRefSchema,
  AssetRegistry,
  LocalAssetManifestSchema,
  auditPresentationAssets,
  inspectAssetBinary,
  type AssetRecord,
  type AssetRef,
} from './asset-registry';
import {
  SHA256_HEX_RE,
  canonicalizeJsonBytes,
  sha256Hex,
} from './canonical-json';
import {
  PresentationIRv4Schema,
  stripSharingSecretsV4,
  validatePresentationIRv4,
  type PresentationIRv4,
} from './ir';
import {
  R1PT_CHOREOGRAPHY_PATH,
  R1PT_DETERMINISTIC_ZIP_DATE,
  R1PT_FONT_LICENSES_PATH,
  R1PT_INTEGRITY_PATH,
  R1PT_MANIFEST_PATH,
  R1PT_MIME_TYPE,
  R1PT_MIMETYPE_PATH,
  R1PT_OFFLINE_PLAYER_PATH,
  R1PT_PRESENTATION_IR_PATH,
  R1PT_SIGNATURE_PATH,
  R1PT_THEME_BRIEF_PATH,
  R1PT_THEME_CSS_PATH,
  R1PT_THEME_PATH,
  R1PT_TIMELINE_PATH,
  buildCanonicalR1ptManifest,
  r1ptFilename,
  type PackageFilePayload,
  type R1ptManifest,
} from './package-contract';
import {
  verifyR1ptPackageBuffer,
  type VerifyR1ptResult,
} from './package-security';
import {
  collectPackageFonts,
  type R1ptFontLicensesManifest,
} from './r1pt-font-packager';
import {
  R1ptCompiledThemeArtifactSchema,
  R1ptIntegrityArtifactSchema,
  R1ptIntegrityAssetDigestSchema,
  R1ptTimelineArtifactSchema,
  type R1ptCompiledThemeArtifact,
  type R1ptIntegrityArtifact,
  type R1ptTimelineArtifact,
} from './r1pt-trust-and-sandbox';
import { scanOfflinePayloadSafety } from './r1pt-zip-audit';
import {
  createTrustStore,
  serializeSignatureEnvelope,
  signCanonicalManifest,
  type R1ptSignatureEnvelope,
} from './signing';
import { compileThemeV4Safe } from './theme-compiler';
import {
  StageConfigV4Schema,
  ThemeSpecV4Schema,
  adaptLegacyThemeV3,
  type CompiledThemeSystem,
  type StageConfigV4,
  type ThemeSpecV4,
} from './theme-stage';
import {
  compilePresentationTimeline,
  type PresentationTimeline,
} from './timeline-engine';
import { readPresentationAsV4, readV3Presentation } from './v3-adapter';

// ─── Structured Package Artifact Schemas ──────────────────────────────────────

// Re-export browser-safe package artifact schemas & types
export {
  R1ptCompiledThemeArtifactSchema,
  R1ptIntegrityArtifactSchema,
  R1ptIntegrityAssetDigestSchema,
  R1ptTimelineArtifactSchema,
  type R1ptCompiledThemeArtifact,
  type R1ptIntegrityArtifact,
  type R1ptTimelineArtifact,
};

// ─── Export Options & Result Types ────────────────────────────────────────────

export interface R1ptSigningKeyMaterial {
  keyId: string;
  privateKeyPem: string;
  publicKeyPem?: string;
  signedAt?: string;
}

export type R1ptSigningConfig =
  | { mode: 'none' }
  | {
      mode: 'optional' | 'required';
      keyId?: string;
      privateKeyPem?: string;
      publicKeyPem?: string;
      signedAt?: string;
      resolveSigningKey?: () => R1ptSigningKeyMaterial | null | undefined;
    };

export interface ExportR1ptInput {
  presentation: unknown;
  registry?: AssetRegistry;
  signing?: R1ptSigningConfig;
  profile?: 'desktop' | 'mobile';
  stage?: StageConfigV4;
  rtl?: boolean;
  reducedMotion?: boolean;
  deterministicTimestamp?: string;
  fontNoticeTexts?: ReadonlyMap<string, string>;
  strictRequiredFonts?: boolean;
  includeChoreographyEntrypoint?: boolean;
  offlinePlayerHtml?: string;
  extraLicenseFiles?: readonly { path: string; bytes: Uint8Array; mimeType: string }[];
}

export type ExportR1ptStage =
  | 'input-adaptation'
  | 'validation'
  | 'theme-compilation'
  | 'timeline-compilation'
  | 'asset-collection'
  | 'font-collection'
  | 'manifest'
  | 'integrity'
  | 'signing'
  | 'zip-assembly'
  | 'final-validation';

export type ExportR1ptResult =
  | {
      readonly ok: true;
      readonly buffer: Uint8Array;
      readonly filename: string;
      readonly packageSha256: string;
      readonly manifest: R1ptManifest;
      readonly presentation: PresentationIRv4;
      readonly compiledTheme: CompiledThemeSystem;
      readonly timeline: PresentationTimeline;
      readonly integrityArtifact: R1ptIntegrityArtifact;
      readonly fontLicenses: R1ptFontLicensesManifest;
      readonly signature?: R1ptSignatureEnvelope;
      readonly signingStatus: 'signed' | 'unsigned-local' | 'signing-key-unavailable';
      readonly convertedFromVersion?: 1 | 2 | 3;
      readonly warnings: readonly string[];
      readonly verification: Extract<VerifyR1ptResult, { ok: true }>;
    }
  | {
      readonly ok: false;
      readonly stage: ExportR1ptStage;
      readonly code: string;
      readonly error: string;
      readonly errors?: readonly string[];
    };

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isRemoteHttpUrl(val?: string): boolean {
  return typeof val === 'string' && /^https?:\/\//i.test(val.trim());
}

function deriveDeterministicTimestamp(doc: PresentationIRv4, explicit?: string): string {
  if (explicit && explicit.trim()) return explicit.trim();
  if (doc.metadata.updatedAt && doc.metadata.updatedAt.trim()) return doc.metadata.updatedAt.trim();
  if (doc.metadata.createdAt && doc.metadata.createdAt.trim()) return doc.metadata.createdAt.trim();
  return '2026-12-06T00:00:00.000Z';
}

function buildChoreographyArtifact(
  doc: PresentationIRv4,
  timeline: PresentationTimeline,
): Record<string, unknown> {
  return {
    schemaVersion: '1.0.0',
    presentationId: doc.id,
    motionProfile: timeline.motion.profile,
    slides: doc.slides.map((s, idx) => {
      const ts = timeline.slides.find((entry) => entry.slideId === s.id);
      return {
        slideIndex: idx,
        slideId: s.id,
        transition: s.transitionSpec ?? {
          kind: s.transition,
          runtime: 'css',
          durationMs: Math.round((s.transitionDuration ?? 0.45) * 1000),
          easing: s.transitionEasing ?? 'ease-out',
          fallbackTransitionKind: 'fade',
        },
        fragments: s.animation?.fragments ?? [],
        tracks: s.animation?.tracks ?? [],
        compiledDurationMs: ts?.durationMs ?? s.animation?.durationMs ?? 0,
      };
    }),
  };
}

function buildThemeArtifact(compiled: CompiledThemeSystem): R1ptCompiledThemeArtifact {
  return R1ptCompiledThemeArtifactSchema.parse({
    schemaVersion: '1.0.0',
    compilerVersion: compiled.metadata.compilerVersion,
    themeId: compiled.metadata.id,
    contentHash: compiled.contentHash,
    spec: compiled.spec,
    metadata: compiled.metadata as unknown as Record<string, unknown>,
    tokens: compiled.tokens as unknown as Record<string, unknown>,
    typography: compiled.typography as unknown as Record<string, unknown>,
    layout: compiled.layout as unknown as Record<string, unknown>,
    motion: compiled.motion as unknown as Record<string, unknown>,
    contrast: compiled.contrast as unknown as Record<string, unknown>,
  });
}

function buildTimelineArtifact(timeline: PresentationTimeline): R1ptTimelineArtifact {
  const serializableSlides = timeline.slides.map((s) => {
    const { evaluateAt: _eval, ...serializableTransition } = s.transition;
    void _eval;
    return {
      ...s,
      transition: serializableTransition,
    } as unknown as Record<string, unknown>;
  });

  return R1ptTimelineArtifactSchema.parse({
    schemaVersion: '1.0.0',
    presentationId: timeline.presentationId,
    totalDurationMs: timeline.totalDurationMs,
    stage: {
      width: timeline.stage.width,
      height: timeline.stage.height,
    },
    motion: timeline.motion as unknown as Record<string, unknown>,
    slides: serializableSlides,
  });
}

// ─── 10-Stage Deterministic Export Pipeline ───────────────────────────────────

/**
 * Package a validated Presentation IR v4 (or auto-adapted v1/v2/v3 presentation)
 * into a self-contained, integrity-verified `.r1pt` ZIP archive.
 */
export async function exportPresentationToR1pt(
  input: ExportR1ptInput,
): Promise<ExportR1ptResult> {
  const warnings: string[] = [];
  const profile = input.profile ?? 'desktop';

  // Stage 1: Input normalization & legacy v1–v3 -> v4 adaptation
  const adapted = readPresentationAsV4(input.presentation);
  if (!adapted.ok) {
    return {
      ok: false,
      stage: 'input-adaptation',
      code: 'invalid_presentation',
      error: adapted.errors[0] ?? 'Presentation could not be parsed.',
      errors: adapted.errors,
    };
  }
  let workingDoc = stripSharingSecretsV4(adapted.doc);
  warnings.push(...adapted.warnings);
  if (input.stage) {
    const parsedStage = StageConfigV4Schema.parse(input.stage);
    workingDoc = {
      ...workingDoc,
      stage: parsedStage,
      settings: {
        ...workingDoc.settings,
        size: { w: parsedStage.width, h: parsedStage.height },
      },
    };
  }

  const timestamp = deriveDeterministicTimestamp(workingDoc, input.deterministicTimestamp);

  // Stage 2: Initial IR v4 validation
  const preCheck = validatePresentationIRv4(workingDoc, { strictAssetRefs: false });
  if (!preCheck.valid) {
    return {
      ok: false,
      stage: 'validation',
      code: 'invalid_ir',
      error: preCheck.issues[0]?.message ?? 'Presentation IR v4 validation failed.',
      errors: preCheck.issues.map((i) => `${i.path}: ${i.message}`),
    };
  }

  // Stage 3: Authoritative Theme Spec resolution & compilation
  const initialThemeSpec: ThemeSpecV4 =
    workingDoc.theme.inlineSpec ??
    adaptLegacyThemeV3(workingDoc.theme.legacyTheme ?? { name: 'R1 Editorial' }).spec;

  // Stage 6 precondition: Font Collection & SPDX License verification
  const sourceRegistry = input.registry ?? new AssetRegistry();
  const fontCollection = collectPackageFonts({
    themeSpec: initialThemeSpec,
    registry: sourceRegistry,
    generatedAt: timestamp,
    fontNoticeTexts: input.fontNoticeTexts,
    strictRequiredFonts: input.strictRequiredFonts ?? true,
  });
  if (!fontCollection.ok) {
    const firstErr = fontCollection.errors[0];
    return {
      ok: false,
      stage: 'font-collection',
      code: firstErr.code,
      error: firstErr.message,
      errors: fontCollection.errors.map((e) => e.message),
    };
  }
  warnings.push(...fontCollection.warnings);

  const finalizedThemeSpec: ThemeSpecV4 = {
    ...initialThemeSpec,
    typography: {
      ...initialThemeSpec.typography,
      fontAssets: [...fontCollection.packagedFontAssets],
    },
  };

  // Offline CSS uses pure CSS tokens & reduced-motion rules (`includeFontFaces: false`);
  // embedded fonts load cleanly from local asset blobs via PackageAssetLoader.
  const themeCompileRes = compileThemeV4Safe(finalizedThemeSpec, {
    stage: workingDoc.stage,
    includeFontFaces: false,
  });
  if (!themeCompileRes.ok) {
    return {
      ok: false,
      stage: 'theme-compilation',
      code: themeCompileRes.errors[0]?.code ?? 'theme_compile_failed',
      error: themeCompileRes.errors[0]?.message ?? 'Theme compilation failed.',
      errors: themeCompileRes.errors.map((e) => `${e.path}: ${e.message}`),
    };
  }
  const compiledTheme = themeCompileRes.artifacts;

  // Stage 4: Timeline compilation
  const timeline = compilePresentationTimeline(workingDoc, compiledTheme, {
    rtl: input.rtl,
    reducedMotion: input.reducedMotion,
  });

  // Stage 5: Asset Collection (images, graphics, audio, video — no remote URLs, no executables)
  const collectedRecords = new Map<string, AssetRecord>();
  const collectedBinaries = new Map<string, Uint8Array>();

  const collectRef = (ref: AssetRef, location: string): { ok: true } | { ok: false; code: string; error: string } => {
    const resolved = sourceRegistry.resolveLocalRef(ref, { verifyHash: true });
    if (!resolved.ok) {
      return { ok: false, code: resolved.code, error: `${location}: ${resolved.message}` };
    }
    const inspected = inspectAssetBinary(
      resolved.bytes,
      resolved.record.mimeType,
      resolved.record.originalFilename ?? resolved.record.packagePath,
    );
    if (!inspected.ok) {
      return {
        ok: false,
        code: 'invalid_asset',
        error: `${location}: Asset binary validation failed (${inspected.error}).`,
      };
    }
    const safety = scanOfflinePayloadSafety(resolved.packagePath, resolved.bytes, 'asset');
    if (!safety.ok) {
      return { ok: false, code: 'unsafe_payload', error: `${location}: ${safety.error}` };
    }
    collectedRecords.set(resolved.record.assetId, resolved.record);
    collectedBinaries.set(resolved.record.assetId, resolved.bytes);
    return { ok: true };
  };

  for (let si = 0; si < workingDoc.slides.length; si += 1) {
    const slide = workingDoc.slides[si];
    const spath = `slides[${si}]`;
    if (slide.backgroundAssetRef) {
      const r = collectRef(slide.backgroundAssetRef, `${spath}.backgroundAssetRef`);
      if (!r.ok) return { ok: false, stage: 'asset-collection', code: r.code, error: r.error };
    } else if (isRemoteHttpUrl(slide.background?.imageUrl)) {
      return {
        ok: false,
        stage: 'asset-collection',
        code: 'unresolved_remote_url',
        error: `${spath}.background.imageUrl references remote URL "${slide.background.imageUrl}"; offline .r1pt packages forbid remote assets.`,
      };
    }

    for (let ei = 0; ei < slide.elements.length; ei += 1) {
      const el = slide.elements[ei];
      const epath = `${spath}.elements[${ei}]`;
      if (el.assetRef) {
        const r = collectRef(el.assetRef, `${epath}.assetRef`);
        if (!r.ok) return { ok: false, stage: 'asset-collection', code: r.code, error: r.error };
      } else if (isRemoteHttpUrl(el.imageUrl) || isRemoteHttpUrl(el.imageSlot?.imageUrl)) {
        return {
          ok: false,
          stage: 'asset-collection',
          code: 'unresolved_remote_url',
          error: `${epath} (${el.id}) references an unresolved remote URL; localize assets into AssetRegistry before exporting .r1pt.`,
        };
      } else if (el.imageSlot?.assetId) {
        const r = collectRef(
          { assetId: el.imageSlot.assetId, category: 'image' },
          `${epath}.imageSlot.assetId`,
        );
        if (!r.ok) return { ok: false, stage: 'asset-collection', code: r.code, error: r.error };
      }
    }
  }

  // Collect assets declared under extensions.r1InteractiveBundle.assets (e.g. .glb models)
  const interactiveBundle = workingDoc.extensions?.r1InteractiveBundle;
  if (interactiveBundle && typeof interactiveBundle === 'object' && !Array.isArray(interactiveBundle)) {
    const bundleAssets = (interactiveBundle as Record<string, unknown>).assets;
    if (bundleAssets && typeof bundleAssets === 'object' && !Array.isArray(bundleAssets)) {
      for (const [assetKey, rawRef] of Object.entries(bundleAssets)) {
        const parsedRef = AssetRefSchema.safeParse(rawRef);
        if (!parsedRef.success) continue;
        const r = collectRef(parsedRef.data, `extensions.r1InteractiveBundle.assets.${assetKey}`);
        if (!r.ok) return { ok: false, stage: 'asset-collection', code: r.code, error: r.error };
      }
    }
  }

  // Also ensure any asset already declared directly inside `doc.assets.assets` exists cleanly with valid bytes
  for (const [assetId, declRec] of Object.entries(workingDoc.assets.assets)) {
    if (collectedRecords.has(assetId)) continue;
    const resolved = sourceRegistry.resolveLocalRef(
      { assetId, category: declRec.category },
      { verifyHash: true },
    );
    if (!resolved.ok) {
      return {
        ok: false,
        stage: 'asset-collection',
        code: resolved.code,
        error: `assets.assets.${assetId}: ${resolved.message}`,
      };
    }
    const safety = scanOfflinePayloadSafety(resolved.packagePath, resolved.bytes, 'asset');
    if (!safety.ok) {
      return { ok: false, stage: 'asset-collection', code: 'unsafe_payload', error: safety.error };
    }
    collectedRecords.set(resolved.record.assetId, resolved.record);
    collectedBinaries.set(resolved.record.assetId, resolved.bytes);
  }

  // Merge verified embedded fonts cleanly into collected records/binaries
  for (const fontRec of fontCollection.embeddedRecords) {
    const fontBytes = sourceRegistry.getBytes(fontRec.assetId);
    if (!fontBytes) {
      return {
        ok: false,
        stage: 'font-collection',
        code: 'missing_font_asset',
        error: `Embedded font binary missing for "${fontRec.assetId}".`,
      };
    }
    collectedRecords.set(fontRec.assetId, fontRec);
    collectedBinaries.set(fontRec.assetId, fontBytes);
  }

  // Build synchronized LocalAssetManifest and final IR v4
  const packageAssetsObj: Record<string, AssetRecord> = {};
  const assetRegistryForAudit = new AssetRegistry();
  const sortedAssetIds = [...collectedRecords.keys()].sort();
  for (const aid of sortedAssetIds) {
    const rec = collectedRecords.get(aid)!;
    const bin = collectedBinaries.get(aid)!;
    packageAssetsObj[aid] = rec;
    assetRegistryForAudit.register({
      bytes: bin,
      declaredMime: rec.mimeType,
      filename: rec.originalFilename ?? rec.packagePath,
      license: rec.license,
      sourceOrigin: rec.sourceOrigin,
    });
  }

  const finalPresentation = PresentationIRv4Schema.parse({
    ...workingDoc,
    metadata: {
      ...workingDoc.metadata,
      createdAt: workingDoc.metadata.createdAt || timestamp,
      updatedAt: workingDoc.metadata.updatedAt || timestamp,
    },
    theme: {
      themeId: compiledTheme.metadata.id,
      specVersion: compiledTheme.spec.specVersion,
      inlineSpec: compiledTheme.spec,
      legacyTheme: workingDoc.theme.legacyTheme,
    },
    assets: LocalAssetManifestSchema.parse({
      manifestVersion: '1.0.0',
      assets: packageAssetsObj,
    }),
  });

  const postIrCheck = validatePresentationIRv4(finalPresentation, { strictAssetRefs: true });
  if (!postIrCheck.valid) {
    return {
      ok: false,
      stage: 'validation',
      code: 'invalid_ir',
      error: postIrCheck.issues[0]?.message ?? 'Final IR v4 validation failed.',
      errors: postIrCheck.issues.map((i) => `${i.path}: ${i.message}`),
    };
  }

  const assetAudit = auditPresentationAssets(finalPresentation, assetRegistryForAudit);
  if (!assetAudit.readyForPackaging) {
    return {
      ok: false,
      stage: 'asset-collection',
      code: assetAudit.issues.find((i) => i.severity === 'error')?.code ?? 'invalid_asset',
      error:
        assetAudit.issues.find((i) => i.severity === 'error')?.message ??
        'Final asset packaging audit failed.',
      errors: assetAudit.issues.map((i) => `${i.path}: ${i.message}`),
    };
  }

  // Stage 7: Build canonical payload files & integrity artifact
  const mimetypeBytes = new TextEncoder().encode(R1PT_MIME_TYPE);
  const irBytes = canonicalizeJsonBytes(finalPresentation);
  const themeArtifact = buildThemeArtifact(compiledTheme);
  const themeBytes = canonicalizeJsonBytes(themeArtifact);
  const themeCssBytes = new TextEncoder().encode(compiledTheme.stylesheetText);
  const frameMarkdownBytes = new TextEncoder().encode(compiledTheme.frameMarkdown);
  const timelineArtifact = buildTimelineArtifact(timeline);
  const timelineBytes = canonicalizeJsonBytes(timelineArtifact);

  const fontLicensesFile = fontCollection.licenseFiles.find(
    (f) => f.path === R1PT_FONT_LICENSES_PATH,
  )!;

  const assetDigests: R1ptIntegrityArtifact['assetDigests'] = {};
  for (const aid of sortedAssetIds) {
    const rec = collectedRecords.get(aid)!;
    assetDigests[aid] = {
      path: rec.packagePath,
      sha256: rec.sha256,
      byteLength: rec.byteLength,
      mimeType: rec.mimeType,
      category: rec.category,
    };
  }

  const integrityArtifact = R1ptIntegrityArtifactSchema.parse({
    schemaVersion: '1.0.0',
    algorithm: 'sha256',
    generatedAt: timestamp,
    presentationId: finalPresentation.id,
    irSha256: sha256Hex(irBytes),
    themeSha256: sha256Hex(themeBytes),
    themeCssSha256: sha256Hex(themeCssBytes),
    timelineSha256: sha256Hex(timelineBytes),
    fontLicensesSha256: sha256Hex(fontLicensesFile.bytes),
    assetDigests,
    fontLicenseCount: fontCollection.licenseManifest.fonts.length,
    offlineReady: true,
  });
  const integrityBytes = canonicalizeJsonBytes(integrityArtifact);

  const payloadFiles: PackageFilePayload[] = [
    {
      path: R1PT_MIMETYPE_PATH,
      bytes: mimetypeBytes,
      mimeType: 'text/plain',
      role: 'mimetype',
    },
    {
      path: R1PT_PRESENTATION_IR_PATH,
      bytes: irBytes,
      mimeType: 'application/json',
      role: 'ir',
    },
    {
      path: R1PT_THEME_PATH,
      bytes: themeBytes,
      mimeType: 'application/json',
      role: 'theme',
    },
    {
      path: R1PT_THEME_CSS_PATH,
      bytes: themeCssBytes,
      mimeType: 'text/css',
      role: 'theme',
    },
    {
      path: R1PT_THEME_BRIEF_PATH,
      bytes: frameMarkdownBytes,
      mimeType: 'text/markdown',
      role: 'theme',
    },
    {
      path: R1PT_TIMELINE_PATH,
      bytes: timelineBytes,
      mimeType: 'application/json',
      role: 'timeline',
    },
    {
      path: R1PT_INTEGRITY_PATH,
      bytes: integrityBytes,
      mimeType: 'application/json',
      role: 'integrity',
    },
    ...fontCollection.licenseFiles,
  ];

  if (input.extraLicenseFiles && input.extraLicenseFiles.length > 0) {
    const seenLic = new Set(fontCollection.licenseFiles.map((f) => f.path));
    const EXTRA_LICENSE_PATH_RE = /^META-INF\/licenses\/[A-Za-z0-9][A-Za-z0-9._-]{0,160}\.(txt|md)$/;
    for (const lf of input.extraLicenseFiles) {
      if (!EXTRA_LICENSE_PATH_RE.test(lf.path) || seenLic.has(lf.path)) {
        return {
          ok: false,
          stage: 'integrity',
          code: 'unsafe_payload',
          error: `Invalid or duplicate extra license path "${lf.path}".`,
        };
      }
      seenLic.add(lf.path);
      payloadFiles.push({
        path: lf.path,
        bytes: lf.bytes,
        mimeType: lf.mimeType || 'text/plain',
        role: 'license',
      });
    }
  }

  const includeChoreography = input.includeChoreographyEntrypoint ?? true;
  if (includeChoreography) {
    payloadFiles.push({
      path: R1PT_CHOREOGRAPHY_PATH,
      bytes: canonicalizeJsonBytes(buildChoreographyArtifact(finalPresentation, timeline)),
      mimeType: 'application/json',
      role: 'timeline',
    });
  }

  if (input.offlinePlayerHtml) {
    payloadFiles.push({
      path: R1PT_OFFLINE_PLAYER_PATH,
      bytes: new TextEncoder().encode(input.offlinePlayerHtml),
      mimeType: 'text/html',
      role: 'player',
    });
  }

  for (const aid of sortedAssetIds) {
    const rec = collectedRecords.get(aid)!;
    const bin = collectedBinaries.get(aid)!;
    payloadFiles.push({
      path: rec.packagePath,
      bytes: bin,
      mimeType: rec.mimeType,
      role: 'asset',
    });
  }

  // Scan all offline non-binary payloads for accidental remote URLs or unsafe content before manifest
  for (const pf of payloadFiles) {
    const safety = scanOfflinePayloadSafety(pf.path, pf.bytes, pf.role);
    if (!safety.ok) {
      return {
        ok: false,
        stage: 'integrity',
        code: 'unsafe_payload',
        error: safety.error,
      };
    }
  }

  // Stage 8: Build canonical manifest.json
  let canonical;
  try {
    canonical = buildCanonicalR1ptManifest({
      createdAt: finalPresentation.metadata.createdAt || timestamp,
      updatedAt: finalPresentation.metadata.updatedAt || timestamp,
      presentation: {
        id: finalPresentation.id,
        title: finalPresentation.title,
        slideCount: finalPresentation.slides.length,
        stage: {
          width: finalPresentation.stage.width,
          height: finalPresentation.stage.height,
          aspectRatio: finalPresentation.stage.aspectRatio,
        },
      },
      runtime: finalPresentation.runtime,
      entrypoints: {
        ir: R1PT_PRESENTATION_IR_PATH,
        theme: R1PT_THEME_PATH,
        themeCss: R1PT_THEME_CSS_PATH,
        themeBrief: R1PT_THEME_BRIEF_PATH,
        timeline: R1PT_TIMELINE_PATH,
        ...(includeChoreography ? { choreography: R1PT_CHOREOGRAPHY_PATH } : {}),
        integrity: R1PT_INTEGRITY_PATH,
        fontLicenses: R1PT_FONT_LICENSES_PATH,
        ...(input.offlinePlayerHtml ? { offlinePlayer: R1PT_OFFLINE_PLAYER_PATH } : {}),
      },
      files: payloadFiles,
    });
  } catch (err) {
    return {
      ok: false,
      stage: 'manifest',
      code: 'manifest_build_failed',
      error: err instanceof Error ? err.message : 'Failed building canonical manifest.',
    };
  }

  // Stage 9: Optional / Required Detached Ed25519 Signing
  const signingCfg: R1ptSigningConfig = input.signing ?? { mode: 'none' };
  let signature: R1ptSignatureEnvelope | undefined;
  let signingStatus: 'signed' | 'unsigned-local' | 'signing-key-unavailable' = 'unsigned-local';
  let resolvedPubKeyPem: string | undefined;
  let resolvedKeyId: string | undefined;

  if (signingCfg.mode !== 'none') {
    const resolvedKey =
      signingCfg.keyId && signingCfg.privateKeyPem
        ? {
            keyId: signingCfg.keyId,
            privateKeyPem: signingCfg.privateKeyPem,
            publicKeyPem: signingCfg.publicKeyPem,
            signedAt: signingCfg.signedAt,
          }
        : signingCfg.resolveSigningKey?.() ?? null;

    if (!resolvedKey || !resolvedKey.keyId || !resolvedKey.privateKeyPem) {
      if (signingCfg.mode === 'required') {
        return {
          ok: false,
          stage: 'signing',
          code: 'signing_key_unavailable',
          error: 'Signing key is required but no Ed25519 private key or keyId was provided.',
        };
      }
      signingStatus = 'signing-key-unavailable';
      warnings.push('Signing key was unavailable; exported package as unsigned-local with full SHA-256 integrity.');
    } else {
      try {
        signature = signCanonicalManifest({
          canonicalManifestBytes: canonical.canonicalBytes,
          privateKeyPem: resolvedKey.privateKeyPem,
          keyId: resolvedKey.keyId,
          signedAt: resolvedKey.signedAt ?? timestamp,
        });
        signingStatus = 'signed';
        resolvedKeyId = resolvedKey.keyId;
        resolvedPubKeyPem =
          resolvedKey.publicKeyPem ??
          createPublicKey(resolvedKey.privateKeyPem).export({ type: 'spki', format: 'pem' }).toString();
      } catch (err) {
        return {
          ok: false,
          stage: 'signing',
          code: 'signing_failed',
          error: err instanceof Error ? err.message : 'Failed to sign .r1pt manifest.',
        };
      }
    }
  }

  // Stage 10a: Deterministic ZIP Assembly
  let buffer: Uint8Array;
  try {
    const zip = new JSZip();
    const payloadByPath = new Map(payloadFiles.map((f) => [f.path, f]));

    // Write `mimetype` first uncompressed per EPUB/ODF ZIP convention
    zip.file(R1PT_MIMETYPE_PATH, mimetypeBytes, {
      compression: 'STORE',
      createFolders: false,
      date: R1PT_DETERMINISTIC_ZIP_DATE,
    });

    for (const mf of canonical.manifest.files) {
      if (mf.path === R1PT_MIMETYPE_PATH) continue;
      const pf = payloadByPath.get(mf.path)!;
      const useStore = pf.role === 'asset' || pf.role === 'thumbnail';
      zip.file(pf.path, pf.bytes, {
        compression: useStore ? 'STORE' : 'DEFLATE',
        ...(useStore ? {} : { compressionOptions: { level: 6 } }),
        createFolders: false,
        date: R1PT_DETERMINISTIC_ZIP_DATE,
      });
    }

    zip.file(R1PT_MANIFEST_PATH, canonical.canonicalBytes, {
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
      createFolders: false,
      date: R1PT_DETERMINISTIC_ZIP_DATE,
    });

    if (signature) {
      zip.file(R1PT_SIGNATURE_PATH, serializeSignatureEnvelope(signature), {
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
        createFolders: false,
        date: R1PT_DETERMINISTIC_ZIP_DATE,
      });
    }

    for (const entry of Object.values(zip.files)) {
      entry.date = R1PT_DETERMINISTIC_ZIP_DATE;
    }

    buffer = await zip.generateAsync({ type: 'uint8array', platform: 'UNIX' });
  } catch (err) {
    return {
      ok: false,
      stage: 'zip-assembly',
      code: 'zip_assembly_failed',
      error: err instanceof Error ? err.message : 'ZIP archive assembly failed.',
    };
  }

  // Stage 10b: Final Self-Validation (never return an unverified package)
  const verificationTrustStore = createTrustStore(
    resolvedKeyId && resolvedPubKeyPem
      ? [
          {
            keyId: resolvedKeyId,
            algorithm: 'Ed25519',
            publicKeyPem: resolvedPubKeyPem,
            trustLevel: 'user-pinned',
            label: 'Export Verification Key',
            status: 'active',
          },
        ]
      : [],
  );

  const verification = await verifyR1ptPackageBuffer(buffer, {
    profile,
    trustStore: verificationTrustStore,
    allowUnsignedLocal: signingStatus !== 'signed',
    now: new Date(timestamp),
  });

  if (!verification.ok) {
    return {
      ok: false,
      stage: 'final-validation',
      code: verification.code,
      error: `Final package self-validation failed: ${verification.error}`,
      errors: verification.details,
    };
  }

  return {
    ok: true,
    buffer,
    filename: r1ptFilename(finalPresentation.title),
    packageSha256: sha256Hex(buffer),
    manifest: canonical.manifest,
    presentation: finalPresentation,
    compiledTheme,
    timeline,
    integrityArtifact,
    fontLicenses: fontCollection.licenseManifest,
    ...(signature ? { signature } : {}),
    signingStatus,
    ...(adapted.adaptedFromVersion ? { convertedFromVersion: adapted.adaptedFromVersion } : {}),
    warnings,
    verification,
  };
}

/**
 * Convenience wrapper exporting a Phase 4 `Studio4EnrichmentResult` directly
 * into a self-contained `.r1pt` archive.
 */
export async function exportAgentResultToR1pt(
  enrichment: Extract<Studio4EnrichmentResult, { ok: true }>,
  options: Omit<ExportR1ptInput, 'presentation'> = {},
): Promise<ExportR1ptResult> {
  return exportPresentationToR1pt({
    ...options,
    presentation: enrichment.presentationV4,
  });
}

/**
 * Direct adapter helper for exporting a legacy v3 Presentation document into `.r1pt`.
 */
export async function exportLegacyV3ToR1pt(
  v3Presentation: unknown,
  options: Omit<ExportR1ptInput, 'presentation'> = {},
): Promise<ExportR1ptResult> {
  const v3Check = readV3Presentation(v3Presentation);
  if (!v3Check.ok) {
    return {
      ok: false,
      stage: 'input-adaptation',
      code: 'invalid_legacy_v3',
      error: v3Check.errors[0] ?? 'Legacy v3 presentation failed validation.',
      errors: v3Check.errors,
    };
  }
  return exportPresentationToR1pt({
    ...options,
    presentation: v3Presentation,
  });
}
