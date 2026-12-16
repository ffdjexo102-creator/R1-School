// ─── R1 File System: core types (Phase 1) ────────────────────────────────────
// One identity/metadata layer for ALL R1 applications. Applications hold
// references; the File System owns identity. No presentation code depends on
// this file yet — new systems layer on top without touching the agent.

export type FileKind =
  | 'document'
  | 'presentation'
  | 'spreadsheet'
  | 'image'
  | 'video'
  | 'audio'
  | 'unknown';

export type ProcessingStatus =
  | 'pending'
  | 'processing'
  | 'ready'
  | 'failed';

export interface SupportedFormat {
  extension: string;
  mime: string;
  kind: FileKind;
  /** Per-format upload cap in bytes. Video/audio caps anticipate chunked upload. */
  maxBytes: number;
  /** Whether a processor exists today (extraction lands in Phases 2–7). */
  processor: 'none' | 'metadata' | 'text' | 'structured';
}

const MB = 1024 * 1024;

/**
 * Format registry: PDF, DOCX, PPTX, XLSX, CSV, TXT, MD, PNG, JPG/JPEG,
 * WEBP, SVG, MP4, WebM, MP3, WAV. New formats = one registry entry + optional
 * processor (see `processors.ts`).
 */
export const SUPPORTED_FORMATS: SupportedFormat[] = [
  { extension: 'pdf', mime: 'application/pdf', kind: 'document', maxBytes: 25 * MB, processor: 'text' },
  { extension: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'document', maxBytes: 25 * MB, processor: 'text' },
  { extension: 'pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', kind: 'presentation', maxBytes: 50 * MB, processor: 'text' },
  { extension: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', kind: 'spreadsheet', maxBytes: 25 * MB, processor: 'structured' },
  { extension: 'csv', mime: 'text/csv', kind: 'spreadsheet', maxBytes: 10 * MB, processor: 'structured' },
  { extension: 'txt', mime: 'text/plain', kind: 'document', maxBytes: 10 * MB, processor: 'text' },
  { extension: 'md', mime: 'text/markdown', kind: 'document', maxBytes: 10 * MB, processor: 'text' },
  { extension: 'png', mime: 'image/png', kind: 'image', maxBytes: 10 * MB, processor: 'metadata' },
  { extension: 'jpg', mime: 'image/jpeg', kind: 'image', maxBytes: 10 * MB, processor: 'metadata' },
  { extension: 'jpeg', mime: 'image/jpeg', kind: 'image', maxBytes: 10 * MB, processor: 'metadata' },
  { extension: 'webp', mime: 'image/webp', kind: 'image', maxBytes: 10 * MB, processor: 'metadata' },
  { extension: 'svg', mime: 'image/svg+xml', kind: 'image', maxBytes: 10 * MB, processor: 'metadata' },
  { extension: 'mp4', mime: 'video/mp4', kind: 'video', maxBytes: 200 * MB, processor: 'metadata' },
  { extension: 'webm', mime: 'video/webm', kind: 'video', maxBytes: 200 * MB, processor: 'metadata' },
  { extension: 'mp3', mime: 'audio/mpeg', kind: 'audio', maxBytes: 50 * MB, processor: 'metadata' },
  { extension: 'wav', mime: 'audio/wav', kind: 'audio', maxBytes: 50 * MB, processor: 'metadata' },
];

const BY_EXTENSION = new Map(SUPPORTED_FORMATS.map((f) => [f.extension, f]));
const BY_MIME = new Map(SUPPORTED_FORMATS.map((f) => [f.mime, f]));

export function formatByExtension(ext: string): SupportedFormat | undefined {
  return BY_EXTENSION.get(ext.replace(/^\./, '').toLowerCase()) ?? undefined;
}

export function formatByMime(mime: string): SupportedFormat | undefined {
  return BY_MIME.get(mime.trim().toLowerCase()) ?? undefined;
}

export function isSupportedMime(mime: string): boolean {
  return BY_MIME.has(mime.trim().toLowerCase());
}

// ─── Entities (mirror supabase/migrations/20260926000000_r1_files.sql) ─────

export interface R1File {
  id: string;
  ownerId: string;
  originalName: string;
  sanitizedName: string;
  mimeType: string;
  extension: string;
  kind: FileKind;
  sizeBytes: number;
  bucket: string;
  objectKey: string;
  currentVersion: number;
  processingStatus: ProcessingStatus;
  processingError: string | null;
  sha256: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface R1FileVersion {
  id: string;
  fileId: string;
  version: number;
  objectKey: string;
  sizeBytes: number;
  sha256: string | null;
  createdBy: string;
  createdAt: string;
}

export interface R1FileReference {
  id: string;
  fileId: string;
  application: string;
  applicationRefId: string;
  purpose: string;
  createdBy: string;
  createdAt: string;
}

export interface R1Asset {
  id: string;
  fileId: string;
  kind: FileKind;
  metadata: Record<string, unknown>;
  createdBy: string;
  createdAt: string;
}

export interface R1BrandProfile {
  id: string;
  ownerId: string;
  name: string;
  payload: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface FileChunk {
  id: string;
  fileId: string;
  version: number;
  chunkIndex: number;
  page: number | null;
  section: string | null;
  text: string;
  tokenEstimate: number;
  citation: string;
}

/** Bucket where all R1 application files live. Always private. */
export const R1_FILE_BUCKET = 'r1-files';

/**
 * Object key layout: `{ownerId}/{fileId}/v{version}/{asciiSafeFilename}`.
 * Supabase/S3 object keys reject brackets, `#`, `%`, spaces, and certain
 * non-ASCII characters; `original_name` remains untouched in Postgres.
 */
export function objectKeyFor(ownerId: string, fileId: string, version: number, sanitizedName: string): string {
  const raw = (sanitizedName || '').split(/[\\/]/).pop() ?? '';
  const dot = raw.lastIndexOf('.');
  const rawStem = dot > 0 ? raw.slice(0, dot) : raw;
  const rawExt = dot > 0 && dot < raw.length - 1 ? raw.slice(dot + 1) : '';
  const safeStem =
    rawStem
      .replace(/[^A-Za-z0-9_-]+/g, '-')
      .replace(/^[-_]+|[-_]+$/g, '')
      .slice(0, 48) || 'file';
  const safeExt = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
  const safeName = safeExt ? `${safeStem}.${safeExt}` : safeStem;
  return `${ownerId}/${fileId}/v${version}/${safeName}`;
}
