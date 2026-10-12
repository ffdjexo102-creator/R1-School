// @vitest-environment jsdom

// ─── Coding Mode buffer sync: clean adopts, dirty is preserved ───────────────
// A Coding Mode draft must adopt a canonical change it did not author (agent
// commit, undo, another tab) when the user has no unsaved edits — otherwise
// every AI commit leaves the editor stale behind a false conflict. When the
// user DOES have unsaved edits, the draft must be preserved and the conflict
// surfaced, never silently overwritten.

import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PresentationStoreProvider, usePresentationStore } from '../store';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';
import { useCodingSource } from './coding-buffer';

function seeded(): Presentation {
  let doc = createPresentation('Sync deck');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
  doc = applyCommand(doc, {
    type: 'set_slide_source',
    label: 'src',
    payload: { slideId: doc.slides[0].id, source: { html: '<p>Original</p>', css: '', js: '' } },
  });
  return doc;
}

function mount(doc: Presentation) {
  const slideId = doc.slides[0].id;
  return renderHook(
    () => ({ source: useCodingSource(slideId), store: usePresentationStore() }),
    {
      wrapper: ({ children }) => (
        <PresentationStoreProvider initial={doc}>{children}</PresentationStoreProvider>
      ),
    },
  );
}

/** Build the document the store would hold after an external author commits. */
function externallyCommitted(doc: Presentation, html: string): Presentation {
  return applyCommand(doc, {
    type: 'set_slide_source',
    label: 'AI: rewrite',
    payload: { slideId: doc.slides[0].id, source: { html, css: '', js: '' } },
  });
}

describe('coding buffer external sync', () => {
  it('adopts an external commit when the buffer has no unsaved edits', () => {
    const doc = seeded();
    const { result } = mount(doc);
    expect(result.current.source.text('html')).toBe('<p>Original</p>');

    const next = externallyCommitted(
      result.current.store.doc,
      '<div><h1>Agent rewrite</h1></div>',
    );
    act(() => {
      result.current.store.commitExternal(next, 'AI: rewrite');
    });

    expect(result.current.source.text('html')).toBe('<div><h1>Agent rewrite</h1></div>');
    expect(result.current.source.conflict).toBeNull();
    expect(result.current.source.dirty).toBe(false);
  });

  it('preserves unsaved edits and reports a conflict instead of overwriting', () => {
    const doc = seeded();
    const { result } = mount(doc);

    act(() => {
      result.current.source.edit('html', '<p>My unsaved edit</p>');
    });
    expect(result.current.source.dirty).toBe(true);

    const next = externallyCommitted(
      result.current.store.doc,
      '<div><h1>Agent rewrite</h1></div>',
    );
    act(() => {
      result.current.store.commitExternal(next, 'AI: rewrite');
    });

    expect(result.current.source.text('html')).toBe('<p>My unsaved edit</p>');
    expect(result.current.source.conflict).not.toBeNull();
  });

  it('applies against fresh analysis even before debounced diagnostics land', () => {
    const doc = seeded();
    const { result } = mount(doc);

    // A banned call is a blocking error. Apply must refuse it synchronously —
    // it may not wait for the 220ms debounced Problems list to catch up.
    act(() => {
      result.current.source.edit('js', 'fetch("https://evil.test")');
    });
    let outcome!: ReturnType<typeof result.current.source.apply>;
    act(() => {
      outcome = result.current.source.apply();
    });
    expect(outcome.kind).toBe('blocked');
    expect(result.current.store.doc.slides[0].source?.js ?? '').not.toContain('fetch');
  });
});
