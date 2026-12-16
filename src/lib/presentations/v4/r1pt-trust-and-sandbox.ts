// ─── R1 Presentation Studio 4.0: Browser-Safe Trust Store & Sandbox Contracts ───
// Pure Zod schemas, Ed25519 trust store registry, Scene Sandbox flags, zero-network
// CSP generator, and runtime IPC bridge contracts with ZERO `node:crypto` or
// `node:fs` imports so client components can bundle cleanly in Next.js / Electron.

import { z } from 'zod';
import { stableId } from '../schema';
import type { AssetRegistry } from './asset-registry';
import { SHA256_HEX_RE } from './canonical-json';
import type { PresentationIRv4 } from './ir';
import { PackageAssetLoader } from './offline-assets';
import { R1PT_THEME_CSS_PATH } from './package-contract';
import { ALLOWED_REDISTRIBUTABLE_FONT_SPDX } from './r1pt-font-packager';
import { scanOfflinePayloadSafety } from './r1pt-zip-audit';
import { StageConfigV4Schema, ThemeSpecV4Schema, themeV3ToSpecV4 } from './theme-stage';

// ─── Detached Signature Constants & Schemas ───────────────────────────────────

export const R1PT_SIGNATURE_VERSION = '1.0.0' as const;
export const R1PT_SIGNATURE_ALGORITHM = 'Ed25519' as const;
export const R1PT_SIGNATURE_DOMAIN_PREFIX = 'R1PT-MANIFEST-SIG-V1\n';

const DOMAIN_PREFIX_BYTES = new TextEncoder().encode(R1PT_SIGNATURE_DOMAIN_PREFIX);

export function buildSigningMessage(canonicalManifestBytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(DOMAIN_PREFIX_BYTES.byteLength + canonicalManifestBytes.byteLength);
  out.set(DOMAIN_PREFIX_BYTES, 0);
  out.set(canonicalManifestBytes, DOMAIN_PREFIX_BYTES.byteLength);
  return out;
}

export const R1ptSignatureEnvelopeSchema = z
  .object({
    signatureVersion: z.literal(R1PT_SIGNATURE_VERSION),
    algorithm: z.literal(R1PT_SIGNATURE_ALGORITHM),
    keyId: stableId,
    signedAt: z.string().trim().min(1).max(64),
    manifestSha256: z.string().regex(SHA256_HEX_RE, 'manifestSha256 must be 64 lowercase hex chars'),
    signature: z
      .string()
      .trim()
      .min(16)
      .max(512)
      .regex(/^[A-Za-z0-9_-]+$/, 'signature must be base64url encoded'),
  })
  .strict();
export type R1ptSignatureEnvelope = z.infer<typeof R1ptSignatureEnvelopeSchema>;

export const EMBEDDED_KEY_FIELDS = [
  'publicKey',
  'publicKeyPem',
  'pubKey',
  'jwk',
  'certificate',
  'cert',
  'x5c',
] as const;

// ─── Application-Controlled Trust Store ────────────────────────────────────────

export const TrustedKeyRecordSchema = z
  .object({
    keyId: stableId,
    algorithm: z.literal(R1PT_SIGNATURE_ALGORITHM),
    publicKeyPem: z.string().trim().min(32).max(2000),
    trustLevel: z.enum(['official-r1', 'institution', 'user-pinned']),
    label: z.string().trim().min(1).max(160),
    status: z.enum(['active', 'revoked', 'expired']).default('active'),
    notBefore: z.string().trim().max(64).optional(),
    notAfter: z.string().trim().max(64).optional(),
  })
  .strict();
export type TrustedKeyRecord = z.infer<typeof TrustedKeyRecordSchema>;

export interface R1ptTrustStore {
  resolve(keyId: string): TrustedKeyRecord | undefined;
  listKeys(): TrustedKeyRecord[];
}

export function createTrustStore(records: TrustedKeyRecord[]): R1ptTrustStore {
  const byId = new Map<string, TrustedKeyRecord>();
  for (const raw of records) {
    const rec = TrustedKeyRecordSchema.parse(raw);
    if (byId.has(rec.keyId)) {
      throw new Error(`Duplicate keyId "${rec.keyId}" in application trust store.`);
    }
    byId.set(rec.keyId, rec);
  }
  return {
    resolve(keyId: string) {
      return byId.get(keyId);
    },
    listKeys() {
      return [...byId.values()].map((r) => ({ ...r }));
    },
  };
}

