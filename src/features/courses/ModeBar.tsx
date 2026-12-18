// ─── R1 Course Generator: mode bar ───────────────────────────────────────────
// The four generation workflows, presented as modes of ONE generator.
//
// A tab strip rather than four routes: switching mode keeps the same document
// shell, the same canvas, the same editing model and the same history. Nothing
// navigates, nothing reloads, and a document generated in one mode stays
// open and editable when you look at another.
//
// The strip is a real `role="tablist"`: arrow keys move between modes and the
// busy indicator carries a label rather than being colour alone, so the state
// is available to a screen reader and not just to the eye.

'use client';

import React, { useCallback, useRef } from 'react';
import { COURSE_MODES, type CourseMode } from '@/lib/courses/document';
import { useI18n } from '@/lib/i18n/provider';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { useModelSelection } from '@/lib/ai/use-model-selection';
import { useCourse } from './store';
import { cn } from '@/lib/utils';

export function ModeBar() {
  const { mode, setMode, doc, state } = useCourse();
  const { t, formatNumber } = useI18n();
  // The account's "course" model selection — shared selector, saved server-side;
  // the generation routes resolve it even when no model is sent.
  const courseModels = useModelSelection('course');
  // Mode names and hints are catalogue keys, so all four modes localize together
  // with the rest of the shell.
  const labelFor = (m: CourseMode) => t(`courses.mode.${m}` as const);
  const hintFor = (m: CourseMode) => t(`courses.hint.${m}` as const);

  const listRef = useRef<HTMLDivElement | null>(null);

  /** Roving arrow-key navigation, per the WAI-ARIA tabs pattern. */
  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
      if (!keys.includes(e.key)) return;
      e.preventDefault();
      const i = COURSE_MODES.indexOf(mode);
      let next = i;
      if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = COURSE_MODES.length - 1;
      else if (e.key === 'ArrowRight') next = (i + 1) % COURSE_MODES.length;
      else next = (i - 1 + COURSE_MODES.length) % COURSE_MODES.length;
      const target = COURSE_MODES[next];
      setMode(target);
      requestAnimationFrame(() => {
        listRef.current
          ?.querySelector<HTMLButtonElement>(`[data-testid="course-mode-${target}"]`)
          ?.focus();
      });
    },
    [mode, setMode],
  );

  // Finished-product chrome: a quiet kicker names the generator, the four
  // modes read as segmented tabs, and the trailing note names the open
  // document revision (or the active mode's hint when nothing is open).
  return (
    <div
      className="shrink-0 border-b border-[var(--color-border)]"
      data-testid="course-mode-bar-wrap"
    >
      {/* On a phone the tabs get the whole row (four modes fit a 320px strip
          side by side) and the model selector moves to its own row beneath
          them. One row for both left the tablist ~110px wide, scrolling for
          tabs that need no scrolling. Desktop keeps the single row. */}
      <div className="flex flex-col gap-2 px-3 pt-2.5 sm:px-4 md:flex-row md:items-center">
        <div
          ref={listRef}
          role="tablist"
          aria-label={t('courses.title')}
          onKeyDown={onKeyDown}
          data-testid="course-mode-bar"
          className="flex min-w-0 items-center gap-1 overflow-x-auto r1-scroll-none"
        >
          {COURSE_MODES.map((m) => {
            const active = m === mode;
            const busy = state.generating[m];
            return (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={active}
                // Roving tabindex: only the selected tab is in the tab order, so Tab
                // leaves the strip instead of walking all four modes.
                tabIndex={active ? 0 : -1}
                data-testid={`course-mode-${m}`}
                title={hintFor(m)}
                onClick={() => setMode(m)}
                className={cn(
                  'flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-t-[var(--radius-element,8px)] border border-b-0 px-3 py-2.5 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-1 md:py-1.5',
                  active
                    ? 'border-[var(--color-border-emphasized)] bg-[var(--color-background-surface)] text-[var(--color-text-primary)]'
                    : 'border-transparent text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-primary)]',
                )}
              >
                {busy && (
                  <>
                    <span
                      aria-hidden
                      className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--color-warning)] motion-reduce:animate-none"
                    />
                    <span className="sr-only">{t('courses.working')}</span>
                  </>
                )}
                {labelFor(m)}
              </button>
            );
          })}
        </div>
        {/* Right slot: the shared per-feature model selector (outside the
            tablist so it is not a tab and arrow keys stay scoped to modes).
            `ms-auto` pushes the slot to the logical end in both directions. */}
        <div className="flex items-center gap-2 md:ms-auto">
          <ModelSelector
            state={courseModels.state}
            loading={courseModels.loading}
            saving={courseModels.saving}
            select={courseModels.select}
            className="min-w-0 flex-1 md:flex-none md:w-[190px]"
          />
          <span className="hidden truncate text-[11px] text-[var(--color-text-secondary)] md:block">
            {doc
              ? t('courses.documentRev', {
                  mode: labelFor(doc.mode),
                  version: formatNumber(doc.documentVersion),
                })
              : hintFor(mode)}
          </span>
        </div>
      </div>
      <p className="truncate border-t border-[var(--color-border)] px-3 py-1.5 text-[11px] text-[var(--color-text-secondary)] md:hidden">
        {doc
          ? t('courses.documentRev', {
              mode: labelFor(doc.mode),
              version: formatNumber(doc.documentVersion),
            })
          : hintFor(mode)}
      </p>
    </div>
  );
}