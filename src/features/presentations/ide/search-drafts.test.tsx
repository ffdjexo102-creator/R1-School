// @vitest-environment jsdom

// ─── Coding Mode search tracks unsaved buffers ───────────────────────────────
// The search panel must find what the editor shows. When a slide has an open
// draft with unsaved text, the draft wins over the canonical source; without a
// draft the canonical source is searched exactly as before.

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { SearchPanel } from './SearchPanel';
import { PresentationStoreProvider } from '../store';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';

function seeded(): Presentation {
  let doc = createPresentation('Search deck');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
  doc = applyCommand(doc, {
    type: 'set_slide_source',
    label: 'src',
    payload: {
      slideId: doc.slides[0].id,
      source: { html: '<p>Canonical hello</p>', css: '', js: '' },
    },
  });
  return doc;
}

function renderSearch(doc: Presentation, query: string, drafts?: Record<string, { html: string; css: string; js: string }>) {
  return render(
    <PresentationStoreProvider initial={doc}>
      <SearchPanel query={query} onQueryChange={() => {}} onOpen={() => {}} drafts={drafts} />
    </PresentationStoreProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('search panel draft awareness', () => {
  it('finds canonical text when no draft is open', () => {
    const doc = seeded();
    renderSearch(doc, 'Canonical');
    expect(screen.getByTestId('ide-search-count').textContent).toContain('1 result');
    expect(screen.getAllByTestId('ide-search-hit')).toHaveLength(1);
  });

  it('finds unsaved draft text that the canonical source does not contain', () => {
    const doc = seeded();
    const drafts = {
      [doc.slides[0].id]: { html: '<p>Draft zebracorn</p>', css: '', js: '' },
    };
    renderSearch(doc, 'zebracorn', drafts);
    expect(screen.getByTestId('ide-search-count').textContent).toContain('1 result');
    expect(screen.getAllByTestId('ide-search-hit')).toHaveLength(1);
  });

  it('does not report canonical text the draft already rewrote', () => {
    const doc = seeded();
    const drafts = {
      [doc.slides[0].id]: { html: '<p>Draft zebracorn</p>', css: '', js: '' },
    };
    renderSearch(doc, 'Canonical', drafts);
    expect(screen.getByTestId('ide-search-count').textContent).toContain('0 results');
  });
});
