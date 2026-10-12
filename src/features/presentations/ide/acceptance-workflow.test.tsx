// @vitest-environment jsdom

// ─── Real-world acceptance: generate → visual edit → Coding Mode → save ─────
// One genuine workflow end to end through the same store both modes share:
// build a realistic deck, edit a slide visually, switch to Coding Mode for a
// source-level change, verify the rendered slide reflects it, switch back,
// save and reopen, verify the final content and the export. Then an invalid
// source edit must be reported and recover safely.
//
// NOTE on generation: production slide generation runs through the AI agent
// (`/api/presentations/agent` → Gemini), which needs network access to the
// model endpoint. That leg is covered by the agent pipeline unit tests, not
// here: this workflow builds the same canonical document through the same
// validated `applyCommand` pipeline the agent writes through.

import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { PresentationStoreProvider, usePresentationStore } from '../store';
import { SlideSourceView } from '../ElementView';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';
import { validatePresentation } from '@/lib/presentations/validator';
import { parsePortableDocument } from '@/lib/presentations/portable';
import { exportStandaloneHtml } from '@/lib/presentations/export-html';
import { useCodingSource } from './coding-buffer';

afterEach(() => {
  cleanup();
});

/** A realistic three-slide deck, as the generator would land it. */
function generatedDeck(): Presentation {
  let doc = createPresentation('Photosynthesis for first-years');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'Title' } });
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'Process' } });
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'Summary' } });
  const [title, process, summary] = doc.slides;
  doc = applyCommand(doc, {
    type: 'set_slide_source', label: 'src',
    payload: {
      slideId: title.id,
      source: { html: '<div><h1 data-r1-id="title-main">Photosynthesis</h1><p>How plants eat sunlight</p></div>', css: '', js: '' },
    },
  });
  doc = applyCommand(doc, {
    type: 'set_slide_source', label: 'src',
    payload: {
      slideId: process.id,
      source: { html: '<div><h2>Light reactions</h2><p>Chlorophyll captures photons.</p></div>', css: '', js: '' },
    },
  });
  doc = applyCommand(doc, {
    type: 'add_element', label: 'visual',
    payload: { slideId: process.id, kind: 'heading', x: 96, y: 96, w: 600, h: 80 },
  });
  doc = applyCommand(doc, {
    type: 'set_slide_transition', label: 'motion',
    payload: { slideId: process.id, transition: 'push' },
  });
  doc = applyCommand(doc, {
    type: 'set_slide_transition', label: 'motion',
    payload: { slideId: summary.id, transition: 'wipe' },
  });
  return doc;
}

describe('acceptance workflow', () => {
  it('visual edit → Coding Mode edit → save/reopen → export, then invalid recovery', () => {
    const doc = generatedDeck();
    expect(validatePresentation(doc).valid).toBe(true);

    // Open the generated presentation in the editor: one store, both modes.
    const slideId = doc.slides[1].id;
    const mounted = renderHook(
      () => ({ source: useCodingSource(slideId), store: usePresentationStore() }),
      { wrapper: ({ children }) => <PresentationStoreProvider initial={doc}>{children}</PresentationStoreProvider> },
    );
    const result = mounted.result;

    // 3. Modify a slide visually (same command the canvas dispatches).
    const heading = result.current.store.doc.slides[1].elements.find((e) => e.kind === 'heading');
    expect(heading).toBeDefined();
    act(() => {
      result.current.store.dispatch({
        type: 'update_text', label: 'Edit text',
        payload: {
          slideId,
          elementId: heading!.id,
          text: {
            paragraphs: [{ id: '', runs: [{ text: 'Light reactions, visually retitled' }] }],
            alignment: 'start', lineHeight: 1.2, letterSpacing: 0, overflow: 'visible', autoFit: false,
          },
        },
      });
    });
    expect(JSON.stringify(result.current.store.doc.slides[1].elements)).toContain('visually retitled');

    // 4. Switch to Coding Mode and make a source-level change.
    act(() => {
      result.current.source.edit('html', '<div><h2>Light reactions, source edited</h2><p>Chlorophyll captures photons.</p></div>');
    });
    let outcome!: ReturnType<typeof result.current.source.apply>;
    act(() => {
      outcome = result.current.source.apply();
    });
    expect(outcome.kind).toBe('applied');

    // 5. The rendered slide reflects the change (real renderer, not a mock).
    const updated = result.current.store.doc.slides[1];
    const { unmount } = render(<SlideSourceView slide={updated} />);
    expect(screen.getByText('Light reactions, source edited')).toBeTruthy();
    unmount();

    // 6. Switch back to visual editing: the change is preserved.
    expect(result.current.store.doc.slides[1].source?.html).toContain('source edited');
    expect(result.current.store.doc.slides[1].elements.some((e) =>
      JSON.stringify(e).includes('visually retitled'),
    )).toBe(true);
    expect(result.current.source.dirty).toBe(false);

    // 7–8. Save and reopen: portable round-trip validates like live state.
    const saved = JSON.parse(JSON.stringify(result.current.store.doc)) as unknown;
    const reopened = parsePortableDocument(saved);
    expect(reopened.ok).toBe(true);
    if (reopened.ok) {
      expect(reopened.doc.slides[1].source?.html).toContain('source edited');
      expect(validatePresentation(reopened.doc).valid).toBe(true);
      const html = exportStandaloneHtml(reopened.doc);
      expect(html).toContain('source edited');
      expect(html).toContain('Photosynthesis');
    }

    // Invalid source edit: reported, nothing written, editor recovers.
    act(() => {
      result.current.source.edit('js', 'fetch("https://evil.test")');
    });
    let bad!: ReturnType<typeof result.current.source.apply>;
    act(() => {
      bad = result.current.source.apply();
    });
    expect(bad.kind).toBe('blocked');
    expect(result.current.store.doc.slides[1].source?.js ?? '').not.toContain('fetch');
    expect(
      result.current.source.diagnostics.some((d) => d.severity === 'error' && d.blocking),
    ).toBe(true);
    act(() => {
      result.current.source.reload();
    });
    expect(result.current.source.dirty).toBe(false);
  });
});
