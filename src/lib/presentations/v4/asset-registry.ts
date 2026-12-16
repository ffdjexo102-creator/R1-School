// ─── R1 Presentation Studio 4.0: Asset Registry ──────────────────────────────
// Establishes content-addressed SHA-256 asset identity, binary magic-byte +
// MIME verification across images, graphics, fonts, audio, and video, font
// license metadata (ADR-007), local offline asset manifests, and pre-packaging
// audits that reject missing/tampered assets and unresolved Supabase/remote URLs.

import { z } from 'zod';
import { inspectRasterImage, normalizeImageMime } from '@/lib/files/image-magic';
import { stableId } from '../schema';
import { SHA256_HEX_RE, sha256Hex } from './canonical-json';
import type { PresentationIRv4 } from './ir';

// ─── Constants & Caps ──────────────────────────────────────────────────────────

export const ASSET_CATEGORIES = ['image', 'graphic', 'font', 'audio', 'video', 'model'] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];
export const AssetCategorySchema = z.enum(ASSET_CATEGORIES);

export const ASSET_MANIFEST_VERSION = '1.0.0' as const;

export const ASSET_CATEGORY_MAX_BYTES: Record<AssetCategory, number> = {
  image: 25 * 1024 * 1024, // 25 MiB
  graphic: 5 * 1024 * 1024, // 5 MiB (SVG)
  font: 10 * 1024 * 1024, // 10 MiB (woff2/woff/ttf/otf)
  audio: 30 * 1024 * 1024, // 30 MiB
  video: 50 * 1024 * 1024, // 50 MiB
  model: 50 * 1024 * 1024, // 50 MiB (.glb)
};

const CATEGORY_PACKAGE_DIR: Record<AssetCategory, string> = {
  image: 'assets/images',
  graphic: 'assets/graphics',
  font: 'assets/fonts',
  audio: 'assets/audio',
  video: 'assets/video',
  model: 'assets/models',
};

const PACKAGE_PATH_RE =
  /^assets\/(images|graphics|fonts|audio|video|models)\/[a-z0-9][a-z0-9._-]{0,120}\.[a-z0-9]{2,8}$/;

export const SUPPORTED_ASSET_MIME_MAP: Record<string, { category: AssetCategory; ext: string }> = {
  'image/png': { category: 'image', ext: 'png' },
  'image/jpeg': { category: 'image', ext: 'jpg' },
  'image/webp': { category: 'image', ext: 'webp' },
  'image/gif': { category: 'image', ext: 'gif' },
  'image/svg+xml': { category: 'graphic', ext: 'svg' },
  'font/woff2': { category: 'font', ext: 'woff2' },
  'font/woff': { category: 'font', ext: 'woff' },
  'font/ttf': { category: 'font', ext: 'ttf' },
  'font/otf': { category: 'font', ext: 'otf' },
  'audio/mpeg': { category: 'audio', ext: 'mp3' },
  'audio/wav': { category: 'audio', ext: 'wav' },
  'audio/ogg': { category: 'audio', ext: 'ogg' },
  'audio/mp4': { category: 'audio', ext: 'm4a' },
  'video/mp4': { category: 'video', ext: 'mp4' },
  'video/webm': { category: 'video', ext: 'webm' },
  'model/gltf-binary': { category: 'model', ext: 'glb' },
};

const MIME_ALIASES: Record<string, string> = {
  'application/font-woff2': 'font/woff2',
  'application/font-woff': 'font/woff',
  'application/x-font-woff': 'font/woff',
  'application/x-font-ttf': 'font/ttf',
  'application/x-font-truetype': 'font/ttf',
  'application/font-sfnt': 'font/ttf',
  'application/x-font-opentype': 'font/otf',
  'font/sfnt': 'font/ttf',
  'audio/mp3': 'audio/mpeg',
  'audio/x-mpeg': 'audio/mpeg',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
  'audio/x-m4a': 'audio/mp4',
  'application/ogg': 'audio/ogg',
  'image/svg': 'image/svg+xml',
};

// ─── Schemas ───────────────────────────────────────────────────────────────────

export const FontLicenseMetadataSchema = z
  .object({
    spdx: z.string().trim().min(1).max(80),
    embeddable: z.boolean(),
    redistributionAllowed: z.boolean(),
    family: z.string().trim().min(1).max(120).optional(),
    copyrightNotice: z.string().trim().max(500).optional(),
    licenseFileRef: z.string().trim().max(240).optional(),
  })
  .strict();
