// ─── R1 Presentation Studio: Coding Mode workspace ─────────────────────────────
// The IDE that replaces the old three-textarea HTML Mode. It mounts inside the
// existing `workspace-canvas` cell, so the Studio header, toolbar, save state
// and Present action stay exactly where they were, and the store is the same
// one slide mode uses.
//
// What is real here, and comes from the existing architecture:
//   • the three tabs are `slide.source.html/.css/.js` — one object, three views
//   • Apply dispatches `set_slide_source` with `expectedSourceVersion`
//   • the live preview uses `SlideSourceView` + `ElementView`, the real renderer
//   • the explorer is derived from the document on every render
//   • the status bar reports measured values only
// There is no second source of truth and no second write path.

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Braces,
  Check,
  ChevronRight,
  FileCode2,
  Play,
  Replace,
  Search,
  Square,
  Undo2,
  Redo2,
  RefreshCcw,
  WrapText,
} from 'lucide-react';
import { usePresentationStore } from '../store';
import { cn } from '@/lib/utils';
import { SOURCE_FILES, type SourceFile } from '@/lib/presentations/diagnostics';
import { ActivityBar, type ActivityView } from './ActivityBar';
import { BottomPanel, type BottomTab, type OutputLine } from './BottomPanel';
import { CodeEditor, type CodeEditorHandle, type CursorPosition } from './CodeEditor';
import { CommandPalette, type PaletteCommand, type PaletteMode } from './CommandPalette';
import { Explorer } from './ExplorerPanel';
import { PreviewPanel } from './PreviewPanel';
import { SearchPanel } from './SearchPanel';
import { Splitter } from './Splitter';
import { StatusBar, type SaveState } from './StatusBar';
import { CODING_SHORTCUTS, shouldHandleCodingKey, type CodingCommand } from './coding-shortcuts';
import { SOURCE_FILE_ORDER, useCodingSource } from './coding-buffer';

const TAB_SIZE = 2;
const PREVIEW_MIN = 220;
const PREVIEW_MAX = 720;
const SIDEBAR_MIN = 168;
const SIDEBAR_MAX = 360;
const PANEL_MIN = 120;
const PANEL_MAX = 560;

type PreviewPlacement = 'right' | 'bottom' | 'hidden';

export interface CodingWorkspaceProps {
  saveState: SaveState;
}

