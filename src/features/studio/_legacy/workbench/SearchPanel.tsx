'use client';

/**
 * R1 Studio — workspace search & replace panel.
 *
 * Restrained IDE styling: flat inputs, thin borders, no decoration.
 * Results are grouped by file, expandable, with bounded rendering
 * (collapsed groups render only their header).
 */

import React, { useCallback, useMemo } from 'react';
import {
  ChevronDown,
  ChevronRight,
  CaseSensitive,
  WholeWord,
  Regex,
  ReplaceAll as ReplaceAllIcon,
  X,
  Loader2,
} from 'lucide-react';
import { useWorkbench } from './store';
import { extOf } from '@/features/studio/storage/path-utils';

/** Render preview text with the matched span highlighted. */
function HighlightedPreview({
  preview,
  start,
  length,
}: {
  preview: string;
  start: number;
  length: number;
}) {
  if (start < 0 || start >= preview.length || length <= 0) {
    return <span className="text-slate-400">{preview}</span>;
  }
  return (
    <span className="text-slate-400">
      {preview.slice(0, start)}
      <mark className="rounded-[2px] bg-amber-400/40 px-0 text-slate-100">
        {preview.slice(start, start + length)}
      </mark>
      {preview.slice(start + length)}
    </span>
  );
}

export function SearchPanel() {
  const {
    state,
    dispatch,
    runSearch,
    clearSearch,
    replaceMatchAt,
    replaceAll,
    openFile,
  } = useWorkbench();

  const totalFiles = state.searchResults.length;

  const submit = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault();
      void runSearch();
    },
    [runSearch]
  );

  const openMatch = useCallback(
    (path: string, match: { line: number; column: number; length: number }) => {
      // Open (or focus) the tab first, then reveal once the editor is mounted.
      void openFile(path).then(() => {
        requestAnimationFrame(() => {
          window.dispatchEvent(
            new CustomEvent('studio:goto-match', {
              detail: { line: match.line, column: match.column, length: match.length },
            })
          );
        });
      });
    },
    [openFile]
  );

  const toggleRow = useMemo(
    () =>
      function ToggleIcon({ open }: { open: boolean }) {
        return open ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
        );
      },
    []
  );

  if (!state.project) {
    return (
      <div className="p-4 text-[12px] leading-relaxed text-slate-400">Open a project to search.</div>
    );
  }

  const optionButton = (
    active: boolean,
    label: string,
    title: string,
    onClick: () => void,
    Icon: React.ComponentType<{ className?: string }>
  ) => (
    <button
      key={label}
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onClick={onClick}
      className={
        active
          ? 'rounded bg-blue-500/25 px-1.5 py-1 text-slate-100'
          : 'rounded px-1.5 py-1 text-slate-500 hover:bg-[#2a313d] hover:text-slate-300'
      }
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[35px] shrink-0 items-center justify-between border-b border-[#242b36] px-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Search</span>
        {state.searchResults.length > 0 && (
          <button
            title="Clear results"
            aria-label="Clear search results"
            onClick={() => clearSearch()}
            className="rounded p-1 text-slate-500 hover:bg-[#2a313d] hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <form onSubmit={submit} className="space-y-2 px-3 pt-3">
        {/* Query row */}
        <div className="flex items-center gap-1 rounded-md border border-[#333c4a] bg-[#161b24] px-2 focus-within:border-blue-500">
          <input
            data-testid="studio-search-input"
            value={state.searchQuery}
            onChange={(e) => dispatch({ type: 'search-query', query: e.target.value })}
            placeholder="Search"
            aria-label="Search in workspace"
            className="h-8 min-w-0 flex-1 bg-transparent text-[12px] text-slate-100 outline-none placeholder:text-slate-600"
          />
          {optionButton(
            state.searchOptions.caseSensitive,
            'case',
            'Match case',
            () => dispatch({ type: 'search-option', option: { caseSensitive: !state.searchOptions.caseSensitive } }),
            CaseSensitive
          )}
          {optionButton(
            state.searchOptions.wholeWord,
            'word',
            'Match whole word',
            () => dispatch({ type: 'search-option', option: { wholeWord: !state.searchOptions.wholeWord } }),
            WholeWord
          )}
          {optionButton(
            state.searchOptions.regex,
            'regex',
            'Use regular expression',
            () => dispatch({ type: 'search-option', option: { regex: !state.searchOptions.regex } }),
            Regex
          )}
        </div>

        {/* Replace row */}
        <div className="flex items-center gap-1 rounded-md border border-[#333c4a] bg-[#161b24] pl-2 pr-1 focus-within:border-blue-500">
          <input
            data-testid="studio-replace-input"
            value={state.searchReplacement}
            onChange={(e) => dispatch({ type: 'search-replacement', replacement: e.target.value })}
            placeholder="Replace"
            aria-label="Replacement"
            className="h-8 min-w-0 flex-1 bg-transparent text-[12px] text-slate-100 outline-none placeholder:text-slate-600"
          />
          <button
            type="button"
            title="Replace all matches in the workspace"
            aria-label="Replace all"
            disabled={state.searchTotalMatches === 0}
            onClick={() => void replaceAll()}
            className="rounded p-1 text-slate-400 hover:bg-[#2a313d] hover:text-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ReplaceAllIcon className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Count / status line */}
        <div className="flex h-5 items-center justify-between text-[11px] text-slate-500">
          <span role="status">
            {state.searching
              ? 'Searching…'
              : state.searchError
                ? state.searchError
                : state.searchQuery.trim() === ''
                  ? ''
                  : `${state.searchTotalMatches} match${state.searchTotalMatches === 1 ? '' : 'es'} in ${totalFiles} file${totalFiles === 1 ? '' : 's'}`}
          </span>
          {state.searching && <Loader2 className="h-3 w-3 animate-spin" />}
        </div>
      </form>

      {/* Results */}
      <div className="min-h-0 flex-1 overflow-y-auto pb-2" role="listbox" aria-label="Search results">
        {state.searchResults.map((group) => {
          const expanded = state.expandedResultFiles[group.path] ?? false;
          const fileName = group.path.split('/').pop();
          const Icon = iconForName(fileName ?? '');
          const Toggle = toggleRow;
          return (
            <div key={group.path}>
              {/* File group header */}
              <button
                role="option"
                aria-expanded={expanded}
                onClick={() => dispatch({ type: 'search-toggle-file-expanded', path: group.path })}
                className="flex w-full items-center gap-1 px-2 py-1 text-left hover:bg-[#2a313d]"
              >
                <Toggle open={expanded} />
                <Icon className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                <span className="truncate text-[12px] text-slate-200">{fileName}</span>
                <span className="ml-auto rounded-full bg-[#2a313d] px-1.5 text-[10px] text-slate-400">
                  {group.matches.length}
                </span>
              </button>

              {/* Matches (rendered only while expanded — keeps DOM small) */}
              {expanded &&
                group.matches.map((match, i) => (
                  <div
                    key={`${group.path}:${match.line}:${match.column}:${i}`}
                    className="group/ml flex items-center gap-1 py-[2px] pl-7 pr-2 hover:bg-[#242b36]"
                  >
                    <button
                      role="option"
                      aria-label={`Open ${group.path} at line ${match.line}`}
                      title={`${group.path}:${match.line}:${match.column}`}
                      onClick={() => openMatch(group.path, match)}
                      className="min-w-0 flex-1 truncate whitespace-pre text-left font-mono text-[11.5px]"
                    >
                      <span className="mr-2 select-none text-slate-600">{match.line}</span>
                      <HighlightedPreview
                        preview={match.preview}
                        start={match.previewStart}
                        length={match.length}
                      />
                    </button>
                    <button
                      title="Replace this occurrence"
                      aria-label={`Replace this occurrence in ${group.path} at line ${match.line}`}
                      onClick={() => void replaceMatchAt(group.path, match)}
                      disabled={state.searchReplacement === ''}
                      className="rounded p-0.5 text-slate-500 opacity-0 hover:bg-[#333c4a] hover:text-slate-200 disabled:opacity-0 group-hover/ml:opacity-100"
                    >
                      <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.4">
                        <path d="M11 2l3 3-8 8H3v-3z" />
                      </svg>
                    </button>
                  </div>
                ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function iconForName(name: string): React.ComponentType<{ className?: string }> {
  switch (extOf(name)) {
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'ts':
    case 'tsx':
      return FileCodeIcon;
    case 'json':
      return FileJsonIcon;
    default:
      return FileTextIcon;
  }
}

function FileCodeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M9 1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5z" />
      <path d="M6.5 8 5 9.5 6.5 11M9.5 8 11 9.5 9.5 11" />
    </svg>
  );
}
function FileJsonIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M9 1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5z" />
      <path d="M6.5 6.5c-.8 0-.8 3-1.8 3 1 0 1 3 1.8 3M9.5 6.5c.8 0 .8 3 1.8 3-1 0-1 3-1.8 3" />
    </svg>
  );
}
function FileTextIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M9 1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5z" />
      <path d="M5.5 8h5M5.5 10.5h5" />
    </svg>
  );
}
