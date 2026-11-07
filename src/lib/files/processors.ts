// ─── R1 File System: processors (Phase 1 shell) ──────────────────────────────
// Independent per-format processors live here in later phases (PDF/DOCX/XLSX
// text + structure extraction). Phase 1 establishes the registry contract so
// new formats add one entry each. Extracted content is UNTRUSTED DATA —
// callers must sanitize before rendering and never execute it.

import type { FileKind, SupportedFormat } from './types';
import { SUPPORTED_FORMATS } from './types';

export interface ProcessorResult {
  status: 'ready' | 'pending' | 'failed';
  metadata: Record<string, unknown>;
  error?: string;
}

export interface FileProcessor {
  formats: string[];
  kind: FileKind;
  /** Validate + metadata extraction. No side effects. */
  process(input: { mime: string; sizeBytes: number; filename: string }): ProcessorResult;
}

/**
 * Phase 1: metadata-only processors (validate + declare status). Text and
 * structured extraction arrive in Phases 2–7 without changing this contract.
 */
function metadataProcessor(kind: FileKind, extensions: string[]): FileProcessor {
  return {
    formats: extensions,
    kind,
    process({ mime, sizeBytes, filename }) {
      return {
        status: 'ready',
        metadata: { mime, sizeBytes, filename, processedBy: 'metadata-only' },
      };
    },
  };
}

export const PROCESSORS: FileProcessor[] = [
  metadataProcessor('image', ['png', 'jpg', 'jpeg', 'svg']),
  metadataProcessor('video', ['mp4', 'webm']),
  metadataProcessor('audio', ['mp3', 'wav']),
  metadataProcessor('presentation', ['pptx']),
  metadataProcessor('document', ['pdf', 'docx']),
  metadataProcessor('spreadsheet', ['xlsx', 'csv']),
];

export function processorFor(format: SupportedFormat): FileProcessor | undefined {
  return PROCESSORS.find((p) => p.formats.includes(format.extension));
}

export function processorsByKind(): Map<FileKind, FileProcessor[]> {
  const out = new Map<FileKind, FileProcessor[]>();
  for (const p of PROCESSORS) {
    const list = out.get(p.kind) ?? [];
    list.push(p);
    out.set(p.kind, list);
  }
  return out;
}

export { SUPPORTED_FORMATS };
