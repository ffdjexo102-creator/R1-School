// â”€â”€â”€ R1 Presentation Studio: Coding Mode code editor â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// A real CodeMirror 6 instance, not a styled textarea. It gives the IDE
// syntax highlighting, bracket matching, indentation, multi-cursor, a find and
// replace panel, completion and a per-file undo stack.
//
// What it deliberately does NOT do: evaluate anything. CodeMirror parses source
// for display only. Slide behaviour still runs exclusively in the sandboxed Run
// preview, never in the editor origin.
//
// The editor is uncontrolled after mount: keystrokes never round-trip through
// React state (which would re-render the whole Studio per character). Parent
// value changes are pushed in as document transactions, and only when they
// actually differ from what is on screen.

'use client';

import React, { useEffect, useRef } from 'react';
import { basicSetup } from 'codemirror';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap, placeholder as cmPlaceholder, drawSelection, highlightActiveLine, highlightActiveLineGutter, lineNumbers } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { openSearchPanel } from '@codemirror/search';
import { lintGutter, setDiagnostics, type Diagnostic as CmDiagnostic } from '@codemirror/lint';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { sourceFileLanguage, type SourceFile } from '@/lib/presentations/diagnostics';
import type { SourceDiagnostic } from '@/lib/presentations/diagnostics';

export interface CursorPosition {
  line: number;
  column: number;
  selected: number;
}

export interface CodeEditorHandle {
  focus: () => void;
  /** Opens CodeMirror's own find panel, optionally with the replace row. */
  search: (replace: boolean) => void;
}

export interface CodeEditorProps {
  file: SourceFile;
  value: string;
  onChange: (value: string) => void;
  /** Diagnostics for this file only; imprecise ones are listed but not marked. */
  diagnostics: SourceDiagnostic[];
  onCursorChange?: (pos: CursorPosition) => void;
  /** Called when the user asks the editor to reveal a diagnostic. */
  revealRequest?: { line: number; column: number; nonce: number } | null;
  placeholder?: string;
  ariaLabel: string;
  /** Receives imperative hooks so the workspace can open find/replace. */
  handleRef?: React.MutableRefObject<CodeEditorHandle | null>;
}

function extensionFor(file: SourceFile): Extension {
  switch (file) {
    case 'html':
      return html();
    case 'css':
      return css();
    default:
      return javascript();
  }
}

const EDITOR_THEME = EditorView.theme({
  '&': {
    fontSize: '12.5px',
    backgroundColor: 'transparent',
    color: 'inherit',
    height: '100%',
  },
  '.cm-scroller': {
    fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)',
    lineHeight: '1.6',
    overflow: 'auto',
  },
  '.cm-content': { padding: '8px 0 40vh 0', caretColor: 'currentColor' },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    border: 'none',
    borderRight: '1px solid rgb(229 229 229)',
    color: 'rgb(161 161 170)',
  },
  '.cm-activeLine': { backgroundColor: 'rgb(245 245 245)' },
  '.cm-activeLineGutter': { backgroundColor: 'rgb(245 245 245)', color: 'inherit' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
    backgroundColor: 'rgb(219 234 254)',
  },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'rgb(24 24 27)', borderLeftWidth: '2px' },
  '.cm-tooltip': {
    border: '1px solid rgb(229 229 229)',
    borderRadius: '5px',
    backgroundColor: 'rgb(255 255 255)',
    color: 'rgb(24 24 27)',
    fontSize: '11px',
  },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'rgb(219 234 254)' },
  '.cm-panels': {
    backgroundColor: 'rgb(250 250 250)',
    color: 'rgb(24 24 27)',
    border: 'none',
    borderBottom: '1px solid rgb(229 229 229)',
  },
  '.cm-panel input, .cm-panel button': {
    fontFamily: 'inherit',
    fontSize: '11px',
    border: '1px solid rgb(212 212 212)',
    borderRadius: '4px',
    padding: '2px 6px',
    background: 'white',
    color: 'inherit',
  },
  '.cm-searchMatch': { backgroundColor: 'rgb(254 249 195)' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'rgb(253 230 138)' },
  '.cm-lintRange-error': { backgroundImage: 'none', borderBottom: '1px dotted rgb(220 38 38)' },
  '.cm-lintRange-warning': { backgroundImage: 'none', borderBottom: '1px dotted rgb(217 119 6)' },
  '.cm-lint-marker': { color: 'rgb(220 38 38)' },
  '.cm-lint-marker-warning': { color: 'rgb(217 119 6)' },
  '.cm-placeholder': { color: 'rgb(161 161 170)', fontStyle: 'italic' },
}, { dark: false });