/**
 * Build the default application trust store from user/institution-pinned public keys.
 * Official R1 publisher keys may be supplied at runtime via configuration without
 * ever shipping private signing material inside the repository.
 */
export function createDefaultR1ptTrustStore(
  pinnedRecords: readonly TrustedKeyRecord[] = [],
): R1ptTrustStore {
  return createTrustStore([...pinnedRecords]);
}

// ─── Signature Verification Verdict Types ─────────────────────────────────────

export type SignatureFailureCode =
  | 'embedded_public_key_forbidden'
  | 'malformed_signature'
  | 'manifest_hash_mismatch'
  | 'untrusted_key'
  | 'revoked_key'
  | 'expired_key'
  | 'not_yet_valid_key'
  | 'invalid_signature';

export type SignatureVerificationResult =
  | {
      ok: true;
      keyId: string;
      trustLevel: TrustedKeyRecord['trustLevel'];
      label: string;
      manifestSha256: string;
      signedAt: string;
    }
  | {
      ok: false;
      code: SignatureFailureCode;
      error: string;
    };

// ─── Verification & Authenticity Types ────────────────────────────────────────

export type R1ptVerificationFailureCode =
  | 'archive_too_large'
  | 'not_a_zip'
  | 'malformed_zip'
  | 'encrypted_entry'
  | 'too_many_entries'
  | 'zip_slip'
  | 'symlink_forbidden'
  | 'duplicate_entry'
  | 'case_collision'
  | 'zip_bomb'
  | 'invalid_mimetype'
  | 'missing_manifest'
  | 'invalid_manifest'
  | 'incompatible_version'
  | 'missing_signature'
  | 'signature_rejected'
  | 'hash_mismatch'
  | 'size_mismatch'
  | 'unlisted_archive_entry'
  | 'missing_manifest_file'
  | 'invalid_ir'
  | 'invalid_asset'
  | 'unsafe_payload'
  | 'read_error';

export type R1ptTrustState = 'verified-trusted' | 'unsigned-local';

export type R1ptSignaturePolicy = 'require-trusted' | 'allow-unsigned' | 'inspect-only';

export interface R1ptIntegrityReport {
  readonly verified: true;
  readonly manifestSha256: string;
  readonly filesVerified: number;
  readonly assetHashesVerified: number;
  readonly totalUncompressedBytes: number;
}

export type R1ptAuthenticityReport =
  | {
      readonly status: 'verified-publisher';
      readonly keyId: string;
      readonly trustLevel: 'official-r1' | 'institution' | 'user-pinned';
      readonly publisherLabel: string;
      readonly signedAt: string;
    }
  | {
      readonly status:
        | 'unsigned'
        | 'untrusted-key'
        | 'revoked-key'
        | 'expired-key'
        | 'not-yet-valid-key'
        | 'invalid-signature'
        | 'malformed-signature'
        | 'embedded-key-rejected';
      readonly keyId?: string;
      readonly reason: string;
    };

// ─── Scene Sandbox, CSP & Trusted Bridge Communication Contracts ──────────────

/** Iframe sandbox flags for untrusted `.r1pt` scene execution (never `allow-same-origin` or `allow-top-navigation`). */
export const SCENE_SANDBOX_FLAGS = 'allow-scripts' as const;

export const FORBIDDEN_SANDBOX_FLAGS = [
  'allow-same-origin',
  'allow-top-navigation',
  'allow-top-navigation-by-user-activation',
  'allow-popups',
  'allow-popups-to-escape-sandbox',
  'allow-forms',
  'allow-modals',
] as const;

export interface SceneCspOptions {
  allowBlobMedia?: boolean;
  allowWebglEval?: false;
}

/**
 * Strict zero-network Content Security Policy for offline `.r1pt` scene
 * iframes and mobile WebViews (`connect-src 'none'`, zero external origins).
 */