export function CodingWorkspace({ saveState }: CodingWorkspaceProps) {
  const { doc, selection, select, undo, redo, canUndo, canRedo } = usePresentationStore();

  const slide = useMemo(
    () => doc.slides.find((s) => s.id === selection.slideId) ?? doc.slides[0] ?? null,
    [doc.slides, selection.slideId],
  );
  const slideIndex = slide ? doc.slides.findIndex((s) => s.id === slide.id) : 0;

  const source = useCodingSource(slide?.id ?? null);

  // Unsaved buffer text by slide, so the search panel finds what the editor
  // shows — not the canonical text the author already rewrote.
  const searchDrafts = useMemo(() => {
    const map: Record<string, { html: string; css: string; js: string }> = {};
    for (const s of doc.slides) {
      const d = source.draftFor(s.id);
      if (d) map[s.id] = d;
    }
    return map;
  }, [doc.slides, source]);

  const [view, setView] = useState<ActivityView>('explorer');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(196);
  const [file, setFile] = useState<SourceFile>('html');
  const [cursor, setCursor] = useState<CursorPosition | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelHeight, setPanelHeight] = useState(210);
  const [panelTab, setPanelTab] = useState<BottomTab>('problems');
  const [previewPlacement, setPreviewPlacement] = useState<PreviewPlacement>('right');
  const [previewWidth, setPreviewWidth] = useState(300);
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<OutputLine[]>([]);
  const [palette, setPalette] = useState<{ open: boolean; mode: PaletteMode }>({
    open: false,
    mode: 'commands',
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [reveal, setReveal] = useState<{ line: number; column: number; nonce: number } | null>(null);

  const logSeq = useRef(0);
  const log = useCallback((text: string, tone: OutputLine['tone'] = 'info') => {
    logSeq.current += 1;
    const line: OutputLine = { id: logSeq.current, at: Date.now(), text, tone };
    setOutput((prev) => [...prev.slice(-199), line]);
  }, []);

  // The Run frame must never outlive its slide.
  useEffect(() => {
    setRunning(false);
  }, [slide?.id]);

  const openFile = useCallback(
    (slideId: string, next: SourceFile, line?: number, column?: number) => {
      if (slideId !== selection.slideId) select({ slideId, elementIds: [] });
      setFile(next);
      if (line !== undefined) setReveal({ line, column: column ?? 1, nonce: Date.now() });
    },
    [select, selection.slideId],
  );

  // Quick Open drives the editor through a DOM event, so the palette does not
  // need to reach into the workspace's state.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<{ slideId: string; file: SourceFile }>).detail;
      if (!detail) return;
      openFile(detail.slideId, detail.file);
    };
    window.addEventListener('r1-ide:open-file', onOpen);
    return () => window.removeEventListener('r1-ide:open-file', onOpen);
  }, [openFile]);

  const runDoc = useDebouncedRunDocument({
    running,
    slideId: slide?.id ?? null,
    html: slide ? source.text('html') : '',
    css: slide ? source.text('css') : '',
    js: slide ? source.text('js') : '',
    build: source.buildRunDocument,
  });

  const toggleRun = useCallback(() => {
    setRunning((was) => {
      const next = !was;
      if (next) {
        const built = slide ? source.buildRunDocument(slide.id) : null;
        if (!built) {
          log('Run refused — the current source has blocking problems.', 'error');
          return false;
        }
        log(`Run preview started in a sandboxed frame (slide ${slideIndex + 1}).`);
      } else {
        log('Run preview stopped.');
      }
      return next;
    });
  }, [log, slide, slideIndex, source]);

  const doApply = useCallback(() => {
    const outcome = source.apply();
    if (outcome.kind === 'applied') {
      log(`Applied slide source as revision ${outcome.version} (one undo step).`, 'success');
      for (const n of outcome.notes) log(`Sanitizer: ${n}`);
    } else if (outcome.kind === 'unchanged') {
      log(`No canonical change — still revision ${outcome.version}.`);
    } else if (outcome.kind === 'blocked') {
      log('Apply refused — fix the blocking problems first.', 'error');
      setPanelTab('problems');
      setPanelOpen(true);
    } else {
      log(
        `Apply refused — source is at revision ${outcome.live}, this buffer was based on ${outcome.expected}.`,
        'error',
      );
      setPanelTab('problems');
      setPanelOpen(true);
    }
  }, [log, source]);

  const doFormat = useCallback(() => {
    source.format();
    log('Formatted trailing whitespace and blank runs.');
  }, [log, source]);

  const stepFile = useCallback(
    (delta: number) => {
      const i = SOURCE_FILE_ORDER.indexOf(file);
      setFile(SOURCE_FILE_ORDER[(i + delta + SOURCE_FILE_ORDER.length) % SOURCE_FILE_ORDER.length]);
    },
    [file],
  );

  const stepSlide = useCallback(
    (delta: number) => {
      if (doc.slides.length === 0) return;
      const next = (slideIndex + delta + doc.slides.length) % doc.slides.length;
      select({ slideId: doc.slides[next].id, elementIds: [] });
    },
    [doc.slides, select, slideIndex],
  );

  const openPalette = useCallback((mode: PaletteMode) => setPalette({ open: true, mode }), []);

  // The agent is docked on the right by the Studio shell, in both modes. The
  // workspace asks for it over a DOM event, the same channel Quick Open uses,
  // so neither component has to own the other's state.
  const requestAgent = useCallback(() => {
    window.dispatchEvent(new CustomEvent('r1-ide:open-agent'));
  }, []);

  // CodeMirror owns find/replace; the workspace hands it a handle rather than
  // reimplementing a search box over the document.
  const editorRef = useRef<CodeEditorHandle | null>(null);
  const editorFind = useCallback(
    (replace: boolean) => editorRef.current?.search(replace),
    [],
  );

  const runCommand = useCallback(
    (id: CodingCommand) => {
      switch (id) {
        case 'quick-open':
          return openPalette('files');
        case 'palette':
          return openPalette('commands');
        case 'toggle-explorer':
          return setSidebarOpen((v) => !v);
        case 'toggle-panel':
          return setPanelOpen((v) => !v);
        case 'toggle-preview':
          return setPreviewPlacement((p) => (p === 'hidden' ? 'right' : 'hidden'));
        case 'run-apply':
          return toggleRun();
        case 'find':
          return editorFind(false);
        case 'replace':
          return editorFind(true);
        case 'format':
          return doFormat();
        case 'next-slide':
          return stepSlide(1);
        case 'prev-slide':
          return stepSlide(-1);
        case 'next-file':
          return stepFile(1);
        case 'prev-file':
          return stepFile(-1);
        default:
          return undefined;
      }
    },
    [doFormat, editorFind, openPalette, stepFile, stepSlide, toggleRun],
  );

  // Coding Mode owns its keys only while it is mounted, and never while the
  // palette owns them. Studio.tsx skips its own handler for text targets, so a
  // key pressed inside CodeMirror never reaches the slide-mode registry.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (palette.open) return;
      // The agent composer, search box and palette own their keys: a Ctrl+F
      // typed there must not open the editor's find panel, and a Ctrl+Enter
      // there must not toggle the Run preview.
      if (!shouldHandleCodingKey(e)) return;
      const hit = CODING_SHORTCUTS.find((s) => {
        try {
          return s.match(e);
        } catch {
          return false;
        }
      });
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      runCommand(hit.id);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [palette.open, runCommand]);

  const commands = useMemo<PaletteCommand[]>(
    () => [
      { id: 'file.apply', label: 'Source: Apply', hint: 'Ctrl+Enter', group: 'Source', run: doApply },
      {
        id: 'file.run',
        label: running ? 'Source: Stop run preview' : 'Source: Run preview',
        hint: 'Ctrl+Enter',
        group: 'Source',
        run: toggleRun,
      },
      {
        id: 'file.validate',
        label: 'Source: Show problems',
        group: 'Source',
        run: () => {
          setPanelTab('problems');
          setPanelOpen(true);
        },
      },
      { id: 'file.format', label: 'Source: Format', hint: 'Ctrl+Shift+I', group: 'Source', run: doFormat },
      { id: 'file.find', label: 'Source: Find in file', hint: 'Ctrl+F', group: 'Source', run: () => editorFind(false) },
      { id: 'file.replace', label: 'Source: Replace in file', hint: 'Ctrl+H', group: 'Source', run: () => editorFind(true) },
      {
        id: 'file.reload',
        label: 'Source: Reload from canonical',
        group: 'Source',
        run: () => {
          source.reload();
          log('Reloaded the buffer from the canonical source.');
        },
      },
      { id: 'nav.explorer', label: 'View: Toggle explorer', hint: 'Ctrl+B', group: 'View', run: () => setSidebarOpen((v) => !v) },
      { id: 'nav.panel', label: 'View: Toggle bottom panel', hint: 'Ctrl+J', group: 'View', run: () => setPanelOpen((v) => !v) },
      { id: 'nav.preview.right', label: 'View: Dock preview right', group: 'View', run: () => setPreviewPlacement('right') },
      {
        id: 'nav.preview.bottom',
        label: 'View: Dock preview at the bottom',
        group: 'View',
        run: () => {
          setPreviewPlacement('bottom');
          setPanelTab('preview');
          setPanelOpen(true);
        },
      },
      { id: 'nav.preview.hide', label: 'View: Hide preview', hint: 'Ctrl+Alt+P', group: 'View', run: () => setPreviewPlacement('hidden') },
      { id: 'nav.slide.next', label: 'Go: Next slide', hint: 'Ctrl+Alt+Down', group: 'Go', run: () => stepSlide(1) },
      { id: 'nav.slide.prev', label: 'Go: Previous slide', hint: 'Ctrl+Alt+Up', group: 'Go', run: () => stepSlide(-1) },
      { id: 'nav.open', label: 'Go: Open slide or file', hint: 'Ctrl+P', group: 'Go', run: () => openPalette('files') },
{
        id: 'ai.panel',
        label: 'AI: Open the presentation agent',
        group: 'AI',
        run: requestAgent,
      },
      {
        id: 'ai.problems',
        label: 'AI: Review the source problems',
        group: 'AI',
        run: requestAgent,
      },
    ],
    [doApply, doFormat, editorFind, log, openPalette, requestAgent, running, source, stepSlide, toggleRun],
  );

  // The editor must keep the majority of the workspace. On a narrow screen the
  // IDE collapses its own secondary panels instead of squeezing the editor into
  // a sliver. A manual toggle always wins until the width crosses a threshold
  // again, so the layout never fights the user.
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const [autoTier, setAutoTier] = React.useState<'wide' | 'medium' | 'narrow' | 'xs'>('wide');
  React.useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      setAutoTier(w >= 1300 ? 'wide' : w >= 900 ? 'medium' : w >= 640 ? 'narrow' : 'xs');
    });
    ro.observe(host);
    return () => ro.disconnect();
  }, []);

  // When the width crosses a threshold, re-apply the automatic layout. Between
  // thresholds the user's own choice stands, so the layout never fights them.
  const firstTier = React.useRef(true);
  React.useEffect(() => {
    if (firstTier.current) {
      firstTier.current = false;
      return;
    }
    setPreviewPlacement(autoTier === 'wide' || autoTier === 'medium' ? 'right' : 'hidden');
    setSidebarOpen(autoTier !== 'xs');
    // A narrower preview on a smaller screen keeps the editor the majority of
    // the workspace instead of letting two panels split it evenly.
    setPreviewWidth(autoTier === 'wide' ? 300 : 240);
  }, [autoTier]);

  if (!slide) {
    return (
      <div className="flex h-full items-center justify-center bg-[var(--color-background-card)] text-sm text-[var(--color-text-secondary)]">
        No slides yet — add one to edit its source.
      </div>
    );
  }

  const fileDiagnostics = source.diagnosticsFor(file);
  const previewVisible = previewPlacement === 'right';

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-[var(--color-background-card)] text-[var(--color-text-primary)]"
      data-testid="ide-workspace"
      data-slide-id={slide.id}
      ref={hostRef}
      data-auto-tier={autoTier}
    >
      <div className="flex min-h-0 flex-1">
        <ActivityBar
          view={view}
