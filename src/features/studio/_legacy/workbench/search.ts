/**
 * R1 Studio — workspace search & replace engine.
 *
 * Pure functions only: matching, grouping and replacement math happen here so
 * the dangerous parts (offsets across lines, case/word/regex semantics,
 * replace-all counting) are unit-testable without DOM or IndexedDB.
 *
 * The engine never touches storage directly — callers supply file contents
 * through a resolver, which is how dirty in-memory buffers take priority over
 * repository content at exactly one seam (see workbench/store.tsx).
 */

// ─── Options ─────────────────────────────────────────────────────────────────

export interface SearchOptions {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
}

export const DEFAULT_SEARCH_OPTIONS: SearchOptions = {
  query: '',
  caseSensitive: false,
  wholeWord: false,
  regex: false,
};

/** Bounds keep pathological projects from freezing the UI. */
export const SEARCH_LIMITS = {
  maxMatchesPerFile: 50,
  maxFilesWithMatches: 200,
  previewContextChars: 160,
} as const;

// ─── Match model ─────────────────────────────────────────────────────────────

export interface ContentMatch {
  /** 1-based line number. */
  line: number;
  /** 1-based column of the first character. */
  column: number;
  /** Length of the matched text. */
  length: number;
  /** Trimmed line content for display (bounded). */
  preview: string;
  /** Where the match sits inside `preview` (for highlight rendering). */
  previewStart: number;
}

export interface FileSearchResult {
  path: string;
  matches: ContentMatch[];
}

export function isValidQuery(query: string, options: SearchOptions): string | null {
  if (!query) return 'Enter a search term.';
  if (!options.regex) return null;
  try {
    // eslint-disable-next-line no-new
    new RegExp(query);
    return null;
  } catch {
    return 'Invalid regular expression.';
  }
}

interface RawHit {
  index: number; // absolute offset in content
  length: number;
}