export function buildSceneCspHeader(options: SceneCspOptions = {}): string {
  const mediaSrc = options.allowBlobMedia ?? true ? 'blob: data:' : 'none';
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline' blob:",
    "style-src 'unsafe-inline' blob:",
    "img-src 'self' data: blob:",
    "font-src 'self' data: blob:",
    `media-src ${mediaSrc}`,
    "connect-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');
}

export const RUNTIME_PERMISSIONS = {
  sceneSandbox: {
    allowLocalFilesystemRead: false,
    allowLocalFilesystemWrite: false,
    allowNetworkFetch: false,
    allowIndexedDbOrCookies: false,
    allowElectronIpc: false,
    allowSameOriginAccess: false,
    allowWindowOpen: false,
    allowMediaDecode: true,
    allowWebAnimationsApi: true,
    allowWebGlRendering: true,
  },
  offlinePlayerHost: {
    allowNetworkAuthRequired: false,
    allowSignedPackageVerify: true,
    allowLocalAssetRead: true,
    allowCloudSyncWithoutAuth: false,
    allowAiAgentWithoutAuth: false,
  },
} as const;

export const BRIDGE_PROTOCOL_VERSION = '1.0.0' as const;

export const RuntimeBridgeMessageSchema = z.discriminatedUnion('type', [
  z
    .object({
      protocol: z.literal(BRIDGE_PROTOCOL_VERSION),
      nonce: z.string().trim().min(16).max(128),
      source: z.literal('r1-host'),
      type: z.literal('host:seek'),
      timeMs: z.number().finite().min(0).max(3_600_000),
      fragmentIndex: z.number().int().min(0).max(200).optional(),
    })
    .strict(),
  z
    .object({
      protocol: z.literal(BRIDGE_PROTOCOL_VERSION),
      nonce: z.string().trim().min(16).max(128),
      source: z.literal('r1-host'),
      type: z.literal('host:state'),
      playing: z.boolean(),
      reducedMotion: z.boolean(),
    })
    .strict(),
  z
    .object({
      protocol: z.literal(BRIDGE_PROTOCOL_VERSION),
      nonce: z.string().trim().min(16).max(128),
      source: z.literal('r1-scene'),
      type: z.literal('scene:ready'),
      compositionId: stableId,
      durationMs: z.number().finite().min(0).max(3_600_000),
    })
    .strict(),
  z
    .object({
      protocol: z.literal(BRIDGE_PROTOCOL_VERSION),
      nonce: z.string().trim().min(16).max(128),
      source: z.literal('r1-scene'),
      type: z.literal('scene:hotspot'),
      hotspotId: stableId,
      targetSlideId: stableId.optional(),
    })
    .strict(),
  z
    .object({
      protocol: z.literal(BRIDGE_PROTOCOL_VERSION),
      nonce: z.string().trim().min(16).max(128),
      source: z.literal('r1-scene'),
      type: z.literal('scene:fullscreen'),
    })
    .strict(),
  z
    .object({
      protocol: z.literal(BRIDGE_PROTOCOL_VERSION),
      nonce: z.string().trim().min(16).max(128),
      source: z.literal('r1-scene'),
      type: z.literal('scene:chapter'),
      index: z.number().int().min(0).max(500),
    })
    .strict(),
  z
    .object({
      protocol: z.literal(BRIDGE_PROTOCOL_VERSION),
      nonce: z.string().trim().min(16).max(128),
      source: z.literal('r1-scene'),
      type: z.literal('scene:error'),
      code: z.string().trim().min(1).max(64),
      message: z.string().trim().min(1).max(300),
    })
    .strict(),
]);
export type RuntimeBridgeMessage = z.infer<typeof RuntimeBridgeMessageSchema>;

export function validateRuntimeBridgeMessage(
  raw: unknown,
  expectedNonce: string,
  expectedSource?: 'r1-host' | 'r1-scene',
): { ok: true; message: RuntimeBridgeMessage } | { ok: false; error: string } {
  const parsed = RuntimeBridgeMessageSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid runtime bridge message shape.' };
  }
  if (parsed.data.nonce !== expectedNonce) {
    return { ok: false, error: 'Bridge message nonce mismatch.' };
  }
  if (expectedSource && parsed.data.source !== expectedSource) {
    return { ok: false, error: `Unexpected bridge message source "${parsed.data.source}".` };
  }
  return { ok: true, message: parsed.data };
}

