// ─── R1 File System: search (Phase 1) ────────────────────────────────────────
// Filename search, metadata filtering, and extracted-content search.
// Semantic search is intentionally absent (see roadmap §4.7) until necessity
// is demonstrated — these are the cheap, effective primitives.

import type { FileKind, R1File } from './types';
import type { Chunk } from './chunking';

export interface FileFilter {
  kind?: FileKind;
  query?: string;
  updatedAfter?: string;
  includeDeleted?: boolean;
}

function scoreName(name: string, query: string): number {
  const n = name.toLowerCase();
  const q = query.toLowerCase();
  if (n === q) return 100;
  if (n.startsWith(q)) return 80;
  const idx = n.indexOf(q);
  if (idx >= 0) return 60 - Math.min(10, idx);
  // Token match: every token present somewhere.
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1 && tokens.every((t) => n.includes(t))) return 40;
  return 0;
}

/** Rank files by filename match. Returns matches with scores, best first. */
export function searchFiles(
  files: R1File[],
  filter: FileFilter = {}
): { file: R1File; score: number }[] {
  const q = (filter.query ?? '').trim();
  const pool = files.filter((f) => {
    if (!filter.includeDeleted && f.deletedAt) return false;
    if (filter.kind && f.kind !== filter.kind) return false;
    if (filter.updatedAfter && f.updatedAt < filter.updatedAfter) return false;
    return true;
  });

  if (!q) return pool.map((file) => ({ file, score: 0 }));

  const scored = pool
    .map((file) => ({ file, score: Math.max(scoreName(file.originalName, q), scoreName(file.sanitizedName, q)) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || b.file.updatedAt.localeCompare(a.file.updatedAt));
  return scored;
}

export interface ContentHit {
  chunkIndex: number;
  page: number | null;
  section: string | null;
  text: string;
  citation: string;
  score: number;
}

/** Literal + token search over extracted chunks. Bounded results. */
export function searchChunks(chunks: Chunk[], query: string, limit = 10): ContentHit[] {
  const q = query.trim().toLowerCase();
  const max = Math.min(50, Math.max(1, limit));
  if (!q) return [];

  const hits: ContentHit[] = [];
  for (const c of chunks) {
    const hay = c.text.toLowerCase();
    const literal = hay.includes(q);
    const tokens = q.split(/\s+/).filter(Boolean);
    const tokenScore = tokens.length > 0 ? tokens.filter((t) => hay.includes(t)).length / tokens.length : 0;
    if (!literal && tokenScore < 0.5) continue;
    const score = literal ? 1 : tokenScore;
    // Snippet around first match region for preview without full dumps.
    const idx = literal ? hay.indexOf(q) : hay.indexOf(tokens[0] ?? '');
    const start = Math.max(0, idx - 120);
    const snippet = c.text.slice(start, start + 320);
    hits.push({
      chunkIndex: c.chunkIndex,
      page: c.page,
      section: c.section,
      text: snippet,
      citation: c.citation,
      score,
    });
    if (hits.length >= max) break;
  }
  return hits.sort((a, b) => b.score - a.score);
}