export type FontLicenseMetadata = z.infer<typeof FontLicenseMetadataSchema>;

export const AssetRefSchema = z
  .object({
    assetId: stableId,
    category: AssetCategorySchema,
    fallbackUrl: z.string().trim().max(2000).optional(),
  })
  .strict();
export type AssetRef = z.infer<typeof AssetRefSchema>;

export const AssetRecordSchema = z
  .object({
    assetId: stableId,
    category: AssetCategorySchema,
    mimeType: z.string().trim().min(3).max(80),
    extension: z.string().trim().min(2).max(12),
    byteLength: z.number().int().positive(),
    sha256: z.string().regex(SHA256_HEX_RE, 'sha256 must be 64 lowercase hex chars'),
    packagePath: z.string().regex(PACKAGE_PATH_RE, 'invalid package asset path'),
    originalFilename: z.string().trim().max(240).optional(),
    dimensions: z
      .object({
        width: z.number().int().positive().max(65_535),
        height: z.number().int().positive().max(65_535),
      })
      .strict()
      .optional(),
    license: FontLicenseMetadataSchema.optional(),
    sourceOrigin: z.enum(['local', 'embedded', 'migrated']).default('local'),
  })
  .strict();
export type AssetRecord = z.infer<typeof AssetRecordSchema>;

export const LocalAssetManifestSchema = z
  .object({
    manifestVersion: z.literal(ASSET_MANIFEST_VERSION).default(ASSET_MANIFEST_VERSION),
    assets: z.record(stableId, AssetRecordSchema).default({}),
  })
  .strict();
export type LocalAssetManifest = z.infer<typeof LocalAssetManifestSchema>;

// ─── Deterministic Asset Identity ──────────────────────────────────────────────

export function deriveAssetId(sha256: string): string {
  const normalized = sha256.trim().toLowerCase();
  if (!SHA256_HEX_RE.test(normalized)) {
    throw new Error('Cannot derive assetId from invalid SHA-256 digest');
  }
  return `asset_${normalized.slice(0, 16)}`;
}

export function deriveAssetPackagePath(
  category: AssetCategory,
  sha256: string,
  extension: string,
): string {
  const normalized = sha256.trim().toLowerCase();
  const cleanExt = extension.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!SHA256_HEX_RE.test(normalized) || !cleanExt) {
    throw new Error('Cannot derive packagePath from invalid digest or extension');
  }
  return `${CATEGORY_PACKAGE_DIR[category]}/${normalized.slice(0, 16)}.${cleanExt}`;
}

// ─── Binary Magic & Safety Inspection ──────────────────────────────────────────

