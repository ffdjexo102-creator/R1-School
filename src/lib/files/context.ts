// ─── R1 File System: reference context preparation (Phase 2) ─────────────────
// Independent layer between files and the agent. It NEVER touches the agent's
// planning/codegen pipeline — it produces a bounded, cited context package
// the agent receives as input data.
//
//   extract → chunk → rank per task → package (bounded, cited)
//
// Guarantees: per-file caps, total-context caps, every chunk carries a
// citation back to (fileId, version, page/section, chunkIndex).

import { chunkBlocks, withCitations, type Chunk } from './chunking';
import { searchChunks } from './search';
import type { Extraction } from './extractors/types';

export interface ContextFileInput {
  fileId: string;
  fileName: string;
  version: number;
  extraction: Extraction;
}

export interface ContextChunk extends Chunk {
  fileId: string;
  fileName: string;
  version: number;
}

export interface ContextPackage {
  chunks: ContextChunk[];
  tables: {
    fileId: string;
    fileName: string;
    headers: string[];
    rowCount: number;
    sampleRows: (number | string | boolean | null)[][];
    columnTypes: Extraction['tables'][number]['columnTypes'];
    sheetName: string;
  }[];
  /** Total token estimate across the package (for context-window budgeting). */
  totalTokens: number;
  /** Files that contributed zero chunks (empty/scanned/etc.). */
  emptyFiles: string[];
  /** Per-file chunk counts. */
  perFile: Record<string, number>;
}

const DEFAULT_MAX_CHUNKS_PER_FILE = 60;
const DEFAULT_MAX_TOTAL_TOKENS = 8000;

/**
 * Rank chunks of one file against a task query. Falls back to the first
 * chunks (document order) when no query is given.
 */
function rankForTask(chunks: ContextChunk[], query: string, limit: number): ContextChunk[] {
  const q = query.trim();
  if (!q) return chunks.slice(0, limit);
  const hits = searchChunks(
    chunks.map((c) => ({ ...c, citation: c.citation })),
    q,
    limit * 2
  );
  const byIndex = new Map(hits.map((h) => [h.chunkIndex, h.score]));
  const scored = chunks
    .map((c) => ({ c, score: byIndex.get(c.chunkIndex) ?? 0 }))
    .sort((a, b) => b.score - a.score || a.c.chunkIndex - b.c.chunkIndex);
  // Preserve document order among top-ranked hits for readability.
  const top = scored.slice(0, limit).sort((a, b) => a.c.chunkIndex - b.c.chunkIndex);
  return top.map((t) => t.c);
}

/**
 * Build a bounded context package from multiple files + a task query.
 * The agent never receives unbounded dumps.
 */
export function prepareReferenceContext(
  files: ContextFileInput[],
  taskQuery: string,
  options: { maxChunksPerFile?: number; maxTotalTokens?: number } = {}
): ContextPackage {
  const maxChunksPerFile = options.maxChunksPerFile ?? DEFAULT_MAX_CHUNKS_PER_FILE;
  const maxTotalTokens = options.maxTotalTokens ?? DEFAULT_MAX_TOTAL_TOKENS;

  const all: ContextChunk[] = [];
  const tables: ContextPackage['tables'] = [];
  const emptyFiles: string[] = [];
  const perFile: Record<string, number> = {};

  for (const file of files) {
    const chunks = withCitations(
      chunkBlocks(file.extraction.blocks.map((b) => ({ text: b.text, page: b.page ?? null, section: b.section ?? null }))),
      file.fileId
    );
    const enriched: ContextChunk[] = chunks.map((c) => ({
      ...c,
      fileId: file.fileId,
      fileName: file.fileName,
      version: file.version,
    }));
    const ranked = rankForTask(enriched, taskQuery, maxChunksPerFile);
    if (ranked.length === 0) emptyFiles.push(file.fileId);
    perFile[file.fileId] = ranked.length;
    all.push(...ranked);

    for (const t of file.extraction.tables) {
      tables.push({
        fileId: file.fileId,
        fileName: file.fileName,
        headers: t.headers,
        rowCount: t.rows.length,
        sampleRows: t.rows.slice(0, 25),
        columnTypes: t.columnTypes,
        sheetName: t.sheetName,
      });
    }
  }

  // Enforce total-token budget: drop lowest-ranked (last) chunks first.
  let totalTokens = all.reduce((n, c) => n + c.tokenEstimate, 0);
  const result = [...all];
  while (totalTokens > maxTotalTokens && result.length > 1) {
    const last = result.pop()!;
    totalTokens -= last.tokenEstimate;
  }

  return {
    chunks: result,
    tables,
    totalTokens: result.reduce((n, c) => n + c.tokenEstimate, 0),
    emptyFiles,
    perFile,
  };
}
