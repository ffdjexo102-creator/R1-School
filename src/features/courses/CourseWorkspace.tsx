// ─── R1 Course Generator: workspace ──────────────────────────────────────────
// The single shell. One mode bar, one generation form area, one document
// canvas, one history — shared by all four workflows. That is what makes them
// modes of one generator rather than four products: switching mode never
// unmounts the canvas and never discards what is already generated.
//
// Layout note: the split is a CSS grid, so the form column and the canvas
// exchange places automatically when `<html dir="rtl">`. Nothing here hardcodes
// a left or a right edge.
//
// On a phone the workspace is a single scrolling document, not two panes: the
// form stacks above the canvas at its natural height and the page scrolls as
// one. Squeezing the form into the space left by the canvas's 52vh minimum
// gave it a ~140px window with its own scrollbar nested inside the page's —
// the primary interaction buried behind nested scrolling. `md:h-full` /
// `md:overflow-y-auto` restore the two-pane workspace from 768px up.

'use client';

import React from 'react';
import { DocumentCanvas } from './DocumentCanvas';
import { ModeBar } from './ModeBar';
import { CourseForm, DialogueForm, QuizForm, ScriptForm } from './ModeForms';
import { useCourse } from './store';
import { useI18n } from '@/lib/i18n/provider';

export function CourseWorkspace() {
  const { mode, doc } = useCourse();
  const { t } = useI18n();
  const modeLabel = t(`courses.mode.${mode}` as const);

  return (
    <div
      className="flex min-h-0 flex-col bg-[var(--color-background-body)] text-[var(--color-text-primary)] md:h-full"
      data-testid="course-workspace"
      data-mode={mode}
    >
      <ModeBar />
      <div className="grid grid-cols-1 md:min-h-0 md:flex-1 md:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        {/* On a phone the form flows at natural height (the page is the single
            scroller). From `md` up this column becomes the form's own scroll
            container, so the two panes never nest scroll areas. */}
        <div className="order-1 overflow-visible border-b border-[var(--color-border)] md:min-h-0 md:overflow-y-auto md:overscroll-contain md:order-none md:border-b-0 md:border-e">
          {mode === 'course' && <CourseForm />}
          {mode === 'dialogue' && <DialogueForm />}
          {mode === 'quiz' && <QuizForm />}
          {mode === 'script' && <ScriptForm />}
        </div>
        {/* On a phone the canvas needs its own height, or the empty state
            collapses to nothing under a long form. From `md` up the grid
            row owns the height. */}
        <div className="order-2 flex min-h-[52vh] min-w-0 flex-col md:order-none md:min-h-0">
          <DocumentCanvas />
        </div>
      </div>
      <p
        className="shrink-0 border-t border-[var(--color-border)] px-3 py-1.5 text-[11px] text-[var(--color-text-secondary)] sm:px-4"
        data-testid="course-hint"
      >
        {doc
          ? t('courses.editHint')
          : t('courses.emptyHint', { mode: modeLabel })}
      </p>
    </div>
  );
}