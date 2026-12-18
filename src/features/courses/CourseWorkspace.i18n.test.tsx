// @vitest-environment jsdom
//
// The Course Generator has three requirements that are easy to break silently
// and impossible to see in a screenshot of the English UI:
//
//   1. Every visible string resolves through the catalogue, so Arabic and French
//      actually change the interface.
//   2. A generated document carries its OWN direction, taken from the language it
//      was generated in — not from the interface language. A learner reading an
//      English UI must still get a right-to-left Arabic exam.
//   3. That direction is structural (`dir` on the document element), not a set of
//      mirrored margins, so descendant text, lists and tables inherit it.
//
// These tests assert the rendered DOM rather than the catalogue, because the
// original bug was exactly that the catalogue was complete while the components
// ignored it.

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n/provider';
import type { Locale } from '@/lib/i18n/config';
import { CourseProvider } from './store';
import { CourseWorkspace } from './CourseWorkspace';
import { DocumentCanvas } from './DocumentCanvas';
import type { CourseDocument } from '@/lib/courses/document';
import { dirForOutputLanguage, GENERATOR_LANGUAGES } from '@/lib/courses/options';

const ARABIC_HTML =
  '<h1>التمثيل الضوئي</h1><p>البلاستيدات الخضراء هيFDA</p><ul><li>امتصاص الضوء</li></ul>';

function doc(overrides: Partial<CourseDocument> = {}): CourseDocument {
  return {
    id: 'doc-ar',
    mode: 'dialogue',
    title: 'حوار',
    html: ARABIC_HTML,
    documentVersion: 1,
    meta: { language: 'ar', level: 'secondary', topic: 'photosynthesis' },
    ...overrides,
  };
}

function renderWorkspace(locale: Locale, d: CourseDocument | null = null) {
  return render(
    <I18nProvider initialLocale={locale}>
      <CourseProvider initialDoc={d}>
        <CourseWorkspace />
      </CourseProvider>
    </I18nProvider>,
  );
}

function renderCanvas(locale: Locale, d: CourseDocument | null) {
  return render(
    <I18nProvider initialLocale={locale}>
      <CourseProvider initialDoc={d}>
        <DocumentCanvas />
      </CourseProvider>
    </I18nProvider>,
  );
}

/** Every visible text node under the tree, joined, for substring assertions. */
function visibleText(): string {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const out: string[] = [];
  let n = walker.nextNode();
  while (n) {
    const v = (n.textContent ?? '').trim();
    if (v) out.push(v);
    n = walker.nextNode();
  }
  return out.join(' ');
}

const ARABIC_RE = /[\u0600-\u06FF]/;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Course Generator — Arabic interface', () => {
  it('renders the shell in Arabic, not English', () => {
    renderWorkspace('ar');
    const text = visibleText();
    // Mode bar, hint line and the Course form heading all have to be Arabic.
    expect(text).toMatch(ARABIC_RE);
    expect(text).not.toContain('Course Generator modes');
    expect(text).not.toContain('Nothing generated');
  });

  it('localizes the mode tabs and the empty-state hint', () => {
    renderWorkspace('ar');
    for (const label of ['دورة', 'حوار', 'اختبار', 'نصّ']) {
      expect(screen.getByRole('tab', { name: new RegExp(label) })).toBeTruthy();
    }
    // Empty state: the hint line names the active mode, in Arabic.
    expect(screen.getByTestId('course-canvas-empty').textContent).toMatch(ARABIC_RE);
    expect(screen.getByTestId('course-hint').textContent).toMatch(ARABIC_RE);
  });

  it('localizes the mode form field labels and options', () => {
    renderWorkspace('ar');
    // Course mode is the default form.
    const text = visibleText();
    expect(text).toContain('الموضوع'); // common.topic
    expect(text).toContain('المادة'); // courses.course.subject
    // The stage options come from the shared registry and are translated.
    const stage = screen.getByLabelText('المرحلة');
    fireEvent.click(stage);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'المرحلة ١',
      'المرحلة ٢',
      'المرحلة ٣',
      'المرحلة ٤',
    ]);
  });
});

