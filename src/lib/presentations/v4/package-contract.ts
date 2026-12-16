// ─── R1 Presentation Studio 4.0: .r1pt Package Format Contract ─────────────────
// Defines the ZIP archive structure, canonical manifest.json schema,
// SemVer + Player version compatibility negotiation, embedded runtime/fallback
// metadata, and safe archive path / resource limits.

import { z } from 'zod';
import { stableId } from '../schema';
import { SHA256_HEX_RE, canonicalizeJson, canonicalizeJsonBytes, sha256Hex } from './canonical-json';
import {
  IR_V4_SCHEMA_VERSION,
  RuntimeRequirementsV4Schema,
  SEMVER_RE,
  type RuntimeRequirementsV4,
} from './ir';

// ─── Archive & Path Constants ──────────────────────────────────────────────────

export const R1PT_EXTENSION = '.r1pt' as const;
export const R1PT_MIME_TYPE = 'application/vnd.r1.presentation+zip' as const;
export const R1PT_PACKAGE_FORMAT_ID = 'r1pt' as const;
export const R1PT_PACKAGE_FORMAT_VERSION = '1.0.0' as const;
export const R1PT_MIN_READER_FORMAT_VERSION = '1.0.0' as const;
export const R1PT_CURRENT_PLAYER_VERSION = '4.0.0' as const;
export const R1PT_MAX_SUPPORTED_FORMAT_MAJOR = 1;

export const R1PT_MIMETYPE_PATH = 'mimetype' as const;
export const R1PT_MANIFEST_PATH = 'manifest.json' as const;
export const R1PT_SIGNATURE_PATH = 'META-INF/signature.json' as const;
export const R1PT_PRESENTATION_IR_PATH = 'presentation.json' as const;
export const R1PT_THEME_PATH = 'theme/theme.json' as const;
export const R1PT_THEME_CSS_PATH = 'theme/theme.css' as const;
export const R1PT_THEME_BRIEF_PATH = 'theme/frame.md' as const;
export const R1PT_TIMELINE_PATH = 'timeline/timeline.json' as const;
export const R1PT_CHOREOGRAPHY_PATH = 'timeline/choreography.json' as const;
export const R1PT_INTEGRITY_PATH = 'integrity/integrity.json' as const;
export const R1PT_FONT_LICENSES_PATH = 'META-INF/licenses/fonts.json' as const;
export const R1PT_OFFLINE_PLAYER_PATH = 'player/index.html' as const;
export const R1PT_COVER_THUMBNAIL_PATH = 'thumbnails/cover.webp' as const;
export const R1PT_DETERMINISTIC_ZIP_DATE = new Date('2026-01-01T00:00:00.000Z');

export interface R1ptResourceLimits {
  maxCompressedBytes: number;
  maxUncompressedBytes: number;
  maxSingleEntryBytes: number;
  maxEntryCount: number;
  maxManifestBytes: number;
  maxPresentationJsonBytes: number;
  maxSignatureBytes: number;
  maxCompressionRatio: number;
}

export const R1PT_LIMITS: Record<'desktop' | 'mobile', R1ptResourceLimits> = {
  desktop: {
    maxCompressedBytes: 150 * 1024 * 1024, // 150 MiB
    maxUncompressedBytes: 250 * 1024 * 1024, // 250 MiB
    maxSingleEntryBytes: 64 * 1024 * 1024, // 64 MiB
    maxEntryCount: 1000,
    maxManifestBytes: 5 * 1024 * 1024,
    maxPresentationJsonBytes: 5 * 1024 * 1024,
    maxSignatureBytes: 64 * 1024,
    maxCompressionRatio: 100,
  },
  mobile: {
    maxCompressedBytes: 75 * 1024 * 1024, // 75 MiB
    maxUncompressedBytes: 120 * 1024 * 1024, // 120 MiB
    maxSingleEntryBytes: 32 * 1024 * 1024, // 32 MiB
    maxEntryCount: 800,
    maxManifestBytes: 2 * 1024 * 1024,
    maxPresentationJsonBytes: 2 * 1024 * 1024,
    maxSignatureBytes: 64 * 1024,
    maxCompressionRatio: 100,
  },
};

