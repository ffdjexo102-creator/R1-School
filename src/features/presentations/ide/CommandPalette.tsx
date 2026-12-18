// ─── R1 Presentation Studio: quick open and command palette ────────────────────
// One overlay serving two IDE gestures: Ctrl+P opens the presentation (slides
// and their virtual source files), Ctrl+Shift+P opens the command list.
//
// Both operate on the live document and the current mode — no filesystem, no
// index to go stale, and nothing to search that is not already in memory.

'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileCode2, Terminal } from 'lucide-react';
import { usePresentationStore } from '../store';
import { cn } from '@/lib/utils';
import { SOURCE_FILES, type SourceFile } from '@/lib/presentations/diagnostics';
import { SOURCE_FILE_ORDER } from './coding-buffer';

export interface PaletteCommand {
  id: string;
  label: string;
  hint?: string;
  group: string;
  run: () => void;
}

export interface PaletteItem {
  id: string;
  label: string;
  detail: string;
  icon: 'file' | 'command';
  run: () => void;
}

export type PaletteMode = 'commands' | 'files';

export interface CommandPaletteProps {
  open: boolean;
  mode: PaletteMode;
  commands: PaletteCommand[];
  onClose: () => void;
}

export function CommandPalette({ open, mode, commands, onClose }: CommandPaletteProps) {
  const { doc, select } = usePresentationStore();
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const items = useMemo<PaletteItem[]>(() => {
    if (mode === 'commands') {
      return commands.map((c) => ({
        id: c.id,
        label: c.label,
        detail: c.hint ?? c.group,
        icon: 'command' as const,
        run: c.run,
      }));
    }
    const files: PaletteItem[] = [];
    doc.slides.forEach((slide, i) => {
      const prefix = `${String(i + 1).padStart(2, '0')} ${slide.name || 'Untitled'}`;
      files.push({
        id: `${slide.id}:slide`,
        label: prefix,
        detail: 'Select slide',
        icon: 'command',
        run: () => select({ slideId: slide.id, elementIds: [] }),
      });
      for (const file of SOURCE_FILE_ORDER) {
        files.push({
          id: `${slide.id}:${file}`,
          label: `${prefix} › ${SOURCE_FILES[file]}`,
          detail: 'Open source file',
          icon: 'file',
          // The workspace listens for this so the palette itself does not need
          // to reach into the editor's state.
          run: () => {
            select({ slideId: slide.id, elementIds: [] });
            window.dispatchEvent(
              new CustomEvent('r1-ide:open-file', { detail: { slideId: slide.id, file } }),
            );
          },
        });
      }
    });
    return files;
  }, [commands, doc.slides, mode, select]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    // Subsequence match, so "s3css" still finds slide 3's styles.css.
    return items.filter((item) => isSubsequence(q, `${item.label} ${item.detail}`.toLowerCase()));
  }, [items, query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setCursor(0);
      return;
    }
    setCursor(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open, mode]);

  useEffect(() => {
    setCursor((c) => Math.min(c, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  useEffect(() => {
    if (!open) return;
    const active = listRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    active?.scrollIntoView({ block: 'nearest' });
  }, [cursor, open]);

  if (!open) return null;

  const commit = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, Math.max(0, filtered.length - 1)));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      commit(filtered[cursor]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 pt-[12vh]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="ide-command-palette"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'commands' ? 'Command palette' : 'Quick open'}
        onKeyDown={onKeyDown}
        className="w-[min(560px,92vw)] overflow-hidden rounded-[8px] border border-[var(--color-border)] bg-[var(--color-background-card)] shadow-[var(--shadow-high)]"
      >
        <div className="flex items-center gap-2 border-b border-[var(--color-border)] px-3">
          {mode === 'commands' ? (
            <Terminal
              className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-disabled)]"
              strokeWidth={1.75}
              aria-hidden
            />
          ) : null}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={mode === 'commands' ? 'Type a command…' : 'Go to slide or file…'}
            aria-label={mode === 'commands' ? 'Command' : 'Quick open query'}
            data-testid="ide-palette-input"
            className="h-9 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[var(--color-text-disabled)]"
            spellCheck={false}
          />
          <kbd className="shrink-0 rounded-[4px] border border-[var(--color-border)] px-1 font-mono text-[10px] text-[var(--color-text-secondary)]">
            Esc
          </kbd>
        </div>
        <ul
          ref={listRef}
          role="listbox"
          aria-label={mode === 'commands' ? 'Commands' : 'Results'}
          className="r1-scroll-none max-h-[46vh] overflow-y-auto py-1"
        >
          {filtered.length === 0 && (
            <li className="px-3 py-2 text-[12px] text-[var(--color-text-secondary)]">No matches</li>
          )}
          {filtered.map((item, i) => (
            <li key={item.id}>
              <button
                type="button"
                role="option"
                aria-selected={i === cursor}
                data-active={i === cursor}
                data-testid="ide-palette-item"
                onPointerEnter={() => setCursor(i)}
                onClick={() => commit(item)}
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-1.5 text-start text-[12px]',
                  i === cursor
                    ? 'bg-[var(--color-accent-muted)] text-[var(--color-accent)]'
                    : 'text-[var(--color-text-primary)]',
                )}
              >
                {item.icon === 'file' ? (
                  <FileCode2
                    className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-disabled)]"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                ) : (
                  <span className="h-3.5 w-3.5 shrink-0" aria-hidden />
                )}
                <span className="truncate">{item.label}</span>
                <span className="ms-auto shrink-0 text-[10px] text-[var(--color-text-disabled)]">{item.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** "s3c" matches "slide 3 css": characters must appear in order. */
function isSubsequence(needle: string, haystack: string): boolean {
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j += 1) {
    if (haystack[j] === needle[i]) i += 1;
  }
  return i === needle.length;
}
