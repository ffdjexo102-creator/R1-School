// @vitest-environment jsdom

// ─── Coding Mode drafts survive the workspace unmounting ────────────────────
// Switching Studio between slide and code mode unmounts CodingWorkspace. The
// unsaved source buffers used to die with it, silently discarding everything
// typed but not applied. Buffers now live in CodingDraftsProvider (above the
// mode switch), so unmounting and remounting the editor must preserve them.

import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PresentationStoreProvider, usePresentationStore } from '../store';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';
import { CodingDraftsProvider } from './coding-drafts';
import { useCodingSource } from './coding-buffer';

afterEach(() => cleanup());

function seeded(): Presentation {
  let doc = createPresentation('Draft deck');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
  doc = applyCommand(doc, {
    type: 'set_slide_source',
    label: 'src',
    payload: { slideId: doc.slides[0].id, source: { html: '<p>Canonical</p>', css: '', js: '' } },
  });
  return doc;
}

/** A stand-in for CodingWorkspace: mounts the hook, exposes it, unmounts. */
function Editor({ slideId, onApi }: { slideId: string; onApi: (s: ReturnType<typeof useCodingSource>) => void }) {
  const source = useCodingSource(slideId);
  onApi(source);
  return <span data-testid="editor-text">{source.text('html')}</span>;
}

describe('coding drafts across unmounts', () => {
  it('preserves an unsaved edit when the editor unmounts and remounts', () => {
    const doc = seeded();
    const slideId = doc.slides[0].id;
    let api: ReturnType<typeof useCodingSource> | null = null;
    const tree = render(
      <PresentationStoreProvider initial={doc}>
        <CodingDraftsProvider>
          <Editor slideId={slideId} onApi={(s) => { api = s; }} />
        </CodingDraftsProvider>
      </PresentationStoreProvider>,
    );
    expect(screen.getByTestId('editor-text').textContent).toBe('<p>Canonical</p>');

    act(() => {
      api!.edit('html', '<p>Unsaved author edit</p>');
    });
    expect(screen.getByTestId('editor-text').textContent).toBe('<p>Unsaved author edit</p>');

    // Slide mode: the workspace (and its hook instance) unmounts.
    tree.rerender(
      <PresentationStoreProvider initial={doc}>
        <CodingDraftsProvider>
          <span>slide mode</span>
        </CodingDraftsProvider>
      </PresentationStoreProvider>,
    );

    // Back to Coding Mode: a fresh hook instance over the same provider.
    tree.rerender(
      <PresentationStoreProvider initial={doc}>
        <CodingDraftsProvider>
          <Editor slideId={slideId} onApi={(s) => { api = s; }} />
        </CodingDraftsProvider>
      </PresentationStoreProvider>,
    );
    expect(screen.getByTestId('editor-text').textContent).toBe('<p>Unsaved author edit</p>');
    expect(api!.dirty).toBe(true);
  });

  it('a fresh provider starts with clean buffers (no cross-deck leakage)', () => {
    const doc = seeded();
    const slideId = doc.slides[0].id;
    let api: ReturnType<typeof useCodingSource> | null = null;
    const first = render(
      <PresentationStoreProvider initial={doc}>
        <CodingDraftsProvider>
          <Editor slideId={slideId} onApi={(s) => { api = s; }} />
        </CodingDraftsProvider>
      </PresentationStoreProvider>,
    );
    act(() => {
      api!.edit('html', '<p>Unsaved author edit</p>');
    });
    first.unmount();

    // Another deck mounts its own provider: the old draft must not follow.
    render(
      <PresentationStoreProvider initial={doc}>
        <CodingDraftsProvider>
          <Editor slideId={slideId} onApi={(s) => { api = s; }} />
        </CodingDraftsProvider>
      </PresentationStoreProvider>,
    );
    expect(screen.getByTestId('editor-text').textContent).toBe('<p>Canonical</p>');
    expect(api!.dirty).toBe(false);
  });

  it('prunes the buffer when its slide is deleted', () => {
    const doc = seeded();
    const slideId = doc.slides[0].id;
    let api: ReturnType<typeof useCodingSource> | null = null;
    const tree = render(
      <PresentationStoreProvider initial={doc}>
        <CodingDraftsProvider>
          <Editor slideId={slideId} onApi={(s) => { api = s; }} />
        </CodingDraftsProvider>
      </PresentationStoreProvider>,
    );
    act(() => {
      api!.edit('html', '<p>Unsaved author edit</p>');
    });
    expect(api!.draftFor(slideId)).not.toBeNull();

    // Delete the slide through the store; the dead buffer must go with it.
    tree.rerender(
      <PresentationStoreProvider initial={doc}>
        <CodingDraftsProvider>
          <Deleter slideId={slideId} />
          <Editor slideId={slideId} onApi={(s) => { api = s; }} />
        </CodingDraftsProvider>
      </PresentationStoreProvider>,
    );
    expect(api!.draftFor(slideId)).toBeNull();
  });
});

function Deleter({ slideId }: { slideId: string }) {
  const { dispatch } = usePresentationStore();
  React.useEffect(() => {
    dispatch({ type: 'delete_slide', label: 'qa', payload: { slideId } });
  }, [dispatch, slideId]);
  return null;
}