// ─── Safe Archive Path Allowlist (Anti-Zip-Slip) ───────────────────────────────

const CONTROL_OR_BIDI_RE = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/;
const ENCODED_TRAVERSAL_RE = /%2e|%2f|%5c/i;

const EXACT_ALLOWED_PATHS = new Set<string>([
  R1PT_MIMETYPE_PATH,
  R1PT_MANIFEST_PATH,
  R1PT_SIGNATURE_PATH,
  R1PT_PRESENTATION_IR_PATH,
  R1PT_THEME_PATH,
  R1PT_THEME_CSS_PATH,
  R1PT_THEME_BRIEF_PATH,
  R1PT_TIMELINE_PATH,
  R1PT_CHOREOGRAPHY_PATH,
  R1PT_INTEGRITY_PATH,
  R1PT_FONT_LICENSES_PATH,
  R1PT_COVER_THUMBNAIL_PATH,
  'thumbnails/cover.png',
]);

const PREFIX_ALLOWED_RES: RegExp[] = [
  /^scenes\/[A-Za-z0-9][A-Za-z0-9._-]{0,160}\.(html|css|js)$/,
  /^player\/[A-Za-z0-9][A-Za-z0-9._-]{0,160}\.(html|js|css)$/,
  /^assets\/(images|graphics|fonts|audio|video|models)\/[a-z0-9][a-z0-9._-]{0,160}\.[a-z0-9]{2,8}$/,
  /^thumbnails\/slides\/[A-Za-z0-9][A-Za-z0-9._-]{0,160}\.(webp|png|jpg)$/,
  /^META-INF\/licenses\/[A-Za-z0-9][A-Za-z0-9._-]{0,160}\.(txt|md|json)$/,
];

const SAFE_DIR_PREFIX_RE =
  /^(META-INF|META-INF\/licenses|theme|scenes|timeline|integrity|player|assets|assets\/images|assets\/graphics|assets\/fonts|assets\/audio|assets\/video|assets\/models|thumbnails|thumbnails\/slides)\/?$/;

export function checkPathSafetyCore(entryPath: string): { ok: true } | { ok: false; error: string } {
  if (typeof entryPath !== 'string' || entryPath.length === 0 || entryPath.length > 240) {
    return { ok: false, error: 'Archive path must be 1..240 characters.' };
  }
  if (CONTROL_OR_BIDI_RE.test(entryPath)) {
    return { ok: false, error: 'Archive path contains forbidden control or BiDi override characters.' };
  }
  if (ENCODED_TRAVERSAL_RE.test(entryPath)) {
    return { ok: false, error: 'Archive path contains encoded traversal sequences.' };
  }
  if (entryPath.includes('\\') || /^[A-Za-z]:/.test(entryPath) || entryPath.startsWith('/')) {
    return { ok: false, error: `Unsafe absolute or backslash path rejected: "${entryPath}".` };
  }
  if (entryPath.includes('//')) {
    return { ok: false, error: `Repeated slash rejected in path: "${entryPath}".` };
  }
  const clean = entryPath.endsWith('/') ? entryPath.slice(0, -1) : entryPath;
  const segments = clean.split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    return { ok: false, error: `Path traversal segment rejected in "${entryPath}".` };
  }
  return { ok: true };
}

/** Validate a non-directory entry path inside an untrusted `.r1pt` ZIP archive. */
export function validatePackageEntryPath(
  entryPath: string,
): { ok: true } | { ok: false; error: string } {
  const core = checkPathSafetyCore(entryPath);
  if (!core.ok) return core;
  if (entryPath.endsWith('/')) {
    return { ok: false, error: `File entry cannot end with trailing slash: "${entryPath}".` };
  }
  if (EXACT_ALLOWED_PATHS.has(entryPath)) return { ok: true };
  if (PREFIX_ALLOWED_RES.some((re) => re.test(entryPath))) return { ok: true };
  return {
    ok: false,
    error: `Archive entry path "${entryPath}" is outside the .r1pt allowlist.`,
  };
}

