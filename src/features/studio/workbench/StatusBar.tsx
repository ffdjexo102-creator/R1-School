'use client';

/**
 * R1 Studio — status bar.
 *
 * Compact, dense, informative: project, save state, cursor position,
 * language. Click targets open the relevant surface (problems → panel,
 * cursor → go-to-line).
 */

import React from 'react';
import { useWorkbench } from './store';
import { languageLabel } from './EditorArea';

export function StatusBar() {
  const { state, dispatch } = useWorkbench();
  if (!state.statusbarVisible) return null;

  const dirtyCount = state.tabs.filter((t) => t.content !== t.savedContent).length;

  return (
    <footer className="flex h-[24px] shrink-0 items-center gap-3 border-t border-[#2b3240] bg-[#1a2029] px-3 text-[11px] text-slate-400">
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-2 w-2 rounded-full bg-blue-500" aria-hidden />
        {state.project ? state.project.name : 'No project'}
      </span>

      {dirtyCount > 0 && (
        <button
          onClick={() => void 0}
          title={`${dirtyCount} unsaved file${dirtyCount === 1 ? '' : 's'} — Ctrl+S to save`}
          className="text-slate-300"
        >
          ● {dirtyCount} unsaved
        </button>
      )}

      <div className="ml-auto flex items-center gap-3">
        <button
          title="Go to line"
          onClick={() => dispatch({ type: 'dialog', dialog: { kind: 'go-to-line' } })}
          className="hover:text-slate-200"
        >
          Ln {state.cursor.line}, Col {state.cursor.column}
        </button>
        <span>{languageLabel(state.activePath)}</span>
        <span>UTF-8</span>
      </div>
    </footer>
  );
}
