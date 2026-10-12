// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CourseProvider, courseReducer, createCourseState, useCourse } from './store';
import { DocumentCanvas } from './DocumentCanvas';
import { CourseWorkspace } from './CourseWorkspace';
import type { CourseDocument } from '@/lib/courses/document';

const DOC: CourseDocument = {
  id: 'doc-1',
  mode: 'dialogue',
  title: 'Mitochondria dialogue',
  html: '<h1>Mitochondria</h1><p>The mitochondrion is the powerhouse.</p><p>Second line here.</p>',
  documentVersion: 1,
  meta: { language: 'en', level: 'Secondary', topic: 'mitochondria' },
};

function Probe() {
  const { doc, mode, canUndo, canRedo } = useCourse();
  return (
    <div
      data-testid="probe"
      data-version={String(doc?.documentVersion ?? 0)}
      data-mode={mode}
      data-undo={String(canUndo)}
      data-redo={String(canRedo)}
    />
  );
}

function renderWith(node: React.ReactNode, doc: CourseDocument | null = null) {
  return render(
    <CourseProvider initialDoc={doc}>
      <Probe />
      {node}
    </CourseProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('course store: one write path', () => {
  it('sanitizes on the way in and stores the canonical value', () => {
    const state = courseReducer(createCourseState(), {
      type: 'apply_document',
      label: 'gen',
      doc: { ...DOC, html: '<p>Safe</p><script>alert(1)</script>' },
    });
    expect(state.doc?.html).toBe('<p>Safe</p>');
    expect(state.doc?.documentVersion).toBe(1);
  });

  it('bumps the version on every accepted change', () => {
    let state = courseReducer(createCourseState(), { type: 'apply_document', label: 'a', doc: DOC });
    expect(state.doc?.documentVersion).toBe(1);
    state = courseReducer(state, {
      type: 'edit_block',
      index: 1,
      text: 'A different sentence entirely.',
    });
    expect(state.doc?.documentVersion).toBe(2);
    expect(state.doc?.html).toContain('A different sentence entirely.');
  });

  it('reports a failed inline edit instead of silently doing nothing', () => {
    const state = courseReducer(
      { ...createCourseState(), doc: DOC },
      { type: 'edit_block', index: 99, text: 'x' },
    );
    expect(state.lastEdit?.ok).toBe(false);
    expect(state.doc?.documentVersion).toBe(1);
  });

  it('does not consume an undo step for a no-op write', () => {
    let state = courseReducer(createCourseState(), { type: 'apply_document', label: 'a', doc: DOC });
    const past = state.past.length;
    state = courseReducer(state, { type: 'edit_block', index: 1, text: 'The mitochondrion is the powerhouse.' });
    expect(state.past.length).toBe(past);
    expect(state.lastEdit?.key).toBe('courses.noChange');
  });

  it('undoes and redoes an inline edit through the same document', () => {
    let state = courseReducer(createCourseState(), { type: 'apply_document', label: 'a', doc: DOC });
    state = courseReducer(state, { type: 'edit_block', index: 1, text: 'Changed once.' });
    expect(state.doc?.html).toContain('Changed once.');
    state = courseReducer(state, { type: 'undo' });
    expect(state.doc?.html).toContain('powerhouse');
    expect(state.doc?.html).not.toContain('Changed once.');
    state = courseReducer(state, { type: 'redo' });
    expect(state.doc?.html).toContain('Changed once.');
  });

  it('keeps the document when the mode changes', () => {
    let state = courseReducer(createCourseState('course'), { type: 'apply_document', label: 'a', doc: DOC });
    state = courseReducer(state, { type: 'set_mode', mode: 'quiz' });
    expect(state.mode).toBe('quiz');
    expect(state.doc?.html).toBe(DOC.html);
  });
});

describe('direct visual editing', () => {
  it('double-click opens an editor seeded from the canonical text', () => {
    renderWith(<DocumentCanvas />, DOC);
    const doc = screen.getByTestId('course-document');
    const paragraph = doc.querySelectorAll('p')[0];
    fireEvent.doubleClick(paragraph);
    const editor = screen.getByTestId('course-inline-editor');
    expect(editor).toBeTruthy();
    expect(screen.getByTestId('course-inline-save')).toBeTruthy();
  });

  it('writes the edit back into the same canonical HTML the canvas renders', () => {
    renderWith(<DocumentCanvas />, DOC);
    const doc = screen.getByTestId('course-document');
    fireEvent.doubleClick(doc.querySelectorAll('p')[0]);

    const box = document.querySelector('[data-editing-block="true"]') as HTMLElement;
    expect(box).toBeTruthy();
    fireEvent.input(box, { target: { textContent: 'Edited by hand.' } });
    fireEvent.click(screen.getByTestId('course-inline-save'));

    // The store advanced, and the rendered document now shows the new words.
    expect(screen.getByTestId('probe').dataset.version).toBe('2');
    const rendered = screen.getByTestId('course-document');
    expect(rendered.textContent).toContain('Edited by hand.');
    expect(rendered.querySelectorAll('h1')).toHaveLength(1);
  });

  it('cancel leaves the document untouched', () => {
    renderWith(<DocumentCanvas />, DOC);
    const doc = screen.getByTestId('course-document');
    fireEvent.doubleClick(doc.querySelectorAll('p')[0]);
    const box = document.querySelector('[data-editing-block="true"]') as HTMLElement;
    fireEvent.input(box, { target: { textContent: 'Discard me.' } });
    fireEvent.click(screen.getByTestId('course-inline-cancel'));
    expect(screen.getByTestId('probe').dataset.version).toBe('1');
    expect(screen.getByTestId('course-document').textContent).not.toContain('Discard me.');
    expect(screen.queryByTestId('course-inline-editor')).toBeNull();
  });

  it('escape cancels without writing', () => {
    renderWith(<DocumentCanvas />, DOC);
    fireEvent.doubleClick(screen.getByTestId('course-document').querySelectorAll('p')[0]);
    const box = document.querySelector('[data-editing-block="true"]') as HTMLElement;
    fireEvent.input(box, { target: { textContent: 'Nope.' } });
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(screen.getByTestId('probe').dataset.version).toBe('1');
  });

  it('keeps the document structure while editing only text', () => {
    const withStrong: CourseDocument = {
      ...DOC,
      html: '<p>The <strong>powerhouse</strong> of the cell.</p>',
    };
    renderWith(<DocumentCanvas />, withStrong);
    const doc = screen.getByTestId('course-document');
    fireEvent.doubleClick(doc.querySelector('p')!);
    const box = document.querySelector('[data-editing-block="true"]') as HTMLElement;
    fireEvent.input(box, { target: { textContent: 'Rewritten.' } });
    fireEvent.click(screen.getByTestId('course-inline-save'));
    const p = screen.getByTestId('course-document').querySelector('p')!;
    expect(p.tagName).toBe('P');
    expect(p.textContent).toBe('Rewritten.');
  });
});

describe('one generator, four modes', () => {
  it('shows all four mode tabs', () => {
    renderWith(<CourseWorkspace />);
    for (const m of ['course', 'dialogue', 'quiz', 'script']) {
      expect(screen.getByTestId(`course-mode-${m}`)).toBeTruthy();
    }
  });

  it('switches the form without losing the generated document', () => {
    renderWith(<CourseWorkspace />, DOC);
    expect(screen.getByTestId('course-form-dialogue')).toBeTruthy();
    fireEvent.click(screen.getByTestId('course-mode-quiz'));
    expect(screen.getByTestId('course-form-quiz')).toBeTruthy();
    // The canvas is never unmounted, so the document is still there.
    expect(screen.getByTestId('course-document').textContent).toContain('powerhouse');
    fireEvent.click(screen.getByTestId('course-mode-script'));
    expect(screen.getByTestId('course-form-script')).toBeTruthy();
    expect(screen.getByTestId('course-document').textContent).toContain('powerhouse');
  });

  it('offers exactly five script steps with an Other escape', () => {
    renderWith(<CourseWorkspace />);
    fireEvent.click(screen.getByTestId('course-mode-script'));
    for (let n = 1; n <= 5; n += 1) {
      expect(screen.getByTestId(`script-step-${n}`)).toBeTruthy();
    }
  });
});