function asciiSlice(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < end && i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function u32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function u32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function hasMagicBytes(bytes: Uint8Array, sig: number[]): boolean {
  if (bytes.length < sig.length) return false;
  for (let i = 0; i < sig.length; i += 1) {
    if (bytes[i] !== sig[i]) return false;
  }
  return true;
}

function fileExt(filename?: string): string {
  if (!filename) return '';
  const base = filename.split(/[\\/]/).pop() ?? filename;
  const idx = base.lastIndexOf('.');
  if (idx < 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).trim().toLowerCase();
}

export function normalizeAssetMime(declaredMime?: string, filename?: string): string {
  const base = (declaredMime ?? '').split(';')[0].trim().toLowerCase();
  if (base && MIME_ALIASES[base]) return MIME_ALIASES[base];
  const imgNorm = normalizeImageMime(base, filename);
  if (imgNorm) return imgNorm;
  if (base && base !== 'application/octet-stream' && base !== 'binary/octet-stream') {
    return base;
  }
  const ext = fileExt(filename);
  const byExt = Object.entries(SUPPORTED_ASSET_MIME_MAP).find(([, meta]) => meta.ext === ext);
  if (byExt) return byExt[0];
  if (ext === 'jpeg') return 'image/jpeg';
  if (ext === 'mp3') return 'audio/mpeg';
  return '';
}

export type AssetInspectionResult =
  | {
      ok: true;
      category: AssetCategory;
      mimeType: string;
      extension: string;
      dimensions?: { width: number; height: number };
    }
  | {
      ok: false;
      code: 'empty' | 'unsupported_type' | 'corrupted' | 'mime_mismatch' | 'unsafe_graphic';
      error: string;
    };

const SVG_DANGEROUS_RE =
  /<\s*(script|foreignObject|iframe|object|embed|applet|meta|link|base|form)\b|on[a-z0-9_-]+\s*=|(?:javascript|vbscript):|data:text\/html|data:image\/svg\+xml|\b(?:href|xlink:href|src)\s*=\s*["']\s*(?:https?:|\/\/)|url\s*\(\s*["']?\s*(?:https?:|\/\/)|expression\s*\(|@import\b/i;

function inspectSafeSvg(bytes: Uint8Array): AssetInspectionResult {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/^\uFEFF/, '').trim();
  const withoutComments = text
    .replace(/^<\?xml[\s\S]*?\?>\s*/i, '')
    .replace(/^<!--[\s\S]*?-->\s*/g, '')
    .trim();
  if (!/^<svg\b[\s\S]*<\/svg>\s*$/i.test(withoutComments)) {
    return { ok: false, code: 'corrupted', error: 'Graphic is not a well-formed standalone SVG document.' };
  }
  if (SVG_DANGEROUS_RE.test(text)) {
    return {
      ok: false,
      code: 'unsafe_graphic',
      error: 'SVG contains forbidden executable, foreignObject, or external network references.',
    };
  }
  const vbMatch = /\bviewBox\s*=\s*["']\s*[0-9.-]+[\s,]+[0-9.-]+[\s,]+([0-9.]+)[\s,]+([0-9.]+)\s*["']/i.exec(
    withoutComments,
  );
  let dimensions: { width: number; height: number } | undefined;
  if (vbMatch) {
    const w = Math.round(Number(vbMatch[1]));
    const h = Math.round(Number(vbMatch[2]));
    if (w > 0 && h > 0 && w <= 65_535 && h <= 65_535) {
      dimensions = { width: w, height: h };
    }
  }
  return { ok: true, category: 'graphic', mimeType: 'image/svg+xml', extension: 'svg', dimensions };
}

function inspectFontBinary(bytes: Uint8Array): AssetInspectionResult | null {
  if (hasMagicBytes(bytes, [0x77, 0x4f, 0x46, 0x32])) {
    if (bytes.length < 48) {
      return { ok: false, code: 'corrupted', error: 'Truncated WOFF2 font binary.' };
    }
    return { ok: true, category: 'font', mimeType: 'font/woff2', extension: 'woff2' };
  }
  if (hasMagicBytes(bytes, [0x77, 0x4f, 0x46, 0x46])) {
    if (bytes.length < 44) {
      return { ok: false, code: 'corrupted', error: 'Truncated WOFF font binary.' };
    }
    return { ok: true, category: 'font', mimeType: 'font/woff', extension: 'woff' };
  }
  if (hasMagicBytes(bytes, [0x4f, 0x54, 0x54, 0x4f])) {
    if (bytes.length < 12) {
      return { ok: false, code: 'corrupted', error: 'Truncated OpenType font binary.' };
    }
    return { ok: true, category: 'font', mimeType: 'font/otf', extension: 'otf' };
  }
  if (
    hasMagicBytes(bytes, [0x00, 0x01, 0x00, 0x00]) ||
    hasMagicBytes(bytes, [0x74, 0x72, 0x75, 0x65])
  ) {
    if (bytes.length < 12) {
      return { ok: false, code: 'corrupted', error: 'Truncated TrueType font binary.' };
    }
    return { ok: true, category: 'font', mimeType: 'font/ttf', extension: 'ttf' };
  }
  return null;
}

function inspectAudioOrVideoBinary(
  bytes: Uint8Array,
  declaredNormMime: string,
  filename?: string,
): AssetInspectionResult | null {
  // WAV: RIFF....WAVE
  if (bytes.length >= 12 && asciiSlice(bytes, 0, 4) === 'RIFF' && asciiSlice(bytes, 8, 12) === 'WAVE') {
    if (bytes.length < 44) {
      return { ok: false, code: 'corrupted', error: 'Truncated WAV audio header.' };
    }
    return { ok: true, category: 'audio', mimeType: 'audio/wav', extension: 'wav' };
  }

  // Ogg: OggS
  if (bytes.length >= 4 && asciiSlice(bytes, 0, 4) === 'OggS') {
    if (bytes.length < 28) {
      return { ok: false, code: 'corrupted', error: 'Truncated Ogg audio stream.' };
    }
    return { ok: true, category: 'audio', mimeType: 'audio/ogg', extension: 'ogg' };
  }

  // MP3: ID3 tag OR MPEG frame sync
  const isId3 = bytes.length >= 10 && asciiSlice(bytes, 0, 3) === 'ID3';
  const isMpegFrame =
    bytes.length >= 4 &&
    bytes[0] === 0xff &&
    (bytes[1] & 0xe0) === 0xe0 &&
    (bytes[1] & 0x18) !== 0x08 &&
    (bytes[1] & 0x06) !== 0x00;
  if (isId3 || isMpegFrame) {
    return { ok: true, category: 'audio', mimeType: 'audio/mpeg', extension: 'mp3' };
  }

  // WebM: EBML header + webm doctype
  if (hasMagicBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
    const head = asciiSlice(bytes, 0, Math.min(64, bytes.length)).toLowerCase();
    if (head.includes('webm') || declaredNormMime === 'video/webm' || fileExt(filename) === 'webm') {
      return { ok: true, category: 'video', mimeType: 'video/webm', extension: 'webm' };
    }
  }

  // ISO BMFF (mp4 / m4a): boxSize + 'ftyp' + majorBrand
  if (bytes.length >= 12 && asciiSlice(bytes, 4, 8) === 'ftyp') {
    const boxSize = u32BE(bytes, 0);
    if (boxSize < 12 || boxSize > bytes.length) {
      return { ok: false, code: 'corrupted', error: 'Corrupted ISO BMFF ftyp box.' };
    }
    const brand = asciiSlice(bytes, 8, 12);
    const wantsAudio =
      declaredNormMime === 'audio/mp4' || fileExt(filename) === 'm4a' || brand === 'M4A ';
    if (wantsAudio && declaredNormMime !== 'video/mp4') {
      return { ok: true, category: 'audio', mimeType: 'audio/mp4', extension: 'm4a' };
    }
    return { ok: true, category: 'video', mimeType: 'video/mp4', extension: 'mp4' };
  }

  return null;
}

function inspectGlbBinary(bytes: Uint8Array): AssetInspectionResult | null {
  // glTF binary (.glb): magic 'glTF', uint32LE version===2, uint32LE length, initial JSON chunk
  if (!hasMagicBytes(bytes, [0x67, 0x6c, 0x54, 0x46])) {
    return null;
  }
  if (bytes.length < 20) {
    return { ok: false, code: 'corrupted', error: 'Truncated glTF binary (.glb) header.' };
  }
  const version = u32LE(bytes, 4);
  const totalLength = u32LE(bytes, 8);
  if (version !== 2) {
    return {
      ok: false,
      code: 'corrupted',
      error: `Unsupported glTF binary version (${version}; expected 2).`,
    };
  }
  if (totalLength !== bytes.byteLength) {
    return {
      ok: false,
      code: 'corrupted',
      error: `Corrupted glTF binary (.glb): declared length (${totalLength}) differs from byte length (${bytes.byteLength}).`,
    };
  }
  const chunkLength = u32LE(bytes, 12);
  const chunkType = u32LE(bytes, 16);
  if (chunkType !== 0x4e4f534a || chunkLength === 0 || 20 + chunkLength > bytes.byteLength) {
    return {
      ok: false,
      code: 'corrupted',
      error: 'Corrupted glTF binary (.glb): invalid or out-of-bounds initial JSON chunk.',
    };
  }
  return { ok: true, category: 'model', mimeType: 'model/gltf-binary', extension: 'glb' };
}

/**
 * Validate binary magic bytes and structure for images, graphics, fonts, audio,
 * and video without trusting client MIME labels or filename extensions alone.
 */
export function inspectAssetBinary(
  bytes: Uint8Array,
  declaredMime?: string,
  filename?: string,
): AssetInspectionResult {
  if (!bytes || bytes.byteLength === 0) {
    return { ok: false, code: 'empty', error: 'Asset payload is empty.' };
  }

  const declaredNorm = normalizeAssetMime(declaredMime, filename);

  // Explicit SVG detection when text resembles SVG or declared SVG
  const headText = asciiSlice(bytes, 0, Math.min(256, bytes.length)).trimStart();
  if (
    declaredNorm === 'image/svg+xml' ||
    fileExt(filename) === 'svg' ||
    /^<\?xml\b/i.test(headText) ||
    /^<svg\b/i.test(headText) ||
    /^<!--[\s\S]*<svg\b/i.test(headText)
  ) {
    const svgRes = inspectSafeSvg(bytes);
    if (
      svgRes.ok &&
      declaredMime &&
      declaredNorm &&
      declaredNorm !== 'image/svg+xml'
    ) {
      return {
        ok: false,
        code: 'mime_mismatch',
        error: `Declared MIME "${declaredMime}" conflicts with detected image/svg+xml.`,
      };
    }
    return svgRes;
  }

  // Fonts (check before generic raster so WOFF2/OTTO/TTF match unambiguously)
  const fontRes = inspectFontBinary(bytes);
  if (fontRes) {
    if (!fontRes.ok) return fontRes;
    if (declaredMime && declaredNorm && declaredNorm !== fontRes.mimeType) {
      return {
        ok: false,
        code: 'mime_mismatch',
        error: `Declared MIME "${declaredMime}" conflicts with detected ${fontRes.mimeType}.`,
      };
    }
    return fontRes;
  }

  // glTF binary 3D models (.glb)
  const glbRes = inspectGlbBinary(bytes);
  if (glbRes) {
    if (!glbRes.ok) return glbRes;
    const rawExplicitMime = (declaredMime ?? '').split(';')[0].trim().toLowerCase();
    const isGenericDeclared =
      !rawExplicitMime ||
      rawExplicitMime === 'application/octet-stream' ||
      rawExplicitMime === 'binary/octet-stream';
    if (!isGenericDeclared && declaredNorm && declaredNorm !== glbRes.mimeType) {
      return {
        ok: false,
        code: 'mime_mismatch',
        error: `Declared MIME "${declaredMime}" conflicts with detected ${glbRes.mimeType}.`,
      };
    }
    return glbRes;
  }

  // Raster images (reusing verified R1 magic sniffer)
  const raster = inspectRasterImage(bytes, { filename, mimeType: declaredNorm || declaredMime, allowGif: true });
  if (raster.ok) {
    const rawExplicitMime = (declaredMime ?? '').split(';')[0].trim().toLowerCase();
    const isGenericDeclared =
      !rawExplicitMime ||
      rawExplicitMime === 'application/octet-stream' ||
      rawExplicitMime === 'binary/octet-stream';
    if (!isGenericDeclared && declaredNorm && declaredNorm !== raster.mimeType) {
      return {
        ok: false,
        code: 'mime_mismatch',
        error: `Declared MIME "${declaredMime}" conflicts with detected ${raster.mimeType}.`,
      };
    }
    return {
      ok: true,
      category: 'image',
      mimeType: raster.mimeType,
      extension: raster.extension,
      dimensions: { width: raster.width, height: raster.height },
    };
  }
  if (raster.reason === 'corrupted') {
    return { ok: false, code: 'corrupted', error: raster.error };
  }

  // Audio / Video containers
  const mediaRes = inspectAudioOrVideoBinary(bytes, declaredNorm, filename);
  if (mediaRes) {
    if (!mediaRes.ok) return mediaRes;
    const rawExplicitMime = (declaredMime ?? '').split(';')[0].trim().toLowerCase();
    const isGenericDeclared =
      !rawExplicitMime ||
      rawExplicitMime === 'application/octet-stream' ||
      rawExplicitMime === 'binary/octet-stream';
    if (!isGenericDeclared && declaredNorm && declaredNorm !== mediaRes.mimeType) {
      return {
        ok: false,
        code: 'mime_mismatch',
        error: `Declared MIME "${declaredMime}" conflicts with detected ${mediaRes.mimeType}.`,
      };
    }
    return mediaRes;
  }

  return {
    ok: false,
    code: 'unsupported_type',
    error: `Unsupported or unrecognized asset binary${declaredMime ? ` (${declaredMime})` : ''}.`,
  };
}

// ─── Local Offline Asset Registry ──────────────────────────────────────────────

export interface RegisterAssetInput {
  bytes: Uint8Array;
  declaredMime?: string;
  filename?: string;
  license?: FontLicenseMetadata;
  sourceOrigin?: 'local' | 'embedded' | 'migrated';
}

export type LocalAssetResolution =
  | { ok: true; record: AssetRecord; bytes: Uint8Array; packagePath: string }
  | { ok: false; code: 'missing_asset' | 'category_mismatch' | 'integrity_mismatch'; message: string };

export class AssetRegistry {
  private readonly records = new Map<string, AssetRecord>();
  private readonly binaries = new Map<string, Uint8Array>();

  register(input: RegisterAssetInput): AssetRecord {
    const inspected = inspectAssetBinary(input.bytes, input.declaredMime, input.filename);
    if (!inspected.ok) {
      throw new Error(`Asset registration rejected (${inspected.code}): ${inspected.error}`);
    }

    const maxBytes = ASSET_CATEGORY_MAX_BYTES[inspected.category];
    if (input.bytes.byteLength > maxBytes) {
      throw new Error(
        `Asset exceeds ${inspected.category} limit (${input.bytes.byteLength} > ${maxBytes} bytes).`,
      );
    }

    let validatedLicense: FontLicenseMetadata | undefined;
    if (input.license !== undefined) {
      validatedLicense = FontLicenseMetadataSchema.parse(input.license);
      if (inspected.category === 'font' && (!validatedLicense.embeddable || !validatedLicense.redistributionAllowed)) {
        throw new Error(
          `Font license (${validatedLicense.spdx}) forbids embedding or redistribution in .r1pt packages.`,
        );
      }
    }

    const sha256 = sha256Hex(input.bytes);
    const assetId = deriveAssetId(sha256);
    const packagePath = deriveAssetPackagePath(inspected.category, sha256, inspected.extension);
    const copy = new Uint8Array(input.bytes);

    const existing = this.records.get(assetId);
    if (existing) {
      if (existing.sha256 !== sha256 || existing.byteLength !== copy.byteLength) {
        throw new Error(`Asset id collision detected for ${assetId}`);
      }
      return existing;
    }

    const record = AssetRecordSchema.parse({
      assetId,
      category: inspected.category,
      mimeType: inspected.mimeType,
      extension: inspected.extension,
      byteLength: copy.byteLength,
      sha256,
      packagePath,
      originalFilename: input.filename,
      dimensions: inspected.dimensions,
      license: validatedLicense,
      sourceOrigin: input.sourceOrigin ?? 'local',
    });

    this.records.set(assetId, record);
    this.binaries.set(assetId, copy);
    return record;
  }

  /** Attach raw metadata without bytes (used when loading metadata-only manifests prior to audit). */
  registerMetadataOnly(record: AssetRecord): void {
    const parsed = AssetRecordSchema.parse(record);
    this.records.set(parsed.assetId, parsed);
  }

  has(assetId: string): boolean {
    return this.records.has(assetId);
  }

  getRecord(assetId: string): AssetRecord | undefined {
    return this.records.get(assetId);
  }

  getBytes(assetId: string): Uint8Array | undefined {
    const buf = this.binaries.get(assetId);
    return buf ? new Uint8Array(buf) : undefined;
  }

  listRecords(): AssetRecord[] {
    return [...this.records.values()].sort((a, b) => a.assetId.localeCompare(b.assetId));
  }

  verifyIntegrity(assetId: string, candidateBytes?: Uint8Array): { ok: true } | { ok: false; error: string } {
    const record = this.records.get(assetId);
    if (!record) return { ok: false, error: `Missing asset record: ${assetId}` };
    const bytes = candidateBytes ?? this.binaries.get(assetId);
    if (!bytes) return { ok: false, error: `Missing binary bytes for asset: ${assetId}` };
    if (bytes.byteLength !== record.byteLength) {
      return {
        ok: false,
        error: `Asset byte length mismatch for ${assetId}: expected ${record.byteLength}, got ${bytes.byteLength}`,
      };
    }
    const digest = sha256Hex(bytes);
    if (digest !== record.sha256) {
      return {
        ok: false,
        error: `Asset SHA-256 mismatch for ${assetId}: expected ${record.sha256}, got ${digest}`,
      };
    }
    const inspected = inspectAssetBinary(bytes, record.mimeType, record.originalFilename);
    if (!inspected.ok) {
      return { ok: false, error: `Asset binary validation failed for ${assetId}: ${inspected.error}` };
    }
    return { ok: true };
  }

  /**
   * Resolve a presentation asset reference purely locally without Supabase or network URLs.
   */
  resolveLocalRef(ref: AssetRef, options: { verifyHash?: boolean } = {}): LocalAssetResolution {
    const record = this.records.get(ref.assetId);
    if (!record) {
      return {
        ok: false,
        code: 'missing_asset',
        message: `Asset "${ref.assetId}" is missing from the local Asset Registry.`,
      };
    }
    if (record.category !== ref.category) {
      return {
        ok: false,
        code: 'category_mismatch',
        message: `Asset "${ref.assetId}" has category "${record.category}", expected "${ref.category}".`,
      };
    }
    const bytes = this.binaries.get(ref.assetId);
    if (!bytes) {
      return {
        ok: false,
        code: 'missing_asset',
        message: `Binary payload for asset "${ref.assetId}" is not loaded locally.`,
      };
    }
    if (options.verifyHash ?? true) {
      const check = this.verifyIntegrity(ref.assetId, bytes);
      if (!check.ok) {
        return {
          ok: false,
          code: 'integrity_mismatch',
          message: check.error,
        };
      }
    }
    return {
      ok: true,
      record,
      bytes: new Uint8Array(bytes),
      packagePath: record.packagePath,
    };
  }

  toLocalManifest(): LocalAssetManifest {
    const assets: Record<string, AssetRecord> = {};
    for (const rec of this.listRecords()) {
      assets[rec.assetId] = rec;
    }
    return LocalAssetManifestSchema.parse({
      manifestVersion: ASSET_MANIFEST_VERSION,
      assets,
    });
  }

  static fromLocalManifest(
    rawManifest: unknown,
    binaryLookup?: (record: AssetRecord) => Uint8Array | undefined,
  ): AssetRegistry {
    const manifest = LocalAssetManifestSchema.parse(rawManifest);
    const registry = new AssetRegistry();
    for (const [keyId, record] of Object.entries(manifest.assets)) {
      if (keyId !== record.assetId) {
        throw new Error(`Asset manifest key "${keyId}" mismatches record.assetId "${record.assetId}".`);
      }
      const expectedId = deriveAssetId(record.sha256);
      if (record.assetId !== expectedId) {
        throw new Error(`Asset id "${record.assetId}" does not match content hash "${expectedId}".`);
      }
      registry.registerMetadataOnly(record);
      if (binaryLookup) {
        const bytes = binaryLookup(record);
        if (!bytes) {
          throw new Error(`Missing binary for asset "${record.assetId}" (${record.packagePath}).`);
        }
        const check = registry.verifyIntegrity(record.assetId, bytes);
        if (!check.ok) {
          throw new Error(check.error);
        }
        registry.binaries.set(record.assetId, new Uint8Array(bytes));
      }
    }
    return registry;
  }
}

// ─── Pre-Packaging Asset Audit ─────────────────────────────────────────────────

export interface AssetAuditIssue {
  severity: 'error' | 'warning';
  code:
    | 'missing_asset'
    | 'missing_binary'
    | 'integrity_mismatch'
    | 'category_mismatch'
    | 'unresolved_remote_url'
    | 'missing_font_license'
    | 'disallowed_font_license'
    | 'orphaned_asset';
  path: string;
  assetId?: string;
  message: string;
}

export interface AssetAuditReport {
  readyForPackaging: boolean;
  issues: AssetAuditIssue[];
  referencedAssetIds: string[];
}

function isRemoteHttpUrl(value: unknown): boolean {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

/**
 * Audit a Presentation IR v4 document against a local AssetRegistry before
 * packaging into `.r1pt`, catching missing binaries, tampered hashes, unlicensed
 * fonts (ADR-007), and unresolved remote/Supabase signed URLs.
 */
export function auditPresentationAssets(
  doc: PresentationIRv4,
  registry: AssetRegistry,
): AssetAuditReport {
  const issues: AssetAuditIssue[] = [];
  const referenced = new Set<string>();

  const checkRef = (ref: AssetRef, location: string) => {
    referenced.add(ref.assetId);
    const manifestRec = doc.assets.assets[ref.assetId];
    const regRec = registry.getRecord(ref.assetId);
    if (!regRec && !manifestRec) {
      issues.push({
        severity: 'error',
        code: 'missing_asset',
        path: location,
        assetId: ref.assetId,
        message: `Referenced asset "${ref.assetId}" is missing from both document manifest and local registry.`,
      });
      return;
    }
    const resolved = registry.resolveLocalRef(ref, { verifyHash: true });
    if (!resolved.ok) {
      issues.push({
        severity: 'error',
        code: resolved.code,
        path: location,
        assetId: ref.assetId,
        message: resolved.message,
      });
    } else if (ref.category === 'font') {
      const lic = resolved.record.license;
      if (!lic) {
        issues.push({
          severity: 'error',
          code: 'missing_font_license',
          path: location,
          assetId: ref.assetId,
          message: `Font asset "${ref.assetId}" lacks required SPDX license/embedding attestation.`,
        });
      } else if (!lic.embeddable || !lic.redistributionAllowed) {
        issues.push({
          severity: 'error',
          code: 'disallowed_font_license',
          path: location,
          assetId: ref.assetId,
          message: `Font asset "${ref.assetId}" (${lic.spdx}) forbids embedding or redistribution.`,
        });
      }
    }
  };

  // Validate theme font references & license policy
  const inlineTheme = doc.theme.inlineSpec;
  if (inlineTheme) {
    inlineTheme.typography.fontAssets.forEach((fa, idx) => {
      const fpath = `theme.inlineSpec.typography.fontAssets[${idx}]`;
      if (fa.assetId) {
        if (!fa.embeddable) {
          issues.push({
            severity: 'error',
            code: 'disallowed_font_license',
            path: fpath,
            assetId: fa.assetId,
            message: `Theme font "${fa.family}" marks embeddable=false.`,
          });
        }
        checkRef({ assetId: fa.assetId, category: 'font' }, fpath);
      }
    });
  }

  // Validate slide & element asset bindings + remote URL leakage
  doc.slides.forEach((slide, si) => {
    const spath = `slides[${si}]`;
    if (slide.backgroundAssetRef) {
      checkRef(slide.backgroundAssetRef, `${spath}.backgroundAssetRef`);
    } else if (isRemoteHttpUrl(slide.background?.imageUrl)) {
      issues.push({
        severity: 'error',
        code: 'unresolved_remote_url',
        path: `${spath}.background.imageUrl`,
        message: 'Slide background still points to a remote/signed URL without a local assetRef.',
      });
    }

    slide.elements.forEach((el, ei) => {
      const epath = `${spath}.elements[${ei}]`;
      if (el.assetRef) {
        checkRef(el.assetRef, `${epath}.assetRef`);
      } else {
        const hasRemote =
          isRemoteHttpUrl(el.imageUrl) || isRemoteHttpUrl(el.imageSlot?.imageUrl);
        if (hasRemote) {
          issues.push({
            severity: 'error',
            code: 'unresolved_remote_url',
            path: epath,
            message: `Element "${el.id}" references a remote/signed URL without a local assetRef.`,
          });
        } else if (el.imageSlot?.assetId) {
          checkRef({ assetId: el.imageSlot.assetId, category: 'image' }, `${epath}.imageSlot.assetId`);
        }
      }
    });
  });

  // Validate interactive bundle extension asset refs (e.g. bundled 3D models)
  const interactiveBundle = doc.extensions?.r1InteractiveBundle;
  if (interactiveBundle && typeof interactiveBundle === 'object' && !Array.isArray(interactiveBundle)) {
    const bundleAssets = (interactiveBundle as Record<string, unknown>).assets;
    if (bundleAssets && typeof bundleAssets === 'object' && !Array.isArray(bundleAssets)) {
      for (const [assetKey, rawRef] of Object.entries(bundleAssets)) {
        const parsedRef = AssetRefSchema.safeParse(rawRef);
        if (parsedRef.success) {
          checkRef(parsedRef.data, `extensions.r1InteractiveBundle.assets.${assetKey}`);
        }
      }
    }
  }

  // Check records declared directly in doc.assets.assets
  for (const [assetId, rec] of Object.entries(doc.assets.assets)) {
    const regRec = registry.getRecord(assetId);
    if (!regRec) {
      issues.push({
        severity: 'error',
        code: 'missing_binary',
        path: `assets.assets.${assetId}`,
        assetId,
        message: `Document manifest declares "${assetId}" (${rec.packagePath}) but local binary is missing.`,
      });
    } else if (regRec.sha256 !== rec.sha256) {
      issues.push({
        severity: 'error',
        code: 'integrity_mismatch',
        path: `assets.assets.${assetId}`,
        assetId,
        message: `SHA-256 mismatch between document manifest and local registry for "${assetId}".`,
      });
    }
  }

  // Warn on unreferenced assets loaded in registry
  for (const regRec of registry.listRecords()) {
    if (!referenced.has(regRec.assetId)) {
      issues.push({
        severity: 'warning',
        code: 'orphaned_asset',
        path: `registry.${regRec.assetId}`,
        assetId: regRec.assetId,
        message: `Registered asset "${regRec.assetId}" is not referenced by any slide or theme.`,
      });
    }
  }

  const readyForPackaging = !issues.some((issue) => issue.severity === 'error');
  return {
    readyForPackaging,
    issues,
    referencedAssetIds: [...referenced].sort(),
  };
}