// ─── Structured Package Artifact Schemas (Browser-Safe) ───────────────────────

export const R1ptCompiledThemeArtifactSchema = z
  .object({
    schemaVersion: z.literal('1.0.0'),
    compilerVersion: z.string().trim().min(1).max(32),
    themeId: stableId,
    contentHash: z.string().regex(SHA256_HEX_RE),
    spec: ThemeSpecV4Schema,
    metadata: z.record(z.unknown()),
    tokens: z.record(z.unknown()),
    typography: z.record(z.unknown()),
    layout: z.record(z.unknown()),
    motion: z.record(z.unknown()),
    contrast: z.record(z.unknown()),
  })
  .strict();
export type R1ptCompiledThemeArtifact = z.infer<typeof R1ptCompiledThemeArtifactSchema>;

export const R1ptTimelineArtifactSchema = z
  .object({
    schemaVersion: z.literal('1.0.0'),
    presentationId: stableId,
    totalDurationMs: z.number().finite().min(0),
    stage: z
      .object({
        width: z.number().int().positive(),
        height: z.number().int().positive(),
      })
      .strict(),
    motion: z.record(z.unknown()),
    slides: z.array(z.record(z.unknown())),
  })
  .strict();
export type R1ptTimelineArtifact = z.infer<typeof R1ptTimelineArtifactSchema>;

export const R1ptIntegrityAssetDigestSchema = z
  .object({
    path: z.string().trim().min(1).max(240),
    sha256: z.string().regex(SHA256_HEX_RE),
    byteLength: z.number().int().positive(),
    mimeType: z.string().trim().min(1).max(120),
    category: z.enum(['image', 'graphic', 'font', 'audio', 'video', 'model']),
  })
  .strict();

export const R1ptIntegrityArtifactSchema = z
  .object({
    schemaVersion: z.literal('1.0.0'),
    algorithm: z.literal('sha256'),
    generatedAt: z.string().trim().min(1).max(64),
    presentationId: stableId,
    irSha256: z.string().regex(SHA256_HEX_RE),
    themeSha256: z.string().regex(SHA256_HEX_RE),
    themeCssSha256: z.string().regex(SHA256_HEX_RE),
    timelineSha256: z.string().regex(SHA256_HEX_RE),
    fontLicensesSha256: z.string().regex(SHA256_HEX_RE),
    assetDigests: z.record(stableId, R1ptIntegrityAssetDigestSchema),
    fontLicenseCount: z.number().int().min(0),
    offlineReady: z.literal(true),
  })
  .strict();
export type R1ptIntegrityArtifact = z.infer<typeof R1ptIntegrityArtifactSchema>;

// Keep StageConfigV4Schema referenced cleanly for browser callers importing stage types
export { StageConfigV4Schema };

// ─── Offline Playback Readiness Audit (Browser-Safe) ──────────────────────────

export interface OfflineReadinessAudit {
  readonly offlineReady: boolean;
  readonly issues: readonly string[];
  readonly resolvedAssetCount: number;
  readonly loadedFontCount: number;
  readonly fallbackFontCount: number;
}

const ALLOWED_SPDX_SET = new Set<string>(ALLOWED_REDISTRIBUTABLE_FONT_SPDX);

function isRemoteUrl(val: unknown): boolean {
  return typeof val === 'string' && /^(?:https?:\/\/|\/\/[a-z0-9.-]+)/i.test(val.trim());
}

/**
 * Audit a Presentation IR v4 document + local AssetRegistry (and extracted
 * CSS/scene files when present) to confirm zero network dependencies.
 */