/** Validate a directory entry path (if present in ZIP) without permitting traversal. */
export function validatePackageDirectoryPath(
  dirPath: string,
): { ok: true } | { ok: false; error: string } {
  const core = checkPathSafetyCore(dirPath);
  if (!core.ok) return core;
  if (!SAFE_DIR_PREFIX_RE.test(dirPath)) {
    return { ok: false, error: `Directory entry "${dirPath}" is outside the .r1pt allowlist.` };
  }
  return { ok: true };
}

// ─── Manifest Schema ───────────────────────────────────────────────────────────

export const R1PT_FILE_ROLES = [
  'mimetype',
  'ir',
  'theme',
  'scene',
  'timeline',
  'integrity',
  'player',
  'asset',
  'thumbnail',
  'license',
] as const;

export const R1ptManifestFileEntrySchema = z
  .object({
    path: z
      .string()
      .max(240)
      .refine((p) => validatePackageEntryPath(p).ok, 'invalid package entry path')
      .refine(
        (p) => p !== R1PT_MANIFEST_PATH && p !== R1PT_SIGNATURE_PATH,
        'manifest.json and META-INF/signature.json cannot appear in manifest.files',
      ),
    sha256: z.string().regex(SHA256_HEX_RE, 'file sha256 must be 64 lowercase hex chars'),
    byteLength: z.number().int().min(0),
    mimeType: z.string().trim().min(1).max(120),
    role: z.enum(R1PT_FILE_ROLES),
  })
  .strict();
export type R1ptManifestFileEntry = z.infer<typeof R1ptManifestFileEntrySchema>;

export const R1ptManifestSchema = z
  .object({
    format: z.literal(R1PT_PACKAGE_FORMAT_ID),
    formatVersion: z.string().regex(SEMVER_RE, 'formatVersion must be SemVer'),
    minReaderFormatVersion: z.string().regex(SEMVER_RE, 'minReaderFormatVersion must be SemVer'),
    minCompatiblePlayerVersion: z
      .string()
      .regex(SEMVER_RE, 'minCompatiblePlayerVersion must be SemVer'),
    presentationSchemaVersion: z.literal(IR_V4_SCHEMA_VERSION),
    createdAt: z.string().trim().min(1).max(64),
    updatedAt: z.string().trim().min(1).max(64),
    presentation: z
      .object({
        id: stableId,
        title: z.string().trim().min(1).max(300),
        slideCount: z.number().int().min(0).max(200),
        stage: z
          .object({
            width: z.number().int().min(320).max(7680),
            height: z.number().int().min(180).max(4320),
            aspectRatio: z.enum(['16:9', '4:3', '16:10', 'custom']),
          })
          .strict(),
      })
      .strict(),
    runtime: RuntimeRequirementsV4Schema,
    entrypoints: z
      .object({
        ir: z.literal(R1PT_PRESENTATION_IR_PATH),
        theme: z.literal(R1PT_THEME_PATH).optional(),
        themeCss: z.literal(R1PT_THEME_CSS_PATH).optional(),
        themeBrief: z.literal(R1PT_THEME_BRIEF_PATH).optional(),
        timeline: z.literal(R1PT_TIMELINE_PATH).optional(),
        choreography: z.literal(R1PT_CHOREOGRAPHY_PATH).optional(),
        integrity: z.literal(R1PT_INTEGRITY_PATH).optional(),
        fontLicenses: z.literal(R1PT_FONT_LICENSES_PATH).optional(),
        offlinePlayer: z.literal(R1PT_OFFLINE_PLAYER_PATH).optional(),
        coverThumbnail: z.enum([R1PT_COVER_THUMBNAIL_PATH, 'thumbnails/cover.png']).optional(),
      })
      .strict(),
    files: z.array(R1ptManifestFileEntrySchema).min(1).max(1000),
  })
  .strict();
export type R1ptManifest = z.infer<typeof R1ptManifestSchema>;

// ─── Canonical Manifest Builder ────────────────────────────────────────────────

