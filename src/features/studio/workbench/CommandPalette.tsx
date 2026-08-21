'use client';

/**
 * R1 Studio — command palette & quick open.
 *
 * One surface, two modes:
 *   'commands' → fuzzy-search the command registry (Ctrl+Shift+P)
 *   'files'    → fuzzy-search project file paths (Ctrl+P)
 * Arrow keys navigate, Enter runs, Escape closes.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { STUDIO_COMMANDS, formatKeybinding, type CommandContext } from './commands';
import { useWorkbench } from './store';

/** Lightweight subsequence match: returns a score > 0 when all chars appear in order. */
export function fuzzyScore(query: string, target: string): number {
  if (!query) return 1;
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  let qi = 0;
  let score = 0;
  let streak = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti += 1) {
    if (t[ti] === q[qi]) {
      qi += 1;
      streak += 1;
      score += 1 + streak; // reward consecutive matches
      if (ti === 0 || /[\s/._-]/.test(t[ti - 1])) score += 4; // word-start bonus
    } else {
      streak = 0;
    }
  }
  return qi === q.length ? score : 0;
}

interface PaletteRow {
  key: string;
  primary: string;
  secondary?: string;
  keybinding?: string;
  run: () => void;
}

export function CommandPalette({ commandContext }: { commandContext: CommandContext }) {
  const { state, dispatch, openFile } = useWorkbench();
  const mode = state.palette;
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(mode === 'commands' ? '>' : '');
    setIndex(0);
  }, [mode]);

  const rows = useMemo<PaletteRow[]>(() => {
    if (!mode) return [];
    if (mode === 'commands') {
      const q = query.startsWith('>') ? query.slice(1).trim() : query.trim();
      return STUDIO_COMMANDS.map((c) => ({
        key: c.id,
        primary: `${c.category}: ${c.title}`,
        keybinding: c.keybinding,
        score: fuzzyScore(q, `${c.title} ${c.category} ${c.id}`),
        run: () => c.run(commandContext),
      }))
        .filter((r) => r.score > 0)
        .sort((a, b) => b.score - a.score)
        .map(({ key, primary, keybinding, run }) => ({ key, primary, keybinding, run }));
    }
    const q = query.trim();
    return state.files
      .map((f) => ({
        key: f.path,
        primary: f.path.split('/').pop() ?? f.path,
        secondary: f.path,
        score: fuzzyScore(q, f.path),
        run: () => void openFile(f.path),
      }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 50)
      .map(({ key, primary, secondary, run }) => ({ key, primary, secondary, run }));
  }, [mode, query, state.files, commandContext, openFile]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.children[index] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  if (!mode) return null;

  const close = () => dispatch({ type: 'palette', mode: null });

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndex((i) => Math.min(i + 1, rows.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const row = rows[index];
      if (row) {
        close();
        row.run();
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/40 pt-[8vh]"
      onMouseDown={close}
    >
      <div
        className="w-full max-w-[560px] overflow-hidden rounded-lg border border-[#3b4553] bg-[#222835] shadow-2xl shadow-black/60"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={mode === 'commands' ? 'Type a command…' : 'Search files by name…'}
          aria-label={mode === 'commands' ? 'Command palette' : 'Quick open file'}
          className="h-11 w-full border-b border-[#333c4a] bg-transparent px-4 text-[13px] text-slate-100 outline-none placeholder:text-slate-500"
        />
        <div ref={listRef} className="max-h-[46vh] overflow-y-auto py-1">
          {rows.length === 0 && (
            <p className="px-4 py-6 text-center text-[12px] text-slate-500">No matches.</p>
          )}
          {rows.map((row, i) => (
            <button
              key={row.key}
              onClick={() => {
                close();
                row.run();
              }}
              onMouseMove={() => setIndex(i)}
              className={
                i === index
                  ? 'flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-[12.5px] text-white'
                  : 'flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-[12.5px] text-slate-300'
              }
              style={i === index ? { backgroundColor: '#24406b' } : undefined}
            >
              <span className="min-w-0 flex-1 truncate">
                {row.primary}
                {row.secondary && (
                  <span className="ml-2 text-[11px] text-slate-500">{row.secondary}</span>
                )}
              </span>
              {row.keybinding && (
                <span className="shrink-0 text-[11px] text-slate-400">
                  {formatKeybinding(row.keybinding)}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