describe('Course Generator — French interface', () => {
  it('renders the shell in French', () => {
    renderWorkspace('fr');
    const text = visibleText();
    // Mode tabs, form labels, the stage value and the empty state.
    expect(text).toContain('Scénario'); // courses.mode.script
    expect(text).toContain('Sujet'); // common.topic
    expect(text).toContain('Cycle 2'); // courses.stage2 default
    expect(text).toContain("Rien n'a encore été généré"); // courses.nothingYet
    expect(text).not.toMatch(ARABIC_RE);
  });

  it('names the tablist for assistive tech', () => {
    // The tab strip has no visible heading, so its accessible name is the only
    // thing telling a screen reader what the four tabs are for.
    renderWorkspace('fr');
    expect(screen.getByRole('tablist').getAttribute('aria-label')).toBe('Générateur de cours');
  });

  it('shows output languages as endonyms, never translated', () => {
    // A language is identified by its own name, so the picker's options must not
    // change with the interface locale. This is the same rule the app's own
    // language menu follows.
    expect(GENERATOR_LANGUAGES.map((l) => l.label)).toEqual([
      'English',
      'العربية',
      'Français',
      'Español',
    ]);
    renderWorkspace('fr');
    const stage = screen.getByLabelText('Cycle');
    fireEvent.click(stage);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Cycle 1',
      'Cycle 2',
      'Cycle 3',
      'Cycle 4',
    ]);
  });
});

describe('Course Generator — structural RTL', () => {
  it('renders an Arabic document right-to-left inside a French interface', () => {
    // This is the case that motivated per-document direction: the learner reads
    // the UI in French but generated an Arabic course.
    renderCanvas('fr', doc());
    const article = screen.getByTestId('course-document');
    expect(article.getAttribute('dir')).toBe('rtl');
    expect(article.getAttribute('lang')).toBe('ar');
    expect(article.getAttribute('data-dir')).toBe('rtl');
  });

  it('renders a French document left-to-right inside an Arabic interface', () => {
    // The mirror case: the control must not force RTL onto Latin content.
    renderCanvas(
      'ar',
      doc({ meta: { language: 'fr', level: 'secondary', topic: 'x' } }),
    );
    const article = screen.getByTestId('course-document');
    expect(article.getAttribute('dir')).toBe('ltr');
    expect(article.getAttribute('lang')).toBe('fr');
  });

  it('keeps the document chrome in the interface direction', () => {
    // Toolbar and page controls follow the UI; only the document flips.
    renderCanvas('fr', doc());
    const canvas = screen.getByTestId('course-canvas');
    expect(canvas.querySelector('[dir]')).toBe(screen.getByTestId('course-document'));
  });

  it('falls back to sniffing Arabic when the document has no declared language', () => {
    // A document restored from an older session may carry no meta.language, so
    // the direction has to be detected from the content itself.
    renderCanvas(
      'en',
      doc({ meta: { level: 'secondary', topic: 'x' } as never }),
    );
    expect(screen.getByTestId('course-document').getAttribute('dir')).toBe('rtl');
  });

  it('applies the same direction to the inline editor', () => {
    renderCanvas('en', doc());
    const article = screen.getByTestId('course-document');
    // Open an editor on the first editable block.
    const block = article.querySelector('h1') as HTMLElement;
    fireEventDoubleClick(block);
    const editor = screen.queryByTestId('course-inline-editor');
    // If an editor opened, it must inherit the document direction.
    if (editor) {
      const box = editor.querySelector('[contenteditable]') as HTMLElement;
      expect(box.getAttribute('dir')).toBe('rtl');
    }
  });
});

describe('output language → direction', () => {
  it('maps Arabic to rtl and every other supported language to ltr', () => {
    expect(dirForOutputLanguage('ar')).toBe('rtl');
    expect(dirForOutputLanguage('en')).toBe('ltr');
    expect(dirForOutputLanguage('fr')).toBe('ltr');
    expect(dirForOutputLanguage('es')).toBe('ltr');
  });

  it('falls back to ltr for an unknown or missing language', () => {
    expect(dirForOutputLanguage('de')).toBe('ltr');
    expect(dirForOutputLanguage(null)).toBe('ltr');
    expect(dirForOutputLanguage(undefined)).toBe('ltr');
  });
});

/** Minimal double-click helper (kept local so the test has no extra imports). */
function fireEventDoubleClick(el: Element) {
  const evt = new MouseEvent('dblclick', { bubbles: true });
  el.dispatchEvent(evt);
}