export function auditOfflinePackageReadiness(input: {
  presentation: PresentationIRv4;
  registry: AssetRegistry;
  themeCss?: string;
  extractedFiles?: ReadonlyMap<string, Uint8Array>;
}): OfflineReadinessAudit {
  const { presentation, registry, themeCss, extractedFiles } = input;
  const issues: string[] = [];
  let resolvedAssetCount = 0;

  const loader = new PackageAssetLoader(registry);
  try {
    presentation.slides.forEach((slide, si) => {
      if (isRemoteUrl(slide.background?.imageUrl)) {
        issues.push(`slides[${si}].background.imageUrl relies on a remote URL.`);
      }
      if (slide.backgroundAssetRef) {
        const res = loader.resolveAssetUrl(slide.backgroundAssetRef, {
          preferDataUrl: true,
          verifyHash: true,
        });
        if (!res.ok) {
          issues.push(`slides[${si}].backgroundAssetRef: ${res.error}`);
        } else {
          resolvedAssetCount += 1;
        }
      }

      slide.elements.forEach((el, ei) => {
        if (isRemoteUrl(el.imageUrl) || isRemoteUrl(el.imageSlot?.imageUrl)) {
          issues.push(`slides[${si}].elements[${ei}] (${el.id}) contains a remote image URL.`);
        }
        if (el.assetRef) {
          const res = loader.resolveAssetUrl(el.assetRef, {
            preferDataUrl: true,
            verifyHash: true,
          });
          if (!res.ok) {
            issues.push(`slides[${si}].elements[${ei}] (${el.id}): ${res.error}`);
          } else {
            resolvedAssetCount += 1;
          }
        } else if (el.imageSlot?.assetId) {
          const res = loader.resolveAssetUrl(
            { assetId: el.imageSlot.assetId, category: 'image' },
            { preferDataUrl: true, verifyHash: true },
          );
          if (!res.ok) {
            issues.push(`slides[${si}].elements[${ei}].imageSlot: ${res.error}`);
          } else {
            resolvedAssetCount += 1;
          }
        }
      });

      if (slide.scene?.source) {
        const joinedScene = `${slide.scene.source.html}\n${slide.scene.source.css}\n${slide.scene.source.js}`;
        if (/(?:@import\b|\bhttps?:\/\/|\bfetch\s*\(|\bXMLHttpRequest\b)/i.test(joinedScene)) {
          issues.push(`slides[${si}].scene.source contains external network or @import references.`);
        }
      }
    });

    if (themeCss) {
      const cssCheck = scanOfflinePayloadSafety(
        R1PT_THEME_CSS_PATH,
        new TextEncoder().encode(themeCss),
        'theme',
      );
      if (!cssCheck.ok) {
        issues.push(cssCheck.error);
      }
    }

    if (extractedFiles) {
      for (const [path, bytes] of extractedFiles.entries()) {
        if (path.startsWith('scenes/') || path.startsWith('player/') || path.endsWith('.css')) {
          const role = path.startsWith('scenes/')
            ? 'scene'
            : path.startsWith('player/')
              ? 'player'
              : 'theme';
          const check = scanOfflinePayloadSafety(path, bytes, role);
          if (!check.ok) issues.push(check.error);
        }
      }
    }

    const themeSpec =
      presentation.theme.inlineSpec ??
      themeV3ToSpecV4(presentation.theme.legacyTheme ?? { name: 'R1 Editorial' });
    const fontsResult = loader.loadThemeFonts(themeSpec, { preferDataUrl: true });
    for (const fontEntry of fontsResult.loaded) {
      if (!ALLOWED_SPDX_SET.has(fontEntry.licenseSpdx)) {
        issues.push(
          `Embedded font "${fontEntry.family}" carries non-redistributable SPDX license "${fontEntry.licenseSpdx}".`,
        );
      }
    }

    let fallbackFontCount = 0;
    for (const sk of fontsResult.skipped) {
      if (sk.assetId) {
        issues.push(`Embedded font "${sk.family}" (${sk.assetId}) failed offline load: ${sk.reason}`);
      } else {
        fallbackFontCount += 1;
      }
    }
    if (themeSpec.typography.fontAssets.length === 0) {
      fallbackFontCount = 2;
    }

    return {
      offlineReady: issues.length === 0,
      issues,
      resolvedAssetCount,
      loadedFontCount: fontsResult.loaded.length,
      fallbackFontCount,
    };
  } finally {
    loader.dispose();
  }
}

