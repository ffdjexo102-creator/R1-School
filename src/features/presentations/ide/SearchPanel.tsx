// ─── R1 Presentation Studio: Coding Mode source search ─────────────────────────
// Searches the three source fields of every slide, in memory. Unsaved buffer
// text wins over the canonical document wherever a slide has an open draft, so
// a result always points at what the editor is actually showing — never at
// text the author already rewrote.

'use client';

import React, { useMemo, useState } from 'react';
import { usePresentationStore } from '../store';
import { SOURCE_FILES, positionOf, type SourceFile } from '@/lib/presentations/diagnostics';
import { SOURCE_FILE_ORDER } from './coding-buffer';

export interface SearchHit {
  slideId: string;
  slideNumber: number;
  slideName: string;
  file: SourceFile;
  line: number;
  column: number;
  lineText: string;
}

export interface SearchPanelProps {
  query: string;
  onQueryChange: (value: string) => void;
  onOpen: (slideId: string, file: SourceFile, line: number, column: number) => void;
  /**
   * Unsaved buffer text by slide id. When a slide has an entry, its text is
   * searched instead of the canonical source, so hits track dirty buffers.
   */
  drafts?: Record<string, { html: string; css: string; js: string } | null | undefined>;
}

const MAX_HITS = 200;

export function SearchPanel({ query, onQueryChange, onOpen, drafts }: SearchPanelProps) {
  const { doc } = usePresentationStore();
  const [caseSensitive, setCaseSensitive] = useState(false);

  const hits = useMemo<SearchHit[]>(() => {
    const needle = query.trim();
    if (needle.length === 0) return [];
    const test = caseSensitive ? needle : needle.toLowerCase();
    const out: SearchHit[] = [];
    doc.slides.forEach((slide, i) => {
      const source = slide.source;
      const draft = drafts?.[slide.id];
      for (const file of SOURCE_FILE_ORDER) {
        // A draft, when open, is what the editor shows — search that. An empty
        // draft field still counts: the author may have cleared the layer.
        const text = draft ? draft[file] : (source?.[file] ?? '');
        if (!text) continue;
        const haystack = caseSensitive ? text : text.toLowerCase();
        const lines = text.split('\n');
        let from = 0;
        for (;;) {
          const at = haystack.indexOf(test, from);
          if (at < 0) break;
          const { line, column } = positionOf(text, at);
          out.push({
            slideId: slide.id,
            slideNumber: i + 1,
            slideName: slide.name || 'Untitled',
            file,
            line,
            column,
            lineText: lines[line - 1] ?? '',
          });
          from = at + Math.max(1, needle.length);
          if (out.length >= MAX_HITS) return out;
        }
      }
    });
    return out;
  }, [caseSensitive, doc.slides, drafts, query]);

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-[var(--color-background-card)]"
      data-testid="ide-search"
    >
      <div className="border-b border-[var(--color-border)] p-2">
        <input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search slide source"
          aria-label="Search slide source"
          data-testid="ide-search-input"
          spellCheck={false}
          className="h-7 w-full rounded-[5px] border border-[var(--color-border)] bg-[var(--color-background-card)] px-2 text-[12px] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent)]"
        />
        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[var(--color-text-secondary)]">
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(e) => setCaseSensitive(e.target.checked)}
              className="h-3 w-3"
            />
            Match case
          </label>
          <span className="ms-auto" data-testid="ide-search-count">
            {query.trim() ? `${hits.length} result${hits.length === 1 ? '' : 's'}` : '—'}
          </span>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {query.trim() && hits.length === 0 && (
          <p className="px-2.5 py-2 text-[12px] text-[var(--color-text-secondary)]">No matches in any slide source.</p>
        )}
        <ul>
          {hits.map((h, i) => (
            <li key={`${h.slideId}:${h.file}:${h.line}:${h.column}:${i}`}>
              <button
                type="button"
                onClick={() => onOpen(h.slideId, h.file, h.line, h.column)}
                data-testid="ide-search-hit"
                data-slide={h.slideNumber}
                data-file={h.file}
                data-line={h.line}
                className="flex w-full flex-col items-start gap-0.5 border-b border-[var(--color-border)] px-2.5 py-1.5 text-start hover:bg-[var(--color-background-hover)]"
              >
                <span className="flex w-full items-baseline gap-1.5 text-[11px]">
                  <span className="font-medium text-[var(--color-text-primary)]">
                    {String(h.slideNumber).padStart(2, '0')} {h.slideName}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--color-text-disabled)]">
                    {SOURCE_FILES[h.file]}:{h.line}
                  </span>
                </span>
                <span className="w-full truncate font-mono text-[11px] text-[var(--color-text-secondary)]">
                  {h.lineText.trim()}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
