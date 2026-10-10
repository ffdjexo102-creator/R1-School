// @vitest-environment jsdom

// ─── Autosave status: a change reverted inside the debounce window ──────────
// Hiding a slide and unhiding it before the 2s flush leaves a document that
// is byte-identical to what the server already holds. The flush correctly
// sends nothing — but it used to return without touching the status, so the
// Studio sat in "Dirty" indefinitely (the header masked it behind the stale
// "Saved …" time). Flushing a no-op must report 'saved'.

import React from 'react';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PresentationStoreProvider, usePresentationStore } from './store';
import { createPresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';
import { useAutosave } from './useAutosave';

vi.mock('@/lib/presentations/client', () => ({
  loadLocalDraft: vi.fn(async () => null),
  saveLocalDraft: vi.fn(async () => {}),
  savePresentationRemote: vi.fn(async () => {}),
  saveSharedPresentation: vi.fn(async () => {}),
}));

import {
  loadLocalDraft,
  saveLocalDraft,
  savePresentationRemote,
} from '@/lib/presentations/client';

function Harness() {
  const api = usePresentationStore();
  const { status } = useAutosave('qa-deck');
  const slideId = api.doc.slides[0]?.id ?? '';
  return (
    <div>
      <span data-testid="save-status">{status}</span>
      <button
        onClick={() =>
          api.dispatch({ type: 'rename_slide', label: 'x', payload: { slideId, name: 'Changed' } })
        }
      >
        rename
      </button>
      <button
        onClick={() =>
          api.dispatch({ type: 'rename_slide', label: 'x', payload: { slideId, name: 'Slide' } })
        }
      >
        rename-back
      </button>
    </div>
  );
}

function seeded(): Presentation {
  const doc = createPresentation('Autosave deck');
  return {
    ...doc,
    slides: [
      {
        id: 'slide-1',
        name: 'Slide',
        background: { fill: '#ffffff' },
        transition: 'fade',
        buildMode: 'auto',
        notes: '',
        hidden: false,
        elements: [],
        groups: [],
      },
    ],
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

function setup() {
  render(
    <PresentationStoreProvider initial={seeded()}>
      <Harness />
    </PresentationStoreProvider>,
  );
}

describe('useAutosave reverted-change status', () => {
  it('saves once after a real change', async () => {
    setup();
    fireEvent.click(screen.getByText('rename'));
    expect(screen.getByTestId('save-status').textContent).toBe('dirty');
    await act(async () => {
      vi.advanceTimersByTime(2500);
    });
    expect(savePresentationRemote).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('save-status').textContent).toBe('saved');
  });

  it('reports saved — not stuck dirty — when the change is reverted before the flush', async () => {
    setup();
    fireEvent.click(screen.getByText('rename'));
    fireEvent.click(screen.getByText('rename-back'));
    expect(screen.getByTestId('save-status').textContent).toBe('dirty');
    await act(async () => {
      vi.advanceTimersByTime(2500);
    });
    // Nothing to send: the server already holds this exact document.
    expect(savePresentationRemote).not.toHaveBeenCalled();
    expect(saveLocalDraft).toHaveBeenCalled();
    expect(screen.getByTestId('save-status').textContent).toBe('saved');
  });
});