/** Find raw offsets of every match, honoring case/word/regex options. */
function findRawHits(content: string, options: SearchOptions): RawHit[] | { error: string } {
  const invalid = isValidQuery(options.query, options);
  if (invalid) return { error: invalid };

  const hits: RawHit[] = [];
  if (options.regex) {
    const flags = options.caseSensitive ? 'g' : 'gi';
    const re = new RegExp(options.query, flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) {
      hits.push({ index: m.index, length: m[0].length || 1 });
      if (m.index === re.lastIndex) re.lastIndex += 1; // zero-width safety
      if (hits.length > SEARCH_LIMITS.maxMatchesPerFile) break;
    }
    return hits;
  }

  const haystack = options.caseSensitive ? content : content.toLowerCase();
  const needle = options.caseSensitive ? options.query : options.query.toLowerCase();

  if (options.wholeWord) {
    const escaped = options.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![\\w$])${escaped}(?![\\w$])`, options.caseSensitive ? 'g' : 'gi');
    let m: RegExpExecArray | null;
    while ((m = re.exec(haystack)) !== null) {
      hits.push({ index: m.index, length: m[0].length });
      if (hits.length > SEARCH_LIMITS.maxMatchesPerFile) break;
    }
    return hits;
  }

  let idx = haystack.indexOf(needle);
  while (idx !== -1 && hits.length <= SEARCH_LIMITS.maxMatchesPerFile) {
    hits.push({ index: idx, length: needle.length });
    idx = haystack.indexOf(needle, idx + Math.max(needle.length, 1));
  }
  return hits;
}

/** Convert an absolute offset into a 1-based line/column pair. */
export function offsetToPosition(content: string, offset: number): { line: number; column: number } {
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < offset && i < content.length; i += 1) {
    if (content.charCodeAt(i) === 10 /* \n */) {
      line += 1;
      lastNewline = i;
    }
  }
  return { line, column: offset - lastNewline };
}

/** Build a bounded preview window around a hit with match coordinates inside it. */
function buildPreview(content: string, hit: RawHit): Pick<ContentMatch, 'preview' | 'previewStart'> & { previewLength: number } {
  const lineStart = content.lastIndexOf('\n', hit.index - 1) + 1;
  let lineEnd = content.indexOf('\n', hit.index + hit.length);
  if (lineEnd === -1) lineEnd = content.length;

  let start = Math.max(lineStart, hit.index - SEARCH_LIMITS.previewContextChars / 2);
  const end = Math.min(lineEnd, hit.index + hit.length + SEARCH_LIMITS.previewContextChars / 2);
  if (end - start > SEARCH_LIMITS.previewContextChars) {
    start = Math.max(lineStart, end - SEARCH_LIMITS.previewContextChars);
  }
  return {
    preview: content.slice(start, end),
    previewStart: hit.index - start,
    previewLength: hit.length,
  };
}

/** Find every match in one file's content. */
export function searchContent(content: string, options: SearchOptions): ContentMatch[] | { error: string } {
  const hits = findRawHits(content, options);
  if ('error' in hits) return hits;

  return hits.slice(0, SEARCH_LIMITS.maxMatchesPerFile).map((hit) => {
    const { line, column } = offsetToPosition(content, hit.index);
    const preview = buildPreview(content, hit);
    return {
      line,
      column,
      length: hit.length,
      preview: preview.preview.replace(/\t/g, '  '),
      previewStart: preview.previewStart,
    };
  });
}

// ─── Buffer resolution ───────────────────────────────────────────────────────

/**
 * The one seam where dirty-buffer priority is decided: an open tab's live
 * content ALWAYS wins over repository content. Search and replace therefore
 * operate on exactly what the user sees, and never resurrect saved text over
 * unsaved edits.
 */
export function resolveBuffer(
  tabContent: string | null | undefined,
  repoContent: string | null
): string | null {
  if (typeof tabContent === 'string') return tabContent;
  return repoContent;
}

// ─── Replacement ─────────────────────────────────────────────────────────────

export interface ReplaceOutcome {
  content: string;
  replacements: number;
}

function replacementFor(hitText: string, options: SearchOptions, replacement: string): string {
  if (!options.regex) return replacement;
  try {
    return hitText.replace(new RegExp(options.query, options.caseSensitive ? '' : 'i'), replacement);
  } catch {
    return replacement;
  }
}

/** Replace ONE match identified by line+column (1-based). */
export function replaceMatch(
  content: string,
  target: { line: number; column: number; length?: number },
  options: SearchOptions,
  replacement: string
): ReplaceOutcome | { error: string } {
  const hits = findRawHits(content, options);
  if ('error' in hits) return hits;

  const hit = hits.find((h) => {
    const pos = offsetToPosition(content, h.index);
    return pos.line === target.line && pos.column === target.column;
  });
  if (!hit) return { error: 'That match no longer exists — run the search again.' };

  const hitText = content.slice(hit.index, hit.index + hit.length);
  const inserted = replacementFor(hitText, options, replacement);
  return {
    content: content.slice(0, hit.index) + inserted + content.slice(hit.index + hit.length),
    replacements: 1,
  };
}

/** Replace EVERY occurrence in one content string. */
export function replaceAllInContent(
  content: string,
  options: SearchOptions,
  replacement: string
): ReplaceOutcome | { error: string } {
  const hits = findRawHits(content, options);
  if ('error' in hits) return hits;
  if (hits.length === 0) return { content, replacements: 0 };

  // Build back-to-front so earlier offsets stay valid.
  let out = content;
  let count = 0;
  for (let i = hits.length - 1; i >= 0; i -= 1) {
    const hit = hits[i];
    const hitText = out.slice(hit.index, hit.index + hit.length);
    const inserted = replacementFor(hitText, options, replacement);
    out = out.slice(0, hit.index) + inserted + out.slice(hit.index + hit.length);
    count += 1;
  }
  return { content: out, replacements: count };
}