export interface PackageFilePayload {
  path: string;
  bytes: Uint8Array;
  mimeType: string;
  role: (typeof R1PT_FILE_ROLES)[number];
}

export interface BuildCanonicalManifestInput {
  formatVersion?: string;
  minReaderFormatVersion?: string;
  minCompatiblePlayerVersion?: string;
  createdAt: string;
  updatedAt: string;
  presentation: {
    id: string;
    title: string;
    slideCount: number;
    stage: {
      width: number;
      height: number;
      aspectRatio: '16:9' | '4:3' | '16:10' | 'custom';
    };
  };
  runtime?: RuntimeRequirementsV4;
  entrypoints?: R1ptManifest['entrypoints'];
  files: PackageFilePayload[];
}

export interface CanonicalManifestArtifact {
  manifest: R1ptManifest;
  canonicalJson: string;
  canonicalBytes: Uint8Array;
  manifestSha256: string;
}

function comparePaths(a: { path: string }, b: { path: string }): number {
  if (a.path < b.path) return -1;
  if (a.path > b.path) return 1;
  return 0;
}

/**
 * Compute per-file SHA-256 digests, sort `files` canonically by path, enforce
 * case-insensitive uniqueness, validate `R1ptManifestSchema`, and return the
 * canonical UTF-8 JSON bytes ready for Ed25519 signing.
 */
export function buildCanonicalR1ptManifest(
  input: BuildCanonicalManifestInput,
): CanonicalManifestArtifact {
  const seenLower = new Set<string>();
  const entries: R1ptManifestFileEntry[] = [];

  for (const file of input.files) {
    const pathCheck = validatePackageEntryPath(file.path);
    if (!pathCheck.ok) {
      throw new Error(pathCheck.error);
    }
    if (file.path === R1PT_MANIFEST_PATH || file.path === R1PT_SIGNATURE_PATH) {
      throw new Error(`Protected package file "${file.path}" must not be listed in manifest.files.`);
    }
    const lower = file.path.toLowerCase();
    if (seenLower.has(lower)) {
      throw new Error(`Case-insensitive duplicate path in manifest.files: "${file.path}".`);
    }
    seenLower.add(lower);

    entries.push({
      path: file.path,
      sha256: sha256Hex(file.bytes),
      byteLength: file.bytes.byteLength,
      mimeType: file.mimeType,
      role: file.role,
    });
  }

  entries.sort(comparePaths);

  const hasIr = entries.some((e) => e.path === R1PT_PRESENTATION_IR_PATH);
  if (!hasIr) {
    throw new Error(`Canonical .r1pt manifest requires "${R1PT_PRESENTATION_IR_PATH}" in files.`);
  }

  const manifest = R1ptManifestSchema.parse({
    format: R1PT_PACKAGE_FORMAT_ID,
    formatVersion: input.formatVersion ?? R1PT_PACKAGE_FORMAT_VERSION,
    minReaderFormatVersion: input.minReaderFormatVersion ?? R1PT_MIN_READER_FORMAT_VERSION,
    minCompatiblePlayerVersion:
      input.minCompatiblePlayerVersion ?? R1PT_CURRENT_PLAYER_VERSION,
    presentationSchemaVersion: IR_V4_SCHEMA_VERSION,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
    presentation: input.presentation,
    runtime: input.runtime ?? {
      primary: 'waapi-css',
      orchestrator: 'hyperframes',
      embeddedFallback: 'css-static',
      requiredCapabilities: ['r1-ir-v4', 'waapi-css'],
      optionalCapabilities: ['hyperframes-timing'],
    },
    entrypoints: input.entrypoints ?? { ir: R1PT_PRESENTATION_IR_PATH },
    files: entries,
  });

  const canonicalJson = canonicalizeJson(manifest);
  const canonicalBytes = canonicalizeJsonBytes(manifest);
  const manifestSha256 = sha256Hex(canonicalBytes);

  return { manifest, canonicalJson, canonicalBytes, manifestSha256 };
}

// ─── SemVer & Compatibility Evaluation ─────────────────────────────────────────

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
}

