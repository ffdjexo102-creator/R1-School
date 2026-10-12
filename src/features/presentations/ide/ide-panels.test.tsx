// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Explorer } from './ExplorerPanel';
import { CodingContextPanel } from './ContextPanel';
import { PresentationStoreProvider, usePresentationStore } from '../store';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';

/**
 * Three shapes the explorer must handle honestly: a legacy native-only slide,
 * a sourced slide, and a slide with a deck story. Nothing here invents data.
 */
function seeded(): Presentation {
  let doc = createPresentation('IDE deck');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'Legacy' } });
  doc = applyCommand(doc, {
    type: 'set_slide_source',
    label: 'src',
    payload: {
      slideId: doc.slides[0].id,
      source: {
        html: '<h1 data-r1-id="title-main">Hello</h1>',
        css: '.title{color:#065f46}',
        js: '',
      },
    },
  });
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'Native' } });
  doc = applyCommand(doc, {
    type: 'set_deck_story',
    label: 'story',
    payload: { story: { audience: 'First-year students', tone: 'direct' } },
  });
  return doc;
}

let doc: Presentation;

function Probe() {
  const { selection } = usePresentationStore();
  return <div data-testid="probe" data-slide={selection.slideId ?? ''} />;
}

function renderWith(ui: React.ReactNode) {
  return render(
    <PresentationStoreProvider initial={doc}>
      <Probe />
      {ui}
    </PresentationStoreProvider>,
  );
}

beforeEach(() => {
  doc = seeded();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('presentation source explorer', () => {
  it('derives the tree from the document, one folder per slide', () => {
    renderWith(
      <Explorer activeSlideId={doc.slides[0].id} activeFile="html" onOpenFile={() => {}} isDirty={() => false} />,
    );
    expect(screen.getByTestId('ide-explorer')).toBeTruthy();
    expect(screen.getByTestId('explorer-slides')).toBeTruthy();
    expect(screen.getByTestId('explorer-slide-1')).toBeTruthy();
    expect(screen.getByTestId('explorer-slide-2')).toBeTruthy();
  });

  it('exposes the three virtual files of the active slide', () => {
    renderWith(
      <Explorer activeSlideId={doc.slides[0].id} activeFile="html" onOpenFile={() => {}} isDirty={() => false} />,
    );
    for (const f of ['html', 'css', 'js']) {
      const row = screen.getByTestId(`explorer-file-1-${f}`);
      expect(row.textContent).toBeTruthy();
    }
  });

  it('marks the active slide and file', () => {
    renderWith(
      <Explorer activeSlideId={doc.slides[0].id} activeFile="css" onOpenFile={() => {}} isDirty={() => false} />,
    );
    expect(screen.getByTestId('explorer-slide-1').getAttribute('data-active')).toBe('true');
    expect(screen.getByTestId('explorer-slide-2').getAttribute('data-active')).toBeNull();
    expect(screen.getByTestId('explorer-file-1-css').getAttribute('data-active')).toBe('true');
    expect(screen.getByTestId('explorer-file-1-html').getAttribute('data-active')).toBeNull();
  });

  it('selects the slide in the store when its row is clicked', () => {
    renderWith(
      <Explorer activeSlideId={doc.slides[0].id} activeFile="html" onOpenFile={() => {}} isDirty={() => false} />,
    );
    const second = screen.getByTestId('explorer-slide-2');
    fireEvent.click(within(second as HTMLElement).getByText(/02 Native/));
    expect(screen.getByTestId('probe').dataset.slide).toBe(doc.slides[1].id);
  });

  it('reports which virtual file was opened', () => {
    const onOpenFile = vi.fn();
    renderWith(
      <Explorer activeSlideId={doc.slides[0].id} activeFile="html" onOpenFile={onOpenFile} isDirty={() => false} />,
    );
    fireEvent.click(within(screen.getByTestId('explorer-file-1-js') as HTMLElement).getByText('script.js'));
    expect(onOpenFile).toHaveBeenCalledWith(doc.slides[0].id, 'js');
  });

  it('shows the deck story that is actually stored', () => {
    renderWith(
      <Explorer activeSlideId={doc.slides[0].id} activeFile="html" onOpenFile={() => {}} isDirty={() => false} />,
    );
    expect(screen.getByTestId('explorer-story')).toBeTruthy();
    const audience = screen.getByTestId('explorer-story-audience');
    expect(audience.textContent).toContain('First-year students');
  });

  it('marks a slide with no source layer instead of implying it has one', () => {
    renderWith(
      <Explorer activeSlideId={doc.slides[0].id} activeFile="html" onOpenFile={() => {}} isDirty={() => false} />,
    );
    // The second slide is native-only, so it says so rather than showing an
    // empty file list as if it were the truth.
    fireEvent.click(
      within(screen.getByTestId('explorer-slide-2') as HTMLElement).getByLabelText('Expand 02 Native'),
    );
    expect(screen.getAllByTestId('explorer-native-only').length).toBeGreaterThan(0);
  });

  it('shows a dirty dot for a slide with unsaved buffer edits', () => {
    renderWith(
      <Explorer
        activeSlideId={doc.slides[0].id}
        activeFile="html"
        onOpenFile={() => {}}
        isDirty={(id) => id === doc.slides[0].id}
      />,
    );
    const row = within(screen.getByTestId('explorer-slide-1') as HTMLElement).getByText(/01 Legacy/);
    expect(row.parentElement?.querySelector('[data-testid="explorer-dirty"]')).toBeTruthy();
  });
});

describe('Coding Mode slide context panel', () => {
  it('reports the real revision, sizes and semantic ids', () => {
    renderWith(<CodingContextPanel />);
    const panel = screen.getByTestId('coding-context');
    expect(within(panel).getByText(/v1/)).toBeTruthy(); // seeded source is revision 1
    expect(within(panel).getByText(/title-main/)).toBeTruthy();
  });

  it('states plainly that a native-only slide has no source layer', () => {
    let bare = createPresentation('Bare');
    bare = applyCommand(bare, { type: 'create_slide', label: 's', payload: { name: 'Bare' } });
    doc = bare;
    renderWith(<CodingContextPanel />);
    const panel = screen.getByTestId('coding-context');
    expect(panel.textContent).toContain('no source layer');
  });
});
