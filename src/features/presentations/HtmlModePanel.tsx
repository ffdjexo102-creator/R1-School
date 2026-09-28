// ─── R1 Presentation Studio: HTML Mode ───────────────────────────────────────
// True HTML Mode is a mode of the existing Studio, not a separate surface: the
// central canvas cell becomes the slide's source-development workspace while
// the filmstrip, dock, header and toolbar stay exactly where they are. Same
// slide, same theme, same dimensions, same store — switching modes never
// duplicates the slide or reloads the presentation.

'use client';

import React from 'react';
import { usePresentationStore } from './store';
import { SlideSourceEditor } from './SourceEditor';
import { ToolButton } from './editor-ui';

export function HtmlModePanel() {
  const { doc, selection, undo, redo, canUndo, canRedo } = usePresentationStore();
  const slide = doc.slides.find((s) => s.id === selection.slideId) ?? doc.slides[0] ?? null;

  if (!slide) {
    return (
      <div className="flex h-full items-center justify-center bg-white dark:bg-neutral-950">
        <p className="text-sm text-neutral-500">No slides yet — add one to edit its source.</p>
      </div>
    );
  }

  const index = doc.slides.findIndex((s) => s.id === slide.id);
  const bytes = (slide.source?.html.length ?? 0) + (slide.source?.css.length ?? 0) + (slide.source?.js.length ?? 0);

  return (
    <div className="flex h-full min-h-0 flex-col bg-white dark:bg-neutral-950" data-testid="html-mode-panel">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-neutral-200 px-3 dark:border-neutral-800">
        <span className="rounded bg-neutral-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white dark:bg-neutral-100 dark:text-neutral-900">
          HTML
        </span>
        <span className="truncate text-xs font-medium text-neutral-700 dark:text-neutral-300">
          Slide {index + 1} · {slide.name || '(untitled)'}
        </span>
        <span className="shrink-0 font-mono text-[10px] text-neutral-400">
          rev {slide.source?.sourceVersion ?? 1} · {bytes} bytes
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          <ToolButton label="Undo" keys="Ctrl+Z" size="xs" disabled={!canUndo} onClick={undo} />
          <ToolButton label="Redo" keys="Ctrl+Y" size="xs" disabled={!canRedo} onClick={redo} />
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
        <div className="mx-auto max-w-3xl">
          <SlideSourceEditor key={slide.id} slideId={slide.id} />
        </div>
      </div>
    </div>
  );
}
