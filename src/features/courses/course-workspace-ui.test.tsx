// @vitest-environment jsdom
//
// Course Generator product polish — regression tests for the Agent 2 UI pass:
//   1. One R1 primary action per form (charcoal, never generic SaaS blue).
//   2. Quiet empty/loading states in the R1 ledger language (no dashed cards).
//   3. A single scroll container per pane — forms never nest scroll areas.
//   4. Responsive canvas height on phones; roving-tabindex mode bar intact.
//   5. RTL-safe spacing (logical properties only) across the workspace.

import React, { useEffect } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n/provider';
import type { Locale } from '@/lib/i18n/config';
import { CourseProvider, useCourse } from './store';
import { CourseWorkspace } from './CourseWorkspace';

function renderWorkspace(locale: Locale = 'en') {
  return render(
    <I18nProvider initialLocale={locale}>
      <CourseProvider>
        <CourseWorkspace />
      </CourseProvider>
    </I18nProvider>,
  );
}

/** Force the active mode into its generating state (loading skeleton path). */
function renderGenerating() {
  function Flag() {
    const { setGenerating } = useCourse();
    // Run once: the store returns a new object per dispatch, so a dep on the
    // callback would re-fire forever.
    useEffect(() => {
      setGenerating('course', true);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return null;
  }
  return render(
    <I18nProvider initialLocale="en">
      <CourseProvider>
        <Flag />
        <CourseWorkspace />
      </CourseProvider>
    </I18nProvider>,
  );
}

afterEach(() => {
  cleanup();
});

describe('Course Generator product polish', () => {
  it('offers exactly one primary action per form', () => {
    renderWorkspace();
    const actions = screen.getAllByTestId('course-generate');
    expect(actions).toHaveLength(1);
  });

  it('uses the Astryx accent primary, never generic blue', () => {
    renderWorkspace();
    const primary = screen.getByTestId('course-generate');
    expect(primary.className).toMatch(/bg-\[var\(--color-accent\)\]/);
    expect(primary.className).not.toMatch(/bg-blue-600/);
    expect(primary.className).toMatch(/focus-visible:ring-/);
  });

  it('keeps all four modes reachable with roving tabindex', () => {
    renderWorkspace();
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(4);
    const inOrder = tabs.filter((el) => el.getAttribute('tabindex') === '0');
    expect(inOrder).toHaveLength(1);
  });

  it('shows a quiet empty state — a hairline, not a dashed card', () => {
    renderWorkspace();
    const empty = screen.getByTestId('course-canvas-empty');
    expect(empty.className).not.toMatch(/border-dashed/);
    expect(empty.textContent).toContain('Nothing generated yet');
  });

  it('holds the canvas with a skeleton while generating', () => {
    renderGenerating();
    const loading = screen.getByTestId('course-canvas-loading');
    expect(loading.getAttribute('aria-live')).toBe('polite');
  });

  it('never nests scroll containers inside the form pane', () => {
    const { container } = renderWorkspace();
    const form = screen.getByTestId('course-form-course');
    expect(form.className).not.toMatch(/overflow-y-auto/);
    // The single scroller is the workspace column around it.
    expect(form.parentElement?.className ?? '').toMatch(/overflow-y-auto/);
    void container;
  });

  it('gives the canvas its own height on phones', () => {
    renderWorkspace();
    const canvas = screen.getByTestId('course-canvas-empty').parentElement?.parentElement;
    expect(canvas?.className ?? '').toMatch(/min-h-\[52vh\]/);
  });

  it('renders the Arabic shell with logical spacing only', () => {
    renderWorkspace('ar');
    const bar = screen.getByTestId('course-mode-bar-wrap');
    expect(bar.innerHTML).toMatch(/ms-auto/);
    expect(bar.innerHTML).not.toMatch(/ml-auto|mr-auto/);
  });

  it('keeps workspace sources free of physical left/right utilities', () => {
    const files = ['ModeBar.tsx', 'ModeForms.tsx', 'DocumentCanvas.tsx', 'CourseWorkspace.tsx', 'Fields.tsx'];
    const offenders: string[] = [];
    for (const file of files) {
      const src = readFileSync(join(__dirname, file), 'utf8');
      const hits = src.match(/\b(ml|mr|pl|pr)-[^s]/g) ?? [];
      // `ms-*`/`me-*`/`ps-*`/`pe-*` are logical and fine; physical ones are not.
      const physical = hits.filter((h) => !h.startsWith('ms') && !h.startsWith('me'));
      if (physical.length > 0) offenders.push(`${file}: ${physical.join(', ')}`);
    }
    expect(offenders).toEqual([]);
  });
});