onChange={(v) => {
            setView(v);
            setSidebarOpen(true);
            if (v === 'ai') requestAgent();
            if (v === 'preview') setPreviewPlacement('right');
          }}
          errorCount={source.errorCount}
          warningCount={source.warningCount}
          running={running}
        />

        {sidebarOpen && (
          <>
            <div style={{ width: sidebarWidth }} className="min-w-0 shrink-0">
              {view === 'explorer' && (
                <Explorer
                  activeSlideId={slide.id}
                  activeFile={file}
                  onOpenFile={(slideId, f) => openFile(slideId, f)}
                  isDirty={source.isDirty}
                />
              )}
              {view === 'search' && (
                <SearchPanel
                  query={searchQuery}
                  onQueryChange={setSearchQuery}
                  onOpen={(slideId, f, line, column) => openFile(slideId, f, line, column)}
                  drafts={searchDrafts}
                />
              )}
              {view === 'source' && <SourceSummary sourceVersion={slide.source?.sourceVersion ?? null} />}
              {view === 'preview' && (
                <div className="h-full min-h-0 bg-[var(--color-background-surface)]">
                  <PreviewPanel
                    slide={slide}
                    slideIndex={slideIndex}
                    totalSlides={doc.slides.length}
                    runDoc={runDoc}
                    running={running}
                    onToggleRun={toggleRun}
                  />
                </div>
              )}
{view === 'ai' && (
                <div className="p-3 text-[12px] leading-relaxed text-[var(--color-text-secondary)]">
                  The presentation agent is docked on the right of this workspace, exactly as it
                  is in slide mode, so it never moves when you switch modes. It writes back only
                  through <span className="font-mono">set_slide_source</span>.
                </div>
              )}
            </div>
            <Splitter
              orientation="vertical"
              value={sidebarWidth}
              min={SIDEBAR_MIN}
              max={SIDEBAR_MAX}
              onChange={setSidebarWidth}
              label="Resize explorer"
            />
          </>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <div
            className="shrink-0 border-b border-[var(--color-border)]"
            data-testid="ide-topbar"
          >
            <div className="flex h-8 items-stretch">
              {SOURCE_FILE_ORDER.map((f) => {
                const active = f === file;
                const problems = source.diagnosticsFor(f);
                return (
                  <button
                    key={f}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFile(f)}
                    data-testid={`ide-tab-${f}`}
                    data-active={active}
                    title={`slide.source.${f}`}
                    className={cn(
                      'group relative flex shrink-0 items-center gap-1.5 border-e border-[var(--color-border)] px-3 text-[12px] transition-colors',
                      active
                        ? 'bg-[var(--color-background-card)] text-[var(--color-text-primary)]'
                        : 'bg-[var(--color-background-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]',
                    )}
                  >
                    <FileCode2
                      className={cn(
                        'h-3.5 w-3.5',
                        active ? 'text-[var(--color-accent)]' : 'text-[var(--color-text-disabled)]',
                      )}
                      strokeWidth={1.75}
                      aria-hidden
                    />
                    <span className="font-mono">{SOURCE_FILES[f]}</span>
                    {problems.length > 0 && (
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          problems.some((d) => d.blocking) ? 'bg-[var(--color-error)]' : 'bg-[var(--color-warning)]',
                        )}
                        aria-label={`${problems.length} problems`}
                      />
                    )}
                    {active && (
                      <span
                        aria-hidden
                        className="absolute inset-x-0 top-0 h-[2px] bg-[var(--color-accent)]"
                      />
                    )}
                  </button>
                );
              })}

              <div className="ms-auto flex items-center gap-0.5 pe-1.5">
                <IconAction label="Undo document edit" keys="Ctrl+Z" onClick={undo} disabled={!canUndo}>
                  <Undo2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                </IconAction>
                <IconAction
                  label="Redo document edit"
                  keys="Ctrl+Shift+Z"
                  onClick={redo}
                  disabled={!canRedo}
                >
                  <Redo2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                </IconAction>
                <IconAction label="Find" keys="Ctrl+F" onClick={() => editorFind(false)}>
                  <Search className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                </IconAction>
                <IconAction label="Replace" keys="Ctrl+H" onClick={() => editorFind(true)}>
                  <Replace className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                </IconAction>
                <span
                  aria-hidden
                  className="mx-0.5 h-3.5 w-px bg-[var(--color-border)]"
                />
                <IconAction label="Format" keys="Ctrl+Shift+I" onClick={doFormat}>
                  <WrapText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                </IconAction>
                <IconAction
                  label="Show problems"
                  onClick={() => {
                    setPanelTab('problems');
                    setPanelOpen(true);
                  }}
                  active={source.errorCount + source.warningCount > 0}
                >
                  <Braces className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                </IconAction>
                <span
                  aria-hidden
                  className="mx-0.5 h-3.5 w-px bg-[var(--color-border)]"
                />
                <IconAction
                  label={running ? 'Stop run preview' : 'Run preview'}
                  keys="Ctrl+Enter"
                  onClick={toggleRun}
                  active={running}
                >
                  {running ? (
                    <Square className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                  ) : (
                    <Play className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                  )}
                </IconAction>
                <button
                  type="button"
                  onClick={() => {
                    source.reload();
                    log('Reloaded the buffer from the canonical source.');
                  }}
                  disabled={!source.dirty}
                  data-testid="ide-reload"
                  title="Discard buffer edits and reload the canonical source"
                  className={cn(
                    'flex h-6 items-center gap-1 rounded-[5px] px-1.5 text-[11px] font-medium transition-colors',
                    source.dirty
                      ? 'text-[var(--color-text-secondary)] hover:bg-[var(--color-background-hover)]'
                      : 'cursor-not-allowed text-[var(--color-text-disabled)]',
                  )}
                >
                  <RefreshCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                  Reload
                </button>
                <button
                  type="button"
                  onClick={doApply}
                  disabled={!source.dirty}
                  data-testid="ide-apply"
                  className={cn(
                    'ms-0.5 flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors',
                    source.dirty
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)] hover:bg-[var(--color-accent-hover)]'
                      : 'cursor-not-allowed bg-[var(--color-background-surface)] text-[var(--color-text-disabled)]',
                  )}
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden />
                  Apply
                </button>
              </div>
            </div>

            <div className="flex h-6 items-center gap-1 border-t border-[var(--color-border)] px-2.5 text-[11px] text-[var(--color-text-secondary)]">
              <span className="truncate">{slide.name || 'Untitled'}</span>
              <ChevronRight className="h-3 w-3 shrink-0 text-[var(--color-text-disabled)]" strokeWidth={2} aria-hidden />
              <span className="shrink-0 font-mono">slide.source.{file}</span>
              <ChevronRight className="h-3 w-3 shrink-0 text-[var(--color-text-disabled)]" strokeWidth={2} aria-hidden />
              <span className="shrink-0 font-mono text-[var(--color-text-primary)]">
                {SOURCE_FILES[file]}
              </span>
              <span className="ms-auto flex shrink-0 items-center gap-0.5">
                {(['right', 'bottom', 'hidden'] as PreviewPlacement[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setPreviewPlacement(p);
                      if (p === 'bottom') {
                        setPanelTab('preview');
                        setPanelOpen(true);
                      }
                    }}
                    aria-pressed={previewPlacement === p}
                    data-testid={`ide-preview-placement-${p}`}
                    title={
                      p === 'right'
                        ? 'Dock the preview on the right'
                        : p === 'bottom'
                          ? 'Dock the preview at the bottom'
                          : 'Hide the preview'
                    }
                    className={cn(
                      'rounded-[4px] px-1.5 py-0.5 text-[10px] capitalize transition-colors',
                      previewPlacement === p
                        ? 'bg-[var(--color-background-hover)] font-medium text-[var(--color-text-primary)]'
                        : 'hover:bg-[var(--color-background-hover)]',
                    )}
                  >
                    {p}
                  </button>
                ))}
              </span>
            </div>
          </div>

          {source.conflict && (
            <div
              role="alert"
              data-testid="ide-conflict"
              className="flex shrink-0 items-center gap-2 border-b border-[var(--color-border-error)] bg-[var(--color-error-muted)] px-3 py-1.5 text-[11px] text-[var(--color-on-error-muted)]"
            >
              <span className="min-w-0 flex-1">
                The canonical source moved to revision {source.conflict.live} while this buffer was
                based on {source.conflict.expected}. Apply is blocked so the newer revision is never
                overwritten.
              </span>
              <button
                type="button"
                onClick={() => {
                  source.reload();
                  log('Reloaded from the canonical source; local edits were discarded.', 'error');
                }}
                data-testid="ide-conflict-reload"
                className="shrink-0 rounded-[5px] border border-[var(--color-border-error)] bg-[var(--color-background-card)] px-2 py-0.5 font-medium hover:bg-[var(--color-background-hover)]"
              >
                Reload
              </button>
            </div>
          )}

          <div className="flex min-h-0 flex-1">
            <div className="flex min-w-0 flex-1 flex-col" data-testid="ide-editor-pane">
              <CodeEditor
                handleRef={editorRef}
                file={file}
                value={source.text(file)}
                onChange={(v) => source.edit(file, v)}
                diagnostics={fileDiagnostics}
                onCursorChange={setCursor}
                revealRequest={reveal}
                ariaLabel={`${SOURCE_FILES[file]} — slide ${slideIndex + 1} source`}
              />
            </div>
            {previewVisible && (
              <>
                <Splitter
                  orientation="vertical"
                  value={previewWidth}
                  min={PREVIEW_MIN}
                  max={PREVIEW_MAX}
                  onChange={setPreviewWidth}
                  label="Resize preview"
                />
                <div style={{ width: previewWidth }} className="min-w-0 shrink-0">
                  <PreviewPanel
                    slide={slide}
                    slideIndex={slideIndex}
                    totalSlides={doc.slides.length}
                    runDoc={runDoc}
                    running={running}
                    onToggleRun={toggleRun}
                  />
                </div>
              </>
            )}
          </div>

          {panelOpen && (
            <>
              <Splitter
                orientation="horizontal"
                value={panelHeight}
                min={PANEL_MIN}
                max={PANEL_MAX}
                onChange={setPanelHeight}
                label="Resize bottom panel"
              />
              <div style={{ height: panelHeight }} className="shrink-0">
                <BottomPanel
                  tab={panelTab}
                  onTab={setPanelTab}
                  diagnostics={source.diagnostics}
                  output={output}
                  slide={slide}
                  slideIndex={slideIndex}
                  totalSlides={doc.slides.length}
                  runDoc={runDoc}
                  running={running}
                  onToggleRun={toggleRun}
                  onReveal={(f, line, column) => openFile(slide.id, f, line, column)}
                  errorCount={source.errorCount}
                  warningCount={source.warningCount}
                />
              </div>
            </>
          )}
        </div>
      </div>

      <StatusBar
        slideNumber={slideIndex + 1}
        slideTotal={doc.slides.length}
        slideName={slide.name || 'Untitled'}
        file={file === 'html' ? 'HTML' : file === 'css' ? 'CSS' : 'JavaScript'}
        sourceVersion={slide.source?.sourceVersion ?? null}
        activeText={source.text(file)}
        tabSize={TAB_SIZE}
        cursor={cursor}
        errorCount={source.errorCount}
        warningCount={source.warningCount}
        dirty={source.dirty}
        blocked={source.blocked}
        conflict={Boolean(source.conflict)}
        running={running}
        saveState={saveState}
      />

      <CommandPalette
        open={palette.open}
        mode={palette.mode}
        commands={commands}
        onClose={() => setPalette((p) => ({ ...p, open: false }))}
      />
    </div>
  );
}

