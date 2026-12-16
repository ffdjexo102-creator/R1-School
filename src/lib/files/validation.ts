// ─── R1 File System: validation (Phase 1) ────────────────────────────────────
// Pure, node-testable validators. Every upload path (presentations, files,
// future apps) shares these rules so limits and safety are consistent.

import {
  formatByExtension,
  formatByMime,
  isSupportedMime,
  type FileKind,
} from './types';
import { normalizeImageMime, inspectRasterImage } from './image-magic';

export const MAX_FILENAME_LENGTH = 180;
export const MAX_TEXT_EXTRACTION_CHARS = 200_000;

const RASTER_SOURCE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const GENERIC_BINARY_MIMES = new Set([
  '',
  'application/octet-stream',
  'binary/octet-stream',
  'application/unknown',
  'unknown',
]);

export interface UploadCandidate {
  filename: string;
  mimeType: string;
  sizeBytes: number;
}

export interface UploadValidation {
  ok: boolean;
  errors: string[];
  sanitizedName: string;
  kind: FileKind | null;
  extension: string | null;
  mimeType: string | null;
}

/**
 * Strip path separators, control chars, and shell-dangerous characters.
 * Collision-safe: never returns empty; falls back to `r1-file.{ext}`.
 */
export function sanitizeFilename(filename: string): string {
  const base = (filename || '').split(/[\\/]/).pop() ?? '';
  const cleaned = base
    .replace(/[^\p{L}\p{N}._\- ()[\]#%]/gu, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[._-]+/, '')
    .slice(0, MAX_FILENAME_LENGTH);
  if (!cleaned) return 'r1-file';
  return cleaned;
}

export function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot < 0 || dot === filename.length - 1) return '';
  return filename.slice(dot + 1).toLowerCase();
}

/**
 * Normalize common Web and Android SAF MIME quirks while preserving strict
 * rejection of mismatched concrete formats (e.g. an image posing as a PDF).
 */
function normalizeBrowserMime(extension: string, expectedMime: string, rawMime: string): string {
  const mime = rawMime.split(';')[0].trim().toLowerCase();
  if (GENERIC_BINARY_MIMES.has(mime)) {
    return expectedMime;
  }
  const normalizedImage = normalizeImageMime(mime, extension ? `file.${extension}` : undefined);
  if (RASTER_SOURCE_MIMES.has(normalizedImage) || normalizedImage === 'image/gif') {
    return normalizedImage;
  }
  if (extension === 'csv' && (mime === 'text/plain' || mime === 'application/vnd.ms-excel' || mime === 'application/csv')) {
    return 'text/csv';
  }
  if (extension === 'md' && (mime === 'text/plain' || mime === 'text/x-markdown')) {
    return 'text/markdown';
  }
  if (extension === 'svg' && (mime === 'application/svg+xml' || mime === 'text/xml')) {
    return 'image/svg+xml';
  }
  if (extension === 'pptx' && (mime === 'application/zip' || mime === 'application/x-zip-compressed')) {
    return expectedMime;
  }
  if ((extension === 'docx' || extension === 'xlsx') && mime === 'application/zip') {
    return expectedMime;
  }
  return mime;
}

/**
 * Validate an upload candidate against the format registry.
 * Rules: known extension + consistent MIME + per-format size cap.
 */
export function validateUpload(input: UploadCandidate): UploadValidation {
  const errors: string[] = [];
  let sanitizedName = sanitizeFilename(input.filename);
  let extension = extensionOf(input.filename);
  const rawMime = (input.mimeType ?? '').trim().toLowerCase();
  const normalizedImage = normalizeImageMime(rawMime);

  if (!input.filename.trim()) errors.push('File name is required.');
  if (!extension) {
    const inferred = RASTER_SOURCE_MIMES.has(normalizedImage) ? formatByMime(normalizedImage) : undefined;
    if (inferred) {
      extension = inferred.extension;
      sanitizedName = `${sanitizedName.slice(0, MAX_FILENAME_LENGTH - (extension.length + 1))}.${extension}`;
    } else {
      return {
        ok: false,
        errors: [...errors, 'File extension is required.'],
        sanitizedName,
        kind: null,
        extension: null,
        mimeType: null,
      };
    }
  }

  const format = formatByExtension(extension);
  if (!format) {
    return {
      ok: false,
      errors: [
        ...errors,
        `Unsupported file format ".${extension}". Supported: pdf, docx, pptx, xlsx, csv, txt, md, png, jpg, jpeg, webp, svg, mp4, webm, mp3, wav.`,
      ],
      sanitizedName,
      kind: null,
      extension,
      mimeType: rawMime || null,
    };
  }

  const normalizedMime = normalizeBrowserMime(format.extension, format.mime, rawMime);

  const isRasterCrossExtension =
    format.kind === 'image' &&
    format.extension !== 'svg' &&
    RASTER_SOURCE_MIMES.has(normalizedMime);

  if (normalizedMime !== format.mime && !isRasterCrossExtension && !isSupportedMime(normalizedMime)) {
    errors.push(`MIME type "${input.mimeType}" does not match ".${extension}" (expected ${format.mime}).`);
  } else if (normalizedMime !== format.mime && !isRasterCrossExtension) {
    // MIME is supported but belongs to a different format family — reject to avoid
    // storing one format under another's identity.
    errors.push(`MIME type "${input.mimeType}" does not match ".${extension}" (expected ${format.mime}).`);
  }

  if (input.sizeBytes < 0) errors.push('File size is invalid.');
  else if (input.sizeBytes === 0) errors.push('File is empty.');
  else if (input.sizeBytes > format.maxBytes) {
    errors.push(`File exceeds the ${Math.round(format.maxBytes / (1024 * 1024))} MB limit for .${extension}.`);
  }

  return {
    ok: errors.length === 0,
    errors,
    sanitizedName,
    kind: format.kind,
    extension: format.extension,
    mimeType: (isRasterCrossExtension ? normalizedMime : normalizedMime || format.mime),
  };
}

