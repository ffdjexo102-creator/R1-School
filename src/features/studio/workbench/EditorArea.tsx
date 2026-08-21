'use client';

/**
 * R1 Studio — editor area.
 *
 * Tab strip (dirty dots, pinning, close buttons, middle-click close),
 * breadcrumbs, and the CSP-safe code editor surface. The editor reports
 * caret position for the status bar; Save is delegated upward through the
 * workbench store. Search commands drive the editor through an imperative
 * ref (open find / step matches / reveal a specific match).
 */

import React, { useCallback, useEffect, useRef } from 'react';
import {
  CodeEditor,
  type CodeEditorHandle,
} from '@/features/studio/editor/CodeEditor';
import { useWorkbench, isDirty } from './store';
import { languageFromPath } from '@/features/studio/storage/path-utils';
import { Pin, X } from 'lucide-react';

export function EditorArea() {
  const { state, dispatch, updateContent, saveFile, requestCloseTab, setTabEditorState } =
    useWorkbench();
  const activeTab = state.tabs.find((t) => t.path === state.activePath) ?? null;
  const editorRef = useRef<CodeEditorHandle>(null);

  const handleSave = useCallback(() => {
    if (state.activePath) void saveFile(state.activePath);
  }, [saveFile, state.activePath]);

  // Command-system bridge: search commands steer the active editor.
  useEffect(() => {
    const onFind = () => editorRef.current?.openFind();
    const onStep = (e: Event) =>
      editorRef.current?.findStep((e as CustomEvent<number>).detail ?? 1);
    const onGoToMatch = (e: Event) =>
      editorRef.current?.revealMatch(
        (e as CustomEvent<{ line: number; column: number; length: number }>).detail
      );
    window.addEventListener('studio:find-in-file', onFind as EventListener);
    window.addEventListener('studio:find-step', onStep as EventListener);
    window.addEventListener('studio:goto-match', onGoToMatch as EventListener);
    return () => {
      window.removeEventListener('studio:find-in-file', onFind as EventListener);
      window.removeEventListener('studio:find-step', onStep as EventListener);
      window.removeEventListener('studio:goto-match', onGoToMatch as EventListener);
    };
  }, []);

  const handleCaret = useCallback(
    (snapshot: { line: number; column: number; scrollTop: number }) => {
      if (!activeTab) return;
      setTabEditorState(activeTab.path, snapshot);
      dispatch({ type: 'cursor', position: { line: snapshot.line, column: snapshot.column } });
    },
    [activeTab, setTabEditorState, dispatch]
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#11151d]">
      {/* Tab strip */}
      <div className="flex h-[36px] shrink-0 items-stretch overflow-x-auto border-b border-[#242b36] bg-[#161b24]">
        {state.tabs.map((tab) => {
          const active = tab.path === state.activePath;
          const dirty = isDirty(tab);
          return (
            <div
              key={tab.path}
              role="tab"
              aria-selected={active}
              tabIndex={0}
              onClick={() => dispatch({ type: 'active-tab', path: tab.path })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') dispatch({ type: 'active-tab', path: tab.path });
              }}
              onMouseDown={(e) => {
                if (e.button === 1) requestCloseTab(tab.path);
              }}
              onDoubleClick={() =>
                dispatch({ type: 'tab-pinned', path: tab.path, pinned: !tab.pinned })
              }
              title={tab.pinned ? 'Double-click to unpin' : 'Double-click to pin'}
              className={
                active
                  ? 'group flex max-w-[220px] cursor-pointer items-center gap-2 border-r border-[#242b36] border-t-2 border-t-blue-500 bg-[#11151d] px-3 text-slate-100'
                  : 'group flex max-w-[220px] cursor-pointer items-center gap-2 border-r border-[#242b36] border-t-2 border-t-transparent px-3 text-slate-400 hover:bg-[#1a2029] hover:text-slate-200'
              }
            >
              <span className="truncate text-[12px]">{tab.path.split('/').pop()}</span>
              {tab.pinned && <Pin className="h-3 w-3 shrink-0 text-slate-500" />}
              {dirty ? (
                <span className="h-2 w-2 shrink-0 rounded-full bg-slate-300" title="Unsaved changes" />
              ) : (
                <button
                  aria-label={`Close ${tab.path}`}
                  title="Close"
                  onClick={(e) => {
                    e.stopPropagation();
                    requestCloseTab(tab.path);
                  }}
                  className="rounded p-0.5 text-slate-500 opacity-0 hover:bg-[#2a313d] hover:text-slate-200 group-hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Breadcrumbs */}
      {activeTab && (
        <div className="flex h-[26px] shrink-0 items-center gap-1.5 overflow-hidden border-b border-[#1d2330] bg-[#11151d] px-4 text-[11px] text-slate-500">
          {activeTab.path.split('/').map((seg, i, arr) => (
            <React.Fragment key={i}>
              {i > 0 && <span className="text-slate-600">›</span>}
              <span className={i === arr.length - 1 ? 'text-slate-400' : ''}>{seg}</span>
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Surface */}
      {activeTab ? (
        <div className="min-h-0 flex-1">
          {activeTab.loading ? (
            <div className="p-6 text-[12px] text-slate-500">Loading {activeTab.path}…</div>
          ) : (
            <CodeEditor
              key={activeTab.path}
              ref={editorRef}
              path={activeTab.path}
              value={activeTab.content}
              onChange={(next) => updateContent(activeTab.path, next)}
              onSave={handleSave}
              onCaret={handleCaret}
              restoreCaret={
                state.tabEditors[activeTab.path]
                  ? {
                      line: state.tabEditors[activeTab.path].cursorLine,
                      column: state.tabEditors[activeTab.path].cursorColumn,
                      scrollTop: state.tabEditors[activeTab.path].scrollTop,
                    }
                  : null
              }
            />
          )}
        </div>
      ) : (
        <EditorWelcome />
      )}
    </div>
  );
}

function EditorWelcome() {
  const { state } = useWorkbench();
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center">
      <div className="max-w-sm space-y-2 text-center">
        <div className="mx-auto mb-3 h-10 w-10 rounded-lg bg-blue-500/90" />
        <h2 className="text-[15px] font-semibold text-slate-200">R1 Studio</h2>
        <p className="text-[12px] leading-relaxed text-slate-500">
          {state.project
            ? 'Open a file from the Explorer, or press Ctrl+P to jump to any file.'
            : 'Create a project to start building — File → New Project…'}
        </p>
      </div>
    </div>
  );
}

/** Caret reporter — deprecated shim kept out: caret flows through CodeEditor.onCaret. */
export type { CaretSnapshot } from '@/features/studio/editor/CodeEditor';

/** Language label for the status bar. */
export function languageLabel(path: string | null): string {
  if (!path) return '—';
  const lang = languageFromPath(path);
  switch (lang) {
    case 'javascript':
      return 'JavaScript';
    case 'typescript':
      return 'TypeScript';
    case 'html':
      return 'HTML';
    case 'css':
      return 'CSS';
    case 'json':
      return 'JSON';
    case 'markdown':
      return 'Markdown';
    default:
      return 'Plain Text';
  }
}