/**
 * The sandboxed Run document, rebuilt after a typing pause — never per
 * keystroke. Rebuilding means reloading the frame and resetting script state,
 * so a 350ms pause keeps the preview live without flicker or lost counters
 * while the author types. Stopping clears the document immediately.
 */
export function useDebouncedRunDocument(args: {
  running: boolean;
  slideId: string | null;
  html: string;
  css: string;
  js: string;
  build: (slideId: string) => string | null;
}): string | null {
  const [runDoc, setRunDoc] = useState<string | null>(null);
  const buildRef = useRef(args.build);
  buildRef.current = args.build;
  const { running, slideId, html, css, js } = args;
  useEffect(() => {
    if (!running || !slideId) {
      setRunDoc(null);
      return;
    }
    const timer = setTimeout(() => {
      setRunDoc(buildRef.current(slideId));
    }, 350);
    return () => clearTimeout(timer);
  }, [running, slideId, html, css, js]);
  return runDoc;
}

function IconAction({
  label,
  keys,
  onClick,
  disabled,
  active,
  children,
}: {
  label: string;
  keys?: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={keys ? `${label} (${keys})` : label}
      className={cn(
        'flex h-6 w-6 items-center justify-center rounded-[5px] transition-colors',
        disabled
          ? 'cursor-not-allowed text-[var(--color-text-disabled)]'
          : active
            ? 'bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]'
            : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800',
      )}
    >
      {children}
    </button>
  );
}

