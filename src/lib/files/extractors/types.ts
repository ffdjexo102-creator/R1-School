// ─── R1 File System: extraction result types ─────────────────────────────────
// Extracted content is UNTRUSTED DATA. Callers must sanitize before rendering
// and must never execute it. Extraction is bounded (see `chunking.ts` caps).

import type { SourceBlock } from '../chunking';

export interface SheetTable {
  sheetName: string;
  headers: string[];
  /** Rows as typed values: number | string | boolean | null (missing). */
  rows: (number | string | boolean | null)[][];
  /** Detected column types, aligned with headers. */
  columnTypes: ('number' | 'string' | 'boolean' | 'missing')[];
}

export interface Extraction {
  /** Ordered text blocks with page/section provenance. */
  blocks: SourceBlock[];
  /** Structured tables (spreadsheet + document + CSV). */
  tables: SheetTable[];
  /** Image count (document/pptx) — originals stay in the file store. */
  images: number;
  /** Sheet names discovered (spreadsheet/CSV). */
  sheets: string[];
  /** Non-fatal warnings (partial extraction, unsupported bits). */
  warnings: string[];
  /** Native metadata (page count, sheet names, etc.). */
  metadata: Record<string, unknown>;
}
