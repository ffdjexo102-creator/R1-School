// ─── R1 File System: validation (Phase 1) ────────────────────────────────────
// Pure, node-testable validators. Every upload path (presentations, files,
// future apps) shares these rules so limits and safety are consistent.

import {
  formatByExtension,
  formatByMime,
  isSupportedMime,
  type FileKind,
} from './types';

export const MAX_FILENAME_LENGTH = 180;
export const MAX_TEXT_EXTRACTION_CHARS = 200_000;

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
  if (!mime || mime === 'application/octet-stream') {
    return expectedMime;
  }
  if (extension === 'csv' && (mime === 'text/plain' || mime === 'application/vnd.ms-excel' || mime === 'application/csv')) {
    return 'text/csv';
  }
  if (extension === 'md' && (mime === 'text/plain' || mime === 'text/x-markdown')) {
    return 'text/markdown';
  }
  if ((extension === 'jpg' || extension === 'jpeg') && mime === 'image/pjpeg') {
    return 'image/jpeg';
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
  const sanitizedName = sanitizeFilename(input.filename);
  const extension = extensionOf(input.filename);
  const rawMime = input.mimeType.trim().toLowerCase() || '';

  if (!input.filename.trim()) errors.push('File name is required.');
  if (!extension) {
    return {
      ok: false,
      errors: [...errors, 'File extension is required.'],
      sanitizedName,
      kind: null,
      extension: null,
      mimeType: null,
    };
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

  if (normalizedMime !== format.mime && !isSupportedMime(normalizedMime)) {
    errors.push(`MIME type "${input.mimeType}" does not match ".${extension}" (expected ${format.mime}).`);
  } else if (normalizedMime !== format.mime) {
    // MIME is supported but belongs to a different format — reject to avoid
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
    mimeType: normalizedMime || format.mime,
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
