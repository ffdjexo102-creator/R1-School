// ─── R1 Course Generator: workspace ──────────────────────────────────────────
// The single shell. One mode bar, one generation form area, one document
// canvas, one history — shared by all four workflows. That is what makes them
// modes of one generator rather than four products: switching mode never
// unmounts the canvas and never discards what is already generated.
//
// Layout note: the split is a CSS grid, so the form column and the canvas
// exchange places automatically when `<html dir="rtl">`. Nothing here hardcodes
// a left or a right edge.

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
      className="flex h-full min-h-0 flex-col bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100"
      data-testid="course-workspace"
      data-mode={mode}
    >
      <ModeBar />
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        {/* On a phone the form stacks above the canvas; from `md` up they sit
            side by side. This column is the form's single scroll container —
            the mode forms themselves never scroll, so the two never nest. */}
        <div className="order-1 min-h-0 overflow-y-auto overscroll-contain border-b border-slate-200 md:order-none md:border-b-0 md:border-e dark:border-slate-800">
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
        className="shrink-0 border-t border-slate-200 px-3 py-1.5 text-[11px] text-slate-400 sm:px-4 dark:border-slate-800"
        data-testid="course-hint"
      >
        {doc
          ? t('courses.editHint')
          : t('courses.emptyHint', { mode: modeLabel })}
      </p>
    </div>
  );
}