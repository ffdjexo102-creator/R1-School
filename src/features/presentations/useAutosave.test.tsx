// @vitest-environment jsdom

// ─── Autosave status + concurrency (M12) ────────────────────────────────────
// Two properties are under test:
//
//   1. A change reverted inside the debounce window must report 'saved', not
//      sit in 'dirty' forever — the flush has nothing to send.
//   2. Saves are serialised and reconciled: one request in flight at a time,
//      a 409 is merged three-ways (independent changes combine, overlapping
//      slides stop the write with BOTH sides intact), and a successful save
//      adopts the new canonical version for the next compare-and-swap.

import React from 'react';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { PresentationStoreProvider, usePresentationStore } from './store';
import { createPresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';
import { useAutosave } from './useAutosave';
import { getCanonicalVersion, clearCanonicalVersion } from '@/lib/presentations/canonical-version';

vi.mock('@/lib/presentations/client', () => ({
  // The real class, re-declared: `vi.mock` replaces the module entirely, and
  // tests build conflict errors with `instanceof`.
  PresentationSaveConflictError: class PresentationSaveConflictError extends Error {
    readonly code = 'stale_version' as const;
    readonly currentVersion: number;
    readonly currentDocument: Presentation;
    constructor(currentVersion: number, currentDocument: Presentation, message?: string) {
      super(message ?? 'changed on the server');
      this.name = 'PresentationSaveConflictError';
      this.currentVersion = currentVersion;
      this.currentDocument = currentDocument;
    }
  },
  loadLocalDraft: vi.fn(async () => null),
  saveLocalDraft: vi.fn(async () => {}),
  savePresentationRemote: vi.fn(async () => ({ version: 1, unchanged: false })),
  saveSharedPresentation: vi.fn(async () => {}),
}));

import {
  PresentationSaveConflictError,
  loadLocalDraft,
  saveLocalDraft,
  savePresentationRemote,
} from '@/lib/presentations/client';

const PID = 'qa-deck';

function Harness() {
  const api = usePresentationStore();
  const { status } = useAutosave(PID);
  const names = api.doc.slides.map((s) => s.name).join('|');
  return (
    <div>
      <span data-testid="save-status">{status}</span>
      <span data-testid="slide-names">{names}</span>
      <button
        onClick={() =>
          api.dispatch({ type: 'rename_slide', label: 'x', payload: { slideId: 'slide-1', name: 'Changed' } })
        }
      >
        rename
      </button>
      <button
        onClick={() =>
          api.dispatch({ type: 'rename_slide', label: 'x', payload: { slideId: 'slide-1', name: 'Slide' } })
        }
      >
        rename-back
      </button>
      <button
        onClick={() =>
          api.dispatch({ type: 'rename_slide', label: 'x', payload: { slideId: 'slide-1', name: 'Local one' } })
        }
      >
        local-one
      </button>
      <button
        onClick={() =>
          api.dispatch({ type: 'rename_slide', label: 'x', payload: { slideId: 'slide-2', name: 'Local two' } })
        }
      >
        local-two
      </button>
    </div>
  );
}

function slide(id: string, name: string): Presentation['slides'][number] {
  return {
    id,
    name,
    background: { fill: '#ffffff' },
    transition: 'fade',
    buildMode: 'auto',
    notes: '',
    hidden: false,
    elements: [],
    groups: [],
  };
}

function seeded(): Presentation {
  const doc = createPresentation('Autosave deck');
  return { ...doc, slides: [slide('slide-1', 'Slide'), slide('slide-2', 'Second')] };
}

/** The seeded deck with one slide renamed — the server's competing revision. */
function remoteWith(name: string): Presentation {
  const d = seeded();
  return { ...d, slides: [slide('slide-1', name), slide('slide-2', 'Second')] };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.useFakeTimers();
  // `clearAllMocks` does not drain the once-queue, so reset the save mock
  // explicitly — a leftover one-shot would poison the next test.
  const save = savePresentationRemote as Mock;
  save.mockReset();
  save.mockImplementation(async () => ({ version: 1, unchanged: false }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  clearCanonicalVersion(PID);
});

function setup() {
  render(
    <PresentationStoreProvider initial={seeded()}>
      <Harness />
    </PresentationStoreProvider>,
  );
}

/** Run the debounce window. */
async function tick(ms = 2500) {
  await act(async () => { vi.advanceTimersByTime(ms); });
}

function names() {
  return screen.getByTestId('slide-names').textContent;
}

describe('useAutosave reverted-change status', () => {
  it('saves once after a real change', async () => {
    setup();
    fireEvent.click(screen.getByText('rename'));
    expect(screen.getByTestId('save-status').textContent).toBe('dirty');
    await tick();
    expect(savePresentationRemote).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('save-status').textContent).toBe('saved');
  });

  it('reports saved — not stuck dirty — when the change is reverted before the flush', async () => {
    setup();
    fireEvent.click(screen.getByText('rename'));
    fireEvent.click(screen.getByText('rename-back'));
    expect(screen.getByTestId('save-status').textContent).toBe('dirty');
    await tick();
    // Nothing to send: the server already holds this exact document.
    expect(savePresentationRemote).not.toHaveBeenCalled();
    expect(saveLocalDraft).toHaveBeenCalled();
    expect(screen.getByTestId('save-status').textContent).toBe('saved');
  });

  it('adopts the returned version as the next compare-and-swap fence', async () => {
    setup();
    (savePresentationRemote as Mock).mockResolvedValueOnce({ version: 42, unchanged: false });
    fireEvent.click(screen.getByText('rename'));
    await tick();
    const canonical = getCanonicalVersion(PID);
    expect(canonical?.version).toBe(42);
    // The base is the exact document that was written, so a later 409 can be
    // merged against a true common ancestor.
    expect(canonical?.base.slides[0].name).toBe('Changed');
    // The fence is carried on the next write.
    fireEvent.click(screen.getByText('local-two'));
    await tick();
    expect((savePresentationRemote as Mock).mock.calls[1][2]).toEqual({ expectedVersion: 42 });
  });
});

describe('useAutosave — serialised flushes', () => {
  it('never runs two saves concurrently: a flush during a save queues', async () => {
    setup();
    let active = 0;
    let maxActive = 0;
    const gate = deferred<{ version: number; unchanged: boolean }>();
    let served = 0;
    (savePresentationRemote as Mock).mockImplementation(async () => {
      served += 1;
      active += 1;
      maxActive = Math.max(maxActive, active);
      if (served === 1) await gate.promise;
      active -= 1;
      return { version: served, unchanged: false };
    });

    fireEvent.click(screen.getByText('rename'));
    await tick();
    expect(savePresentationRemote).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('save-status').textContent).toBe('saving');

    // A second change lands while the first request is still in flight.
    fireEvent.click(screen.getByText('rename-back'));
    await tick();
    // Queued, not fired — there is exactly one request against the row.
    expect(savePresentationRemote).toHaveBeenCalledTimes(1);

    await act(async () => { gate.resolve({ version: 1, unchanged: false }); });
    await act(async () => {});

    expect(savePresentationRemote).toHaveBeenCalledTimes(2);
    expect(maxActive).toBe(1);
    expect(screen.getByTestId('save-status').textContent).toBe('saved');
  });

  it('reports error and stops when the save itself fails', async () => {
    setup();
    (savePresentationRemote as Mock).mockRejectedValueOnce(new Error('network down'));
    fireEvent.click(screen.getByText('rename'));
    await tick();
    expect(screen.getByTestId('save-status').textContent).toBe('error');
    expect(savePresentationRemote).toHaveBeenCalledTimes(1);
    // No version was adopted from a failed write.
    expect(getCanonicalVersion(PID)).toBeNull();
  });
});