export function parseSemver(version: string): ParsedSemver | null {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/.exec(version.trim());
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
  };
}

/** Return -1 if a < b, 0 if a == b, 1 if a > b. */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    throw new Error(`Invalid SemVer comparison: "${a}" vs "${b}"`);
  }
  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;
  return 0;
}

export interface PlayerCompatibilityOptions {
  readerFormatVersion?: string;
  maxSupportedFormatMajor?: number;
  playerVersion?: string;
  supportedCapabilities?: readonly string[];
  hasEmbeddedFallback?: boolean;
}

export type CompatibilityVerdict =
  | {
      compatible: true;
      mode: 'primary' | 'embedded-fallback';
      warnings: string[];
    }
  | {
      compatible: false;
      code:
        | 'unsupported_format_major'
        | 'reader_too_old'
        | 'player_too_old'
        | 'missing_required_capability';
      message: string;
    };

export const DEFAULT_PLAYER_CAPABILITIES = [
  'r1-ir-v4',
  'waapi-css',
  'css-static',
  'waapi-lite',
  'hyperframes-timing',
  'r1-html-scene',
] as const;

export function checkR1ptCompatibility(
  manifest: R1ptManifest,
  options: PlayerCompatibilityOptions = {},
): CompatibilityVerdict {
  const readerVer = options.readerFormatVersion ?? R1PT_PACKAGE_FORMAT_VERSION;
  const maxMajor = options.maxSupportedFormatMajor ?? R1PT_MAX_SUPPORTED_FORMAT_MAJOR;
  const playerVer = options.playerVersion ?? R1PT_CURRENT_PLAYER_VERSION;
  const supportedCaps = new Set(options.supportedCapabilities ?? DEFAULT_PLAYER_CAPABILITIES);
  const warnings: string[] = [];

  const parsedFmt = parseSemver(manifest.formatVersion);
  if (!parsedFmt || parsedFmt.major > maxMajor) {
    return {
      compatible: false,
      code: 'unsupported_format_major',
      message: `Package format v${manifest.formatVersion} requires a newer major reader (supported major: v${maxMajor}.x).`,
    };
  }

  if (compareSemver(readerVer, manifest.minReaderFormatVersion) < 0) {
    return {
      compatible: false,
      code: 'reader_too_old',
      message: `Package requires format reader >= ${manifest.minReaderFormatVersion} (current: ${readerVer}).`,
    };
  }

  if (compareSemver(playerVer, manifest.minCompatiblePlayerVersion) < 0) {
    return {
      compatible: false,
      code: 'player_too_old',
      message: `Package requires R1 Player >= ${manifest.minCompatiblePlayerVersion} (current: ${playerVer}).`,
    };
  }

  const missingReq = manifest.runtime.requiredCapabilities.filter((c) => !supportedCaps.has(c));
  if (missingReq.length > 0) {
    const canFallback =
      (options.hasEmbeddedFallback ?? Boolean(manifest.entrypoints.offlinePlayer)) &&
      supportedCaps.has(manifest.runtime.embeddedFallback);
    if (canFallback) {
      warnings.push(
        `Primary runtime capabilities missing (${missingReq.join(', ')}); engaging embedded fallback "${manifest.runtime.embeddedFallback}".`,
      );
      return { compatible: true, mode: 'embedded-fallback', warnings };
    }
    return {
      compatible: false,
      code: 'missing_required_capability',
      message: `Missing required runtime capabilities: ${missingReq.join(', ')}.`,
    };
  }

  for (const optCap of manifest.runtime.optionalCapabilities) {
    if (!supportedCaps.has(optCap)) {
      warnings.push(`Optional capability "${optCap}" unavailable; degrading gracefully.`);
    }
  }

  return { compatible: true, mode: 'primary', warnings };
}

/** Produce a deterministic, filesystem-safe `.r1pt` export filename. */
export function r1ptFilename(title: string): string {
  const safe =
    (title || 'presentation')
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'presentation';
  return `${safe}${R1PT_EXTENSION}`;
}
