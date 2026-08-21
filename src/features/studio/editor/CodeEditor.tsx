'use client';

/**
 * R1 Studio â€” code editor surface.
 *
 * A layered editing surface: a syntax-highlighted <pre> rendered behind a
 * transparent <textarea> that owns the caret. This keeps native text-editing
 * behavior (IME, selection, undo) while providing IDE-grade visuals without
 * Monaco/CodeMirror (which are incompatible with R1 University's CSP).
 *
 * Editing behaviors: Tab/Shift+Tab indent, auto-indent on Enter,
 * bracket/quote auto-close with skip-over, current-line highlight,
 * in-file find (Ctrl/Cmd+F), Save (Ctrl/Cmd+S delegated to onSave).
 */

import React, {
  forwardRef,
  useCallback,
  useDeferredValue,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { highlightDocument } from '@/features/studio/editor/highlight';
import { languageFromPath } from '@/features/studio/storage/path-utils';

export interface CaretSnapshot {
  line: number;
  column: number;
  scrollTop: number;
}

/** Imperative API for the command/search systems (typed, no global DOM queries). */
export interface CodeEditorHandle {
  openFind(): void;
  /** Step through in-file matches; dir = +1 next, −1 previous. */
  findStep(dir: number): void;
  /** Select and reveal an absolute match (1-based line/column). */
  revealMatch(match: { line: number; column: number; length: number }): void;
}

interface CodeEditorProps {
  path: string;
  value: string;
  onChange: (next: string) => void;
  onSave: () => void;
  readOnly?: boolean;
  /** Reported on caret moves so the workbench can persist per-tab positions. */
  onCaret?: (snapshot: CaretSnapshot) => void;
  /** Restored once per path when the tab first renders. */
  restoreCaret?: CaretSnapshot | null;
}

const INDENT = '  ';

interface AutoClosePair {
  open: string;
  close: string;
}

const PAIRS: AutoClosePair[] = [
  { open: '{', close: '}' },
  { open: '[', close: ']' },
  { open: '(', close: ')' },
  { open: '"', close: '"' },
  { open: "'", close: "'" },
  { open: '`', close: '`' },
];

export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(function CodeEditor(
  { path, value, onChange, onSave, readOnly = false, onCaret, restoreCaret },
  ref
) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const [caretLine, setCaretLine] = useState(restoreCaret?.line ?? 1);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findIndex, setFindIndex] = useState(0);
  /** Tracks which path the caret snapshot belongs to (restores once per file). */
  const restoredForRef = useRef<string | null>(null);

  const language = languageFromPath(path);
  const deferredValue = useDeferredValue(value);
  const highlighted = useMemo(() => highlightDocument(deferredValue, language), [deferredValue, language]);
  const lineCount = useMemo(() => value.split('\n').length, [value]);

  // â”€â”€ Scroll sync â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const syncScroll = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
    }
    if (gutterRef.current) {
      gutterRef.current.style.transform = `translateY(${-ta.scrollTop}px)`;
    }
  }, []);

  // â”€â”€ Caret tracking â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const updateCaretLine = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    const upto = ta.value.slice(0, ta.selectionStart).split('\n');
    const line = upto.length;
    const column = (upto[upto.length - 1]?.length ?? 0) + 1;
    setCaretLine(line);
    onCaret?.({ line, column, scrollTop: ta.scrollTop });
  }, [onCaret]);

  // Restore the persisted caret/scroll once per opened file.
  useEffect(() => {
    if (restoredForRef.current === path) return;
    restoredForRef.current = path;
    const ta = textareaRef.current;
    if (!ta || !restoreCaret) return;
    const lines = ta.value.split('\n');
    const targetLine = Math.min(Math.max(1, restoreCaret.line), lines.length);
    let pos = 0;
    for (let i = 0; i < targetLine - 1; i += 1) pos += lines[i].length + 1;
    pos += Math.min(restoreCaret.column - 1, lines[targetLine - 1]?.length ?? 0);
    ta.scrollTop = restoreCaret.scrollTop ?? 0;
    syncScroll();
    ta.setSelectionRange(pos, pos);
    setCaretLine(targetLine);
  }, [path, restoreCaret, syncScroll]);

  useEffect(() => {
    updateCaretLine();
  }, [value, updateCaretLine]);

  // â”€â”€ Editing helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const applyEdit = useCallback(
    (nextValue: string, caret: number) => {
      onChange(nextValue);
      requestAnimationFrame(() => {
        const ta = textareaRef.current;
        if (!ta) return;
        ta.selectionStart = caret;
        ta.selectionEnd = caret;
        updateCaretLine();
      });
    },
    [onChange, updateCaretLine]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      const ta = e.currentTarget;

      // Save â€” works while typing (delegated to the shell).
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        onSave();
        return;
      }
      // In-file find.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindOpen(true);
        return;
      }

      if (readOnly) return;

      // Tab / Shift+Tab indent.
      if (e.key === 'Tab') {
        e.preventDefault();
        const { selectionStart, selectionEnd } = ta;
        if (selectionStart !== selectionEnd) {
          const lineStart = ta.value.lastIndexOf('\n', selectionStart - 1) + 1;
          const block = ta.value.slice(lineStart, selectionEnd);
          const shifted = e.shiftKey
            ? block.replace(/^ {1,2}/gm, '')
            : block.replace(/^/gm, INDENT);
          applyEdit(
            ta.value.slice(0, lineStart) + shifted + ta.value.slice(selectionEnd),
            lineStart + shifted.length
          );
        } else if (e.shiftKey) {
          const lineStart = ta.value.lastIndexOf('\n', selectionStart - 1) + 1;
          if (ta.value.slice(lineStart, lineStart + 2) === INDENT) {
            applyEdit(ta.value.slice(0, lineStart) + ta.value.slice(lineStart + 2), Math.max(lineStart, selectionStart - 2));
          }
        } else {
          applyEdit(ta.value.slice(0, selectionStart) + INDENT + ta.value.slice(selectionEnd), selectionStart + INDENT.length);
        }
        return;
      }

      // Auto-indent on Enter.
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        const { selectionStart, selectionEnd } = ta;
        const lineStart = ta.value.lastIndexOf('\n', selectionStart - 1) + 1;
        const currentLine = ta.value.slice(lineStart, selectionStart);
        const baseIndent = /^[ \t]*/.exec(currentLine)?.[0] ?? '';
        const opensBlock = /[{[(:]\s*$|<$/.test(currentLine.trimEnd());
        const indent = baseIndent + (opensBlock ? INDENT : '');
        const insert = `\n${indent}`;
        applyEdit(
          ta.value.slice(0, selectionStart) + insert + ta.value.slice(selectionEnd),
          selectionStart + insert.length
        );
        return;
      }

      // Bracket / quote auto-close.
      const pair = PAIRS.find((p) => p.open === e.key);
      if (pair && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const { selectionStart, selectionEnd } = ta;
        const nextChar = ta.value[selectionStart];
        // Quote skip-over: typing the closing quote right before an identical char.
        if (
          selectionStart === selectionEnd &&
          (pair.open === '"' || pair.open === "'" || pair.open === '`') &&
          nextChar === pair.open &&
          e.key === nextChar
        ) {
          e.preventDefault();
          applyEdit(ta.value, selectionStart + 1);
          return;
        }
        e.preventDefault();
        const selected = ta.value.slice(selectionStart, selectionEnd);
        const insert = `${pair.open}${selected}${pair.close}`;
        applyEdit(
          ta.value.slice(0, selectionStart) + insert + ta.value.slice(selectionEnd),
          selectionStart + 1 + selected.length
        );
        return;
      }

      // Skip over an auto-closed bracket.
      if ([']', ')', '}'].includes(e.key)) {
        const { selectionStart, selectionEnd } = ta;
        if (selectionStart === selectionEnd && ta.value[selectionStart] === e.key) {
          e.preventDefault();
          applyEdit(ta.value, selectionStart + 1);
        }
      }
    },
    [applyEdit, onSave, readOnly]
  );

  // â”€â”€ Find â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const findMatches = useMemo(() => {
    if (!findQuery) return [] as number[];
    const positions: number[] = [];
    const lower = value.toLowerCase();
    const needle = findQuery.toLowerCase();
    let idx = lower.indexOf(needle);
    while (idx !== -1 && positions.length < 2000) {
      positions.push(idx);
      idx = lower.indexOf(needle, idx + Math.max(needle.length, 1));
    }
    return positions;
  }, [value, findQuery]);

  const gotoMatch = useCallback(
    (index: number) => {
      if (findMatches.length === 0) return;
      const wrapped = ((index % findMatches.length) + findMatches.length) % findMatches.length;
      setFindIndex(wrapped);
      const pos = findMatches[wrapped];
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(pos, pos + findQuery.length);
      // Scroll the match into view (approximate line scroll).
      const line = ta.value.slice(0, pos).split('\n').length;
      ta.scrollTop = Math.max(0, (line - 6) * 20);
      syncScroll();
    },
    [findMatches, findQuery.length, syncScroll]
  );

  // Keep the latest stepper available to the imperative handle.
  const gotoMatchRef = useRef(gotoMatch);
  gotoMatchRef.current = gotoMatch;

  // Reveal an absolute match (from workspace search) and select it.
  const revealMatchImpl = useCallback(
    (match: { line: number; column: number; length: number }) => {
      const ta = textareaRef.current;
      if (!ta) return;
      const lines = ta.value.split('\n');
      const line = Math.min(Math.max(1, match.line), lines.length);
      let pos = 0;
      for (let i = 0; i < line - 1; i += 1) pos += lines[i].length + 1;
      const lineLength = lines[line - 1]?.length ?? 0;
      const colOffset = Math.max(0, (match.column ?? 1) - 1);
      pos += Math.min(colOffset, lineLength);
      const end = pos + Math.max(0, Math.min(match.length ?? 0, lineLength - colOffset));
      ta.focus();
      ta.setSelectionRange(pos, end);
      ta.scrollTop = Math.max(0, (line - 6) * 20);
      syncScroll();
    },
    [syncScroll]
  );

  // Imperative handle — search commands drive the editor through this.
  useImperativeHandle(
    ref,
    () => ({
      openFind() {
        setFindOpen(true);
        requestAnimationFrame(() => findInputRef.current?.focus());
      },
      findStep(dir: number) {
        gotoMatchRef.current(findIndexRef.current + dir);
      },
      revealMatch(match) {
        revealMatchImpl(match);
      },
    }),
    [revealMatchImpl]
  );

  const findInputRef = useRef<HTMLInputElement>(null);
  const findIndexRef = useRef(findIndex);
  findIndexRef.current = findIndex;

  const matchCountLabel =
    findQuery.length === 0
      ? ''
      : findMatches.length === 0
        ? 'No results'
        : `${Math.min(findIndex + 1, findMatches.length)} of ${findMatches.length}`;

  return (
    <div className="studio-code-editor relative flex h-full min-h-0 flex-col bg-white dark:bg-[#0b1120]">
      {/* Find bar */}
      {findOpen && (
        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900/70">
          <input
            autoFocus
            value={findQuery}
            onChange={(e) => {
              setFindQuery(e.target.value);
              setFindIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                gotoMatch(e.shiftKey ? findIndex - 1 : findIndex + 1);
              }
              if (e.key === 'Escape') setFindOpen(false);
            }}
            placeholder="Find in fileâ€¦"
            className="h-7 w-56 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          />
          <span className="text-xs text-slate-500 dark:text-slate-400">{matchCountLabel}</span>
          <button
            onClick={() => gotoMatch(findIndex - 1)}
            className="rounded px-1.5 py-0.5 text-xs text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
            aria-label="Previous match"
          >
            â†‘
          </button>
          <button
            onClick={() => gotoMatch(findIndex + 1)}
            className="rounded px-1.5 py-0.5 text-xs text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
            aria-label="Next match"
          >
            â†“
          </button>
          <button
            onClick={() => setFindOpen(false)}
            className="ml-auto rounded px-1.5 py-0.5 text-xs text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
            aria-label="Close find"
          >
            âœ•
          </button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        {/* Gutter */}
        <div className="relative w-12 shrink-0 overflow-hidden border-r border-slate-100 bg-slate-50/60 dark:border-slate-800/60 dark:bg-[#0d1526]">
          <div ref={gutterRef} className="absolute inset-x-0 top-0 will-change-transform">
            {Array.from({ length: lineCount }, (_, i) => (
              <div
                key={i}
                className={
                  i + 1 === caretLine
                    ? 'pr-2 text-right font-mono text-[13px] leading-5 text-blue-600 dark:text-blue-400'
                    : 'pr-2 text-right font-mono text-[13px] leading-5 text-slate-300 dark:text-slate-600'
                }
              >
                {i + 1}
              </div>
            ))}
          </div>
        </div>

        {/* Code surface */}
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <pre
            aria-hidden
            ref={preRef}
            className="pointer-events-none absolute inset-x-0 top-0 z-0 m-0 whitespace-pre p-0 pl-3 font-mono text-[13px] leading-5 will-change-transform"
            dangerouslySetInnerHTML={{ __html: highlighted }}
          />
          <textarea
            ref={textareaRef}
            value={value}
            readOnly={readOnly}
            spellCheck={false}
            wrap="off"
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onScroll={() => {
              syncScroll();
              updateCaretLine();
            }}
            onClick={updateCaretLine}
            onKeyUp={updateCaretLine}
            className="absolute inset-0 z-10 h-full w-full resize-none whitespace-pre bg-transparent p-0 pl-3 font-mono text-[13px] leading-5 text-transparent caret-blue-600 outline-none dark:caret-blue-400"
            aria-label={`Editing ${path}`}
          />
        </div>
      </div>
    </div>
  );
});
