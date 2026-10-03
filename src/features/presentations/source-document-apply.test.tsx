// @vitest-environment jsdom

// ─── HTML Mode: Apply a pasted document, refuse a destructive one ───────────
// The source panel is the second Apply surface. It must reach the same
// decisions as Coding Mode: a pasted document becomes the slide's scene minus
// the document shell, and a paste the allowlist refuses is reported instead of
// silently emptying the slide.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SlideSourceEditor } from './SourceEditor';
import { PresentationStoreProvider, usePresentationStore } from './store';
import { StudioContext } from './Studio';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation, createSlide } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';

// jsdom has no ResizeObserver; the fit-scale measurement only needs it to
// exist, the preview keeps its initial scale.
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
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

const DOCUMENT = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><style>h1 { color: red; }</style></head>
<body><div class="hero"><h1>Hello</h1><p>World</p></div></body>
</html>`;

function seeded(): Presentation {
  const slide = createSlide('S1');
  slide.source = { html: '<p>Original</p>', css: '', js: '', sourceVersion: 1 };
  return { ...createPresentation('Deck'), slides: [slide] };
}

function Probe() {
  const { doc } = usePresentationStore();
  return (
    <div
      data-testid="probe"
      data-html={doc.slides[0]?.source?.html ?? ''}
      data-version={String(doc.slides[0]?.source?.sourceVersion ?? 0)}
    />
  );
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

function htmlField(): HTMLTextAreaElement {
  return screen.getAllByRole('textbox')[0] as HTMLTextAreaElement;
}

describe('Apply on a pasted HTML document', () => {
  it('previews the document body immediately, before Apply', () => {
    renderEditor(seeded());
    fireEvent.change(htmlField(), { target: { value: DOCUMENT } });

    const stage = screen.getByTestId('slide-source-live-preview');
    expect(stage.innerHTML).toContain('Hello');
    expect(stage.innerHTML).toContain('World');
    // The document shell is not slide markup.
    expect(stage.innerHTML).not.toContain('<meta');
    // Nothing committed yet.
    expect(screen.getByTestId('probe').dataset.html).toBe('<p>Original</p>');
  });

  it('commits the body as the scene, without the doctype', () => {
    renderEditor(seeded());
    fireEvent.change(htmlField(), { target: { value: DOCUMENT } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    const stored = screen.getByTestId('probe').dataset.html ?? '';
    expect(stored).toContain('<div class="hero"><h1>Hello</h1><p>World</p></div>');
    expect(stored).not.toContain('<!DOCTYPE');
    expect(screen.getByTestId('probe').dataset.version).toBe('2');
  });

  it('refuses a paste the allowlist refused and reports why', () => {
    renderEditor(seeded());
    fireEvent.change(htmlField(), { target: { value: '<iframe src="https://evil.test"></iframe>' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(screen.getByText(/None of your HTML survived sanitization/)).toBeTruthy();
    // The slide keeps its scene; erasure is never a side effect.
    expect(screen.getByTestId('probe').dataset.html).toBe('<p>Original</p>');
    expect(screen.getByTestId('probe').dataset.version).toBe('1');
  });

  it('applies an incomplete document instead of truncating it', () => {
    renderEditor(seeded());
    fireEvent.change(htmlField(), { target: { value: '<div class="a"><h1>Partial' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(screen.getByTestId('probe').dataset.html).toContain('Partial');
    expect(screen.getByText(/Applied as revision 2/)).toBeTruthy();
  });
});
