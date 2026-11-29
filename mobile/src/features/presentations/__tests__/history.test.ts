/**
 * Undo / Redo document history stack unit tests.
 */

import { describe, expect, it } from '@jest/globals';

import type { DeckDocument } from '../deck-api';
import {
  canRedoHistory,
  canUndoHistory,
  createHistory,
  lastHistoryLabel,
  MAX_HISTORY,
  pushHistory,
  redoHistory,
  undoHistory,
} from '../history';

function mkDoc(title: string): DeckDocument {
  return { schemaVersion: 3, id: 'd1', title, ownerId: 'u1', slides: [] };
}

describe('history stack', () => {
  it('supports push, undo, redo, branch reset, and no-op identical pushes', () => {
    let h = createHistory(mkDoc('v0'));
    expect(canUndoHistory(h)).toBe(false);
    expect(canRedoHistory(h)).toBe(false);

    // Identical push is a no-op
    h = pushHistory(h, mkDoc('v0'), 'noop');
    expect(canUndoHistory(h)).toBe(false);

    h = pushHistory(h, mkDoc('v1'), 'first edit');
    h = pushHistory(h, mkDoc('v2'), 'second edit');
    expect(canUndoHistory(h)).toBe(true);
    expect(lastHistoryLabel(h)).toBe('second edit');
    expect(h.present.title).toBe('v2');

    h = undoHistory(h);
    expect(h.present.title).toBe('v1');
    expect(canRedoHistory(h)).toBe(true);

    h = redoHistory(h);
    expect(h.present.title).toBe('v2');
    expect(canRedoHistory(h)).toBe(false);

    // Undo then new branch clears redo
    h = undoHistory(h);
    h = pushHistory(h, mkDoc('v1b'), 'branch');
    expect(canRedoHistory(h)).toBe(false);
    expect(h.present.title).toBe('v1b');
  });

  it('caps history at MAX_HISTORY entries', () => {
    let h = createHistory(mkDoc('0'));
    for (let i = 1; i <= MAX_HISTORY + 15; i += 1) {
      h = pushHistory(h, mkDoc(String(i)), `edit ${i}`);
    }
    expect(h.past.length).toBe(MAX_HISTORY);
    expect(h.present.title).toBe(String(MAX_HISTORY + 15));
  });
});