function SourceSummary({ sourceVersion }: { sourceVersion: number | null }) {
  const { doc, selection } = usePresentationStore();
  const slide = doc.slides.find((s) => s.id === selection.slideId) ?? doc.slides[0] ?? null;
  const narrative = slide?.narrative;
  const story = doc.story;
  return (
    <div
      className="h-full min-h-0 overflow-y-auto p-2.5 text-[12px] leading-relaxed"
      data-testid="ide-source-summary"
    >
      <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]">
        Canonical source
      </h3>
      <dl className="space-y-1">
        <Row label="source" value={sourceVersion ? `slide.source · v${sourceVersion}` : 'no slide source'} />
        <Row label="html" value={`${slide?.source?.html.length ?? 0} chars`} />
        <Row label="css" value={`${slide?.source?.css.length ?? 0} chars`} />
        <Row label="js" value={`${slide?.source?.js.length ?? 0} chars`} />
        <Row label="elements" value={`${slide?.elements.length ?? 0} native`} />
      </dl>
      {narrative && (
        <>
          <h3 className="mb-1.5 mt-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]">
            Slide narrative
          </h3>
          <dl className="space-y-1">
            {Object.entries(narrative).map(([k, v]) => (
              <Row key={k} label={k} value={String(v)} />
            ))}
          </dl>
        </>
      )}
      {story && (
        <>
          <h3 className="mb-1.5 mt-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]">
            Deck story
          </h3>
          <dl className="space-y-1">
            {Object.entries(story).map(([k, v]) => (
              <Row key={k} label={k} value={String(v)} />
            ))}
          </dl>
        </>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="w-24 shrink-0 font-mono text-[10px] text-[var(--color-text-disabled)]">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-[var(--color-text-primary)]">{value}</dd>
    </div>
  );
}
