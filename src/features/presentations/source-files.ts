// ─── Shared Web Source File Upload & Extraction Client ───────────────────────
// Validates formats/sizes against `@/lib/files/validation`, uploads once to
// `POST /api/files` (private R1 File System), and immediately extracts chunks,
// tables, and visual metadata via `POST /api/files/[id]/extract`.

import { validateUpload } from '@/lib/files/validation';
import type { FileKind } from '@/lib/files/types';

export const MAX_SOURCE_FILES = 8;

export const SOURCE_FILE_ACCEPT =
  '.pdf,.pptx,.docx,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg,.webp,.svg';

export type AttachedFileStatus = 'uploading' | 'extracting' | 'ready' | 'error';

export interface AttachedSourceFile {
  localId: string;
  fileId?: string;
  file?: File;
  name: string;
  extension: string;
  kind: FileKind;
  sizeBytes: number;
  status: AttachedFileStatus;
  chunks?: number;
  tables?: number;
  images?: number;
  warnings?: string[];
  error?: string;
}

export function validateSourceCandidate(file: Pick<File, 'name' | 'type' | 'size'>): {
  ok: boolean;
  error?: string;
  kind: FileKind;
  extension: string;
} {
  const v = validateUpload({
    filename: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
  });
  return {
    ok: v.ok,
    error: v.ok ? undefined : v.errors[0] ?? 'Unsupported file.',
    kind: v.kind ?? 'unknown',
    extension: v.extension ?? '',
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface UploadedAndExtractedResult {
  fileId: string;
  kind: FileKind;
  chunks: number;
  tables: number;
  images: number;
  warnings: string[];
}

export async function uploadAndExtractSourceFile(
  file: File,
  callbacks?: { onPhase?: (phase: 'uploading' | 'extracting') => void; signal?: AbortSignal },
): Promise<UploadedAndExtractedResult> {
  callbacks?.onPhase?.('uploading');
  const form = new FormData();
  form.append('file', file);

  const upRes = await fetch('/api/files', {
    method: 'POST',
    body: form,
    signal: callbacks?.signal,
  });
  const upPayload = (await upRes.json().catch(() => null)) as
    | { file?: { id: string; kind?: FileKind }; error?: string }
    | null;
  if (!upRes.ok || !upPayload?.file?.id) {
    throw new Error(upPayload?.error || `Upload failed (${upRes.status}).`);
  }

  const fileId = upPayload.file.id;
  const kind = upPayload.file.kind ?? 'unknown';

  callbacks?.onPhase?.('extracting');
  const exRes = await fetch(`/api/files/${encodeURIComponent(fileId)}/extract`, {
    method: 'POST',
    signal: callbacks?.signal,
  });
  const exPayload = (await exRes.json().catch(() => null)) as
    | {
        ok?: boolean;
        status?: string;
        chunks?: number;
        tables?: number;
        images?: number;
        warnings?: string[];
        error?: string;
      }
    | null;

  if (!exRes.ok || exPayload?.ok === false) {
    throw new Error(exPayload?.error || `Extraction failed (${exRes.status}).`);
  }

  return {
    fileId,
    kind,
    chunks: Number(exPayload?.chunks ?? 0),
    tables: Number(exPayload?.tables ?? 0),
    images: Number(exPayload?.images ?? 0),
    warnings: Array.isArray(exPayload?.warnings) ? exPayload.warnings : [],
  };
}