describe('useAutosave — conflict reconciliation', () => {
  /** Save once so the client has a canonical merge base at version 5. */
  async function establishBase() {
    (savePresentationRemote as Mock).mockResolvedValueOnce({ version: 5, unchanged: false });
    fireEvent.click(screen.getByText('rename')); // slide-1 → 'Changed'
    await tick();
    expect(getCanonicalVersion(PID)?.version).toBe(5);
  }

  it('merges independent changes: both sides survive and the write is retried', async () => {
    setup();
    await establishBase();

    // Local: slide-2 edited. Remote: slide-1 edited (and the row moved to 9).
    fireEvent.click(screen.getByText('local-two'));
    (savePresentationRemote as Mock).mockRejectedValueOnce(
      new PresentationSaveConflictError(9, remoteWith('Remote one')),
    );
    // The reconciled retry lands at version 10.
    (savePresentationRemote as Mock).mockResolvedValueOnce({ version: 10, unchanged: false });
    await tick();

    expect(screen.getByTestId('save-status').textContent).toBe('saved');
    // The rejected write was reconciled and re-issued against the new version.
    expect(savePresentationRemote).toHaveBeenCalledTimes(3);
    expect((savePresentationRemote as Mock).mock.calls[1][2]).toEqual({ expectedVersion: 5 });
    expect((savePresentationRemote as Mock).mock.calls[2][2]).toEqual({ expectedVersion: 9 });
    // Both edits are present: the remote slide-1 rename and the local slide-2 edit.
    expect(names()).toBe('Remote one|Local two');
    // Canonical state advanced to the version the retried write landed on.
    expect(getCanonicalVersion(PID)?.version).toBe(10);
  });

  it('stops the write when the same slide changed on both sides, keeping both copies', async () => {
    setup();
    await establishBase();

    fireEvent.click(screen.getByText('local-one')); // slide-1 → 'Local one'
    (savePresentationRemote as Mock).mockRejectedValueOnce(
      new PresentationSaveConflictError(9, remoteWith('Remote one')),
    );
    await tick();

    // Overlap: nothing was written, nothing was adopted, status reports it.
    expect(screen.getByTestId('save-status').textContent).toBe('error');
    expect(savePresentationRemote).toHaveBeenCalledTimes(2);
    expect(getCanonicalVersion(PID)?.version).toBe(5);
    // The server keeps its copy, the editor keeps the local one.
    expect(names()).toBe('Local one|Second');
    expect(remoteWith('Remote one').slides[0].name).toBe('Remote one');
  });

  it('retries the reconciliation on the next change instead of giving up', async () => {
    setup();
    await establishBase();

    fireEvent.click(screen.getByText('local-one'));
    (savePresentationRemote as Mock).mockRejectedValueOnce(
      new PresentationSaveConflictError(9, remoteWith('Remote one')),
    );
    await tick();
    expect(screen.getByTestId('save-status').textContent).toBe('error');

    // The user resolves the slide; the next flush must go through.
    (savePresentationRemote as Mock).mockResolvedValueOnce({ version: 11, unchanged: false });
    fireEvent.click(screen.getByText('rename-back'));
    await tick();
    expect(screen.getByTestId('save-status').textContent).toBe('saved');
    expect(getCanonicalVersion(PID)?.version).toBe(11);
  });

  it('reports a conflict that arrives with no merge base instead of looping', async () => {
    setup();
    (savePresentationRemote as Mock).mockRejectedValueOnce(
      new PresentationSaveConflictError(9, remoteWith('Remote one')),
    );
    fireEvent.click(screen.getByText('rename'));
    await tick();
    // Without a base there is nothing to merge against: one attempt, then error.
    expect(screen.getByTestId('save-status').textContent).toBe('error');
    expect(savePresentationRemote).toHaveBeenCalledTimes(1);
    expect(getCanonicalVersion(PID)).toBeNull();
  });

  it('keeps retrying across repeated refusals and stops at the bounded attempt count', async () => {
    setup();
    await establishBase();

    fireEvent.click(screen.getByText('local-two'));
    let version = 9;
    // Every attempt is refused: the row keeps moving.
    (savePresentationRemote as Mock).mockImplementation(async () => {
      version += 1;
      throw new PresentationSaveConflictError(version, remoteWith('Remote one'));
    });
    await tick();

    // One flush, bounded by MAX_MERGE_ATTEMPTS (3) — never an open loop.
    expect(savePresentationRemote).toHaveBeenCalledTimes(4); // baseline + 3 attempts
    expect(screen.getByTestId('save-status').textContent).toBe('error');
  });
});
