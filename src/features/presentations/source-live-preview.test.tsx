// @vitest-environment jsdom

// ─── Coding Mode: live preview of the draft ──────────────────────────────────
// The user must be able to see the slide change while they type, and what they
// see must be the SAME artifact the canvas will draw — not a second preview
// implementation. These tests pin both halves of that promise.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SlideSourceEditor } from './SourceEditor';
import { PresentationStoreProvider, usePresentationStore } from './store';
import { StudioContext } from './Studio';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation, createSlide } from '@/lib/presentations/schema';
import { SLIDE_HEIGHT, SLIDE_WIDTH } from '@/lib/presentations/schema';
import { slideSourceScope } from '@/lib/presentations/custom-code';
import type { Presentation } from '@/lib/presentations/schema';

// jsdom has no ResizeObserver; the fit-scale measurement only needs it to exist
// (the preview keeps its initial scale, which is still a true 1280x720 box).
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const studioContext = {
  presentationId: 'p-1',
  formatVersion: 1,
  cropId: null,
  setCropId: () => {},
  uploadFor: async () => null,
};

function seeded(source?: { html: string; css: string; js: string }): Presentation {
  const slide = createSlide('S1');
  if (source) {
    slide.source = { ...source, sourceVersion: 1 };
  }
  return { ...createPresentation('Deck'), slides: [slide] };
}

function Probe() {
  const { doc } = usePresentationStore();
  return <div data-testid="probe" data-has-source={String(Boolean(doc.slides[0]?.source))} data-html={doc.slides[0]?.source?.html ?? ''} />;
}

function renderEditor(doc: Presentation) {
  return render(
    <PresentationStoreProvider initial={doc}>
      <StudioContext.Provider value={studioContext}>
        <Probe />
        <SlideSourceEditor slideId={doc.slides[0].id} />
      </StudioContext.Provider>
    </PresentationStoreProvider>,
  );
}

describe('the live preview tracks the draft', () => {
  it('shows a 16:9 preview stage of the slide box', () => {
    renderEditor(seeded({ html: '<section class="slide"><h1>Hello</h1></section>', css: '', js: '' }));
    const stage = screen.getByTestId('slide-source-live-preview');
    expect(stage).toBeTruthy();
    // The slide box is reduced, never re-laid-out: 1280x720 scaled to fit.
    const inner = stage.querySelector<HTMLElement>('[style*="transform"]');
    expect(inner?.style.width).toBe(`${SLIDE_WIDTH}px`);
    expect(inner?.style.height).toBe(`${SLIDE_HEIGHT}px`);
  });

  it('renders the draft through the canonical source renderer, under the slide scope', () => {
    const doc = seeded({ html: '<section class="slide"><h1>Draft text</h1></section>', css: '', js: '' });
    renderEditor(doc);
    const stage = screen.getByTestId('slide-source-live-preview');
    const root = stage.querySelector(`[data-r1-slide-root]`);
    expect(root).toBeTruthy();
    expect(root?.className).toBe(slideSourceScope(doc.slides[0].id));
    expect(root?.innerHTML).toContain('Draft text');
  });

  it('previews unsaved edits immediately, before Apply', () => {
    const doc = seeded({ html: '<section class="slide"><h1>Original</h1></section>', css: '', js: '' });
    renderEditor(doc);
    const textarea = screen.getAllByRole('textbox')[0] as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '<section class="slide"><h1>Edited live</h1></section>' } });

    // The preview follows the buffer…
    const stage = screen.getByTestId('slide-source-live-preview');
    expect(stage.innerHTML).toContain('Edited live');
    // …while the document is still untouched, because Apply has not happened.
    expect(screen.getByTestId('probe').dataset.html).toContain('Original');
  });

  it('no preview is offered when the draft is not valid source', () => {
    const doc = seeded({ html: '<section class="slide"><h1>Fine</h1></section>', css: '', js: '' });
    renderEditor(doc);
    const textareas = screen.getAllByRole('textbox') as HTMLTextAreaElement[];
    // Behaviour that would reach the network is refused outright, so there is
    // nothing valid to show.
    fireEvent.change(textareas[2], { target: { value: "fetch('https://evil.test')" } });
    expect(screen.queryByTestId('slide-source-live-preview')).toBeNull();
  });

  it('an inline script in the draft is stripped from the preview, never mounted', () => {
    const doc = seeded({ html: '<section class="slide"><h1>Fine</h1></section>', css: '', js: '' });
    renderEditor(doc);
    const textarea = screen.getAllByRole('textbox')[0] as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '<section class="slide"><script>alert(1)</script><h1>Kept</h1></section>' } });

    const stage = screen.getByTestId('slide-source-live-preview');
    // The scene still renders, minus the executable element.
    expect(stage.innerHTML).toContain('Kept');
    expect(stage.querySelector('script')).toBeNull();
  });

  it('never executes the draft script in the editor', () => {
    const doc = seeded({ html: '<section class="slide"><h1>Safe</h1></section>', css: '', js: '' });
    renderEditor(doc);
    const stage = screen.getByTestId('slide-source-live-preview');
    // The scene layer is markup + scoped styles only; behaviour is not mounted here.
    expect(stage.querySelector('script')).toBeNull();
  });
});