/** Dark-mode overrides. Paired with the light theme by `.dark` on <html>. */
const DARK_OVERRIDES = `
.dark .cm-editor .cm-gutters {
  border-right-color: rgb(38 38 38);
  color: rgb(113 113 122);
}
.dark .cm-editor .cm-activeLine { background-color: rgb(26 26 26); }
.dark .cm-editor .cm-activeLineGutter { background-color: rgb(26 26 26); }
.dark .cm-editor .cm-selectionBackground,
.dark .cm-editor.cm-focused .cm-selectionBackground { background-color: rgb(30 58 138); }
.dark .cm-editor .cm-cursor, .dark .cm-editor .cm-dropCursor { borderLeftColor: rgb(244 244 245); }
.dark .cm-editor .cm-tooltip { background-color: rgb(24 24 24); color: rgb(228 228 231); border-color: rgb(38 38 38); }
.dark .cm-editor .cm-tooltip-autocomplete ul li[aria-selected] { background-color: rgb(30 58 138); }
.dark .cm-editor .cm-panels { background-color: rgb(24 24 24); color: rgb(228 228 231); border-bottom-color: rgb(38 38 38); }
.dark .cm-editor .cm-panel input, .dark .cm-editor .cm-panel button {
  background: rgb(32 32 32); border-color: rgb(63 63 63); color: inherit;
}
.dark .cm-editor .cm-searchMatch { background-color: rgb(113 63 18); }
.dark .cm-editor .cm-lintRange-error { border-bottom-color: rgb(248 113 113); }
.dark .cm-editor .cm-lintRange-warning { border-bottom-color: rgb(251 191 36); }
.dark .cm-editor .cm-placeholder { color: rgb(113 113 122); }
`;

/** Installed once by the IDE workspace so dark overrides are document-wide. */
let stylesInstalled = false;
function installDarkStyles(): void {
  if (stylesInstalled || typeof document === 'undefined') return;
  const tag = document.createElement('style');
  tag.setAttribute('data-r1-ide', 'codemirror-dark');
  tag.textContent = DARK_OVERRIDES;
  document.head.appendChild(tag);
  stylesInstalled = true;
}

function toCmDiagnostics(text: string, list: SourceDiagnostic[]): CmDiagnostic[] {
  const lines = text.split('\n');
  const offsetOf = (line: number, column: number): number => {
    let offset = 0;
    for (let i = 0; i < line - 1 && i < lines.length; i += 1) offset += lines[i].length + 1;
    return Math.min(offset + Math.max(0, column - 1), text.length);
  };
  return list
    .filter((d) => d.precise)
    .map((d) => {
      const from = offsetOf(d.line, d.column);
      const to = Math.min(from + Math.max(1, d.message.length > 0 ? 1 : 0), text.length);
      return {
        from,
        to,
        severity: d.severity === 'error' ? ('error' as const) : ('warning' as const),
        message: d.message,
      };
    });
}

export function CodeEditor({
  file,
  value,
  onChange,
  diagnostics,
  onCursorChange,
  revealRequest,
  placeholder,
  ariaLabel,
  handleRef,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  // Latest callbacks, so the editor is never torn down just to refresh a closure.
  const changeRef = useRef(onChange);
  const cursorRef = useRef(onCursorChange);
  const langCompartment = useRef(new Compartment());
  const fileRef = useRef(file);

  changeRef.current = onChange;
  cursorRef.current = onCursorChange;

  useEffect(() => {
    installDarkStyles();
    const host = hostRef.current;
    if (!host) return;

    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          lineNumbers(),
          lintGutter(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          drawSelection(),
          EditorState.tabSize.of(2),
          EditorView.lineWrapping,
          langCompartment.current.of(extensionFor(fileRef.current)),
          cmPlaceholder(placeholder ?? ''),
          EDITOR_THEME,
          keymap.of([indentWithTab]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) changeRef.current(update.state.doc.toString());
            if (update.selectionSet || update.docChanged) {
              const head = update.state.selection.main.head;
              const line = update.state.doc.lineAt(head);
              cursorRef.current?.({
                line: line.number,
                column: head - line.from + 1,
                selected: Math.abs(update.state.selection.main.to - update.state.selection.main.from),
              });
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    if (handleRef) {
      handleRef.current = {
        focus: () => view.focus(),
        search: (replace: boolean) => {
          // CodeMirror's panel shows find and replace together, so both
          // shortcuts open it; replace just moves focus to the second field.
          openSearchPanel(view);
          if (replace) {
            requestAnimationFrame(() => {
              const field = view.dom.querySelector<HTMLInputElement>('input[name="replace"]');
              field?.focus();
              field?.select();
            });
          }
        },
      };
    }
    return () => {
      view.destroy();
      viewRef.current = null;
      if (handleRef) handleRef.current = null;
    };
    // Mount once. Every prop is funnelled through a ref or a compartment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Adopt an externally changed value without disturbing the cursor. Runs when
  // the slide switches, the AI commits, or Undo rewinds the document.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === value) return;
    view.dispatch({
      changes: { from: 0, to: current.length, insert: value },
      // Keep the caret sane: clamp it into the new document.
      selection: { anchor: Math.min(view.state.selection.main.anchor, value.length) },
    });
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: langCompartment.current.reconfigure(extensionFor(file)) });
  }, [file]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const text = view.state.doc.toString();
    view.dispatch(setDiagnostics(view.state, toCmDiagnostics(text, diagnostics)));
  }, [diagnostics]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !revealRequest) return;
    const lineNo = Math.max(1, Math.min(revealRequest.line, view.state.doc.lines));
    const line = view.state.doc.line(lineNo);
    const pos = Math.min(line.from + Math.max(0, revealRequest.column - 1), line.to);
    view.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: 'center' }),
    });
    view.focus();
  }, [revealRequest]);

  return (
    <div
      ref={hostRef}
      className="h-full min-h-0 w-full overflow-hidden [&_.cm-editor]:h-full [&_.cm-editor]:outline-none"
      role="group"
      aria-label={ariaLabel}
      data-testid={`ide-editor-${sourceFileLanguage(file)}`}
    />
  );
}