/** True when the format has an extraction processor planned (Phases 2–7). */
export function hasProcessor(mime: string): boolean {
  const f = formatByMime(mime);
  return !!f && f.processor !== 'none';
}

/** Bounded token estimate for extracted text (≈4 chars/token, min 1). */
export function tokenEstimate(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function sameFileFormatFamily(existingExt: string, nextExt: string): boolean {
  const a = existingExt.trim().toLowerCase();
  const b = nextExt.trim().toLowerCase();
  if (a === b) return true;
  return (a === 'jpg' || a === 'jpeg') && (b === 'jpg' || b === 'jpeg');
}

/**
 * Inspect binary bytes for validated raster images so actual PNG/JPEG/WebP
 * payloads receive canonical MIME types and matching extensions even when
 * browsers send `application/octet-stream`, `""`, or misnamed extensions.
 */
export function canonicalizeUploadedFile(
  validation: UploadValidation,
  bytes: Uint8Array,
  filename: string,
  mimeType: string,
):
  | { ok: true; mimeType: string; extension: string; sanitizedName: string }
  | { ok: false; status: 400 | 415 | 422; error: string } {
  if (bytes.byteLength === 0) {
    return { ok: false, status: 400, error: 'File is empty.' };
  }

  let finalMime = validation.mimeType ?? 'application/octet-stream';
  let finalExtension = validation.extension ?? '';
  let finalSanitizedName = validation.sanitizedName;

  if (validation.kind === 'image' && validation.extension !== 'svg') {
    const inspected = inspectRasterImage(bytes, {
      filename,
      mimeType,
      allowGif: false,
    });
    if (!inspected.ok) {
      const status = inspected.reason === 'empty' ? 400 : inspected.reason === 'corrupted' ? 422 : 415;
      return { ok: false, status, error: inspected.error };
    }
    finalMime = inspected.mimeType;
    const currentExt = extensionOf(finalSanitizedName);
    if (currentExt && sameFileFormatFamily(currentExt, inspected.extension)) {
      finalExtension = currentExt;
    } else {
      const stem = (finalSanitizedName.replace(/\.[^.]+$/, '') || 'image').slice(
        0,
        Math.max(1, MAX_FILENAME_LENGTH - inspected.extension.length - 1),
      );
      finalSanitizedName = `${stem}.${inspected.extension}`;
      finalExtension = inspected.extension;
    }
  }

  return {
    ok: true,
    mimeType: finalMime,
    extension: finalExtension,
    sanitizedName: finalSanitizedName,
  };
}

/**
 * Translate Supabase storage upload errors into explicit HTTP statuses and
 * actionable messages instead of swallowing them as opaque 500s.
 */
export function classifyStorageUploadError(error: unknown): {
  status: 400 | 403 | 404 | 500;
  error: string;
} {
  const rawMsg =
    error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message.trim()
      : '';
  const rawCode =
    error && typeof error === 'object' && 'statusCode' in error
      ? String((error as { statusCode?: unknown }).statusCode ?? '')
      : '';
  const msgLower = rawMsg.toLowerCase();

  if (
    rawCode === '403' ||
    msgLower.includes('row-level security') ||
    msgLower.includes('permission denied') ||
    msgLower.includes('unauthorized')
  ) {
    return {
      status: 403,
      error: 'Storage upload permission denied. Verify sign-in or cloud storage policy.',
    };
  }
  if (rawCode === '404' || msgLower.includes('bucket') || msgLower.includes('not found') || msgLower.includes('does not exist')) {
    return {
      status: 404,
      error: 'Storage bucket is not provisioned or target path was not found.',
    };
  }
  if (rawCode === '400' || msgLower.includes('invalidkey') || msgLower.includes('invalid key') || msgLower.includes('mime')) {
    return {
      status: 400,
      error: rawMsg ? `Invalid upload parameters: ${rawMsg.slice(0, 120)}` : 'Invalid storage object key or content type.',
    };
  }
  return {
    status: 500,
    error: rawMsg ? `Upload failed: ${rawMsg.slice(0, 140)}` : 'Upload failed.',
  };
}
