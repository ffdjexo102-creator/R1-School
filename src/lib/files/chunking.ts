// ─── R1 File System: text chunking + partial retrieval (Phase 1) ────────────
// Bounded chunker used by every extractor (Phases 2–7). Guarantees:
//  - no unbounded dumps (hard caps everywhere),
//  - page/section citations preserved for source references,
//  - partial retrieval windows for large documents.

import { tokenEstimate, MAX_TEXT_EXTRACTION_CHARS } from './validation';

export interface SourceBlock {
  text: string;
  page?: number | null;
  section?: string | null;
}

export interface Chunk {
  chunkIndex: number;
  page: number | null;
  section: string | null;
  text: string;
  tokenEstimate: number;
  citation: string;
}

export const DEFAULT_CHUNK_CHARS = 2000;
export const DEFAULT_CHUNK_OVERLAP_CHARS = 200;
export const MAX_CHUNKS_PER_FILE = 500;

function citationFor(fileId: string, page: number | null, section: string | null, chunkIndex: number): string {
  const loc = page != null ? `p.${page}` : section ? `§ ${section}` : `chunk ${chunkIndex + 1}`;
  return `${fileId} ${loc}`;
}

/**
 * Split ordered source blocks into bounded chunks.
 * Never exceeds `maxChunks`; total text capped at `maxChars`.
 */
export function chunkBlocks(
  blocks: SourceBlock[],
  options: { maxChars?: number; chunkChars?: number; overlapChars?: number; maxChunks?: number } = {}
): Chunk[] {
  const maxChars = options.maxChars ?? MAX_TEXT_EXTRACTION_CHARS;
  const chunkChars = options.chunkChars ?? DEFAULT_CHUNK_CHARS;
  const overlapChars = options.overlapChars ?? DEFAULT_CHUNK_OVERLAP_CHARS;
  const maxChunks = options.maxChunks ?? MAX_CHUNKS_PER_FILE;

  const chunks: Chunk[] = [];
  let consumed = 0;

  for (const block of blocks) {
    if (chunks.length >= maxChunks || consumed >= maxChars) break;
    let text = block.text.replace(/\r\n/g, '\n');
    // Per-block window: hard split long blocks into chunk-sized pieces.
    while (text.length > 0 && chunks.length < maxChunks && consumed < maxChars) {
      const room = Math.min(chunkChars, maxChars - consumed);
      const piece = text.slice(0, room).trimEnd();
      if (!piece) {
        text = text.slice(room);
        consumed += room;
        continue;
      }
      const idx = chunks.length;
      chunks.push({
        chunkIndex: idx,
        page: block.page ?? null,
        section: block.section ?? null,
        text: piece,
        tokenEstimate: tokenEstimate(piece),
        citation: citationFor('', block.page ?? null, block.section ?? null, idx),
      });
      consumed += piece.length;
      // Overlap carries context into the next chunk of the same block.
      const remaining = text.length - piece.length;
      if (remaining <= 0) {
        text = '';
      } else {
        text = text.slice(Math.max(0, piece.length - overlapChars));
      }
    }
  }

  // Assign citations with the file id now known? Callers pass fileId via
  // `withCitations` — keep this helper file-id agnostic.
  return chunks;
}

/** Attach stable citations once the file id is known. */
export function withCitations(chunks: Chunk[], fileId: string): Chunk[] {
  return chunks.map((c) => ({
    ...c,
    citation: citationFor(fileId, c.page, c.section, c.chunkIndex),
  }));
}

export interface RetrievalWindow {
  offset: number;
  limit: number;
  page?: number;
  section?: string;
}

/**
 * Partial retrieval: page/section filter → offset/limit window.
 * This is what the agent receives for large documents — never the whole file.
 */
export function retrieveWindow(chunks: Chunk[], window: RetrievalWindow): Chunk[] {
  let pool = chunks;
  if (window.page != null) pool = pool.filter((c) => c.page === window.page);
  if (window.section) pool = pool.filter((c) => c.section === window.section);
  const offset = Math.max(0, window.offset || 0);
  const limit = Math.min(100, Math.max(1, window.limit || 10));
  return pool.slice(offset, offset + limit);
}
