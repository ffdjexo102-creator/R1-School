/**
 * R1 CAD — store behavior tests (vitest).
 * Covers redo, empty-history no-ops, invalid-transaction rejection,
 * and no-op edits leaving history untouched.
 */
import { describe, expect, it } from 'vitest';
import { rectangle } from './examples';
import { SketchStore } from './store';

function editedStore() {
  const store = new SketchStore(rectangle());
  store.transact((d) => {
    d.entities.push({ id: 'p-test', type: 'point', x: 5, y: 5, construction: false });
  });
  return store;
}

describe('r1-cad store behavior', () => {
  it('redo restores the state that undo removed', () => {
    const store = editedStore();
    const edited = JSON.stringify(store.document);
    expect(store.undo()).toBe(true);
    expect(JSON.stringify(store.document)).not.toBe(edited);
    expect(store.redo()).toBe(true);
    expect(JSON.stringify(store.document)).toBe(edited);
  });

  it('undo/redo with empty history report false and keep state', () => {
    const store = new SketchStore(rectangle());
    const before = JSON.stringify(store.document);
    expect(store.undo()).toBe(false);
    expect(store.redo()).toBe(false);
    expect(JSON.stringify(store.document)).toBe(before);
  });

  it('a new edit clears the redo stack', () => {
    const store = editedStore();
    store.undo();
    store.transact((d) => {
      d.entities.push({ id: 'p-other', type: 'point', x: 9, y: 9, construction: false });
    });
    expect(store.redo()).toBe(false);
  });

  it('invalid input is rejected with a recorded error, document unchanged', () => {
    const store = new SketchStore(rectangle());
    const before = JSON.stringify(store.document);
    expect(store.replace({ nope: true })).toBe(false);
    expect(store.lastError).not.toBeNull();
    expect(JSON.stringify(store.document)).toBe(before);
  });

  it('a no-op transaction does not grow history', () => {
    const store = new SketchStore(rectangle());
    expect(store.transact(() => {})).toBe(true);
    expect(store.past).toHaveLength(0);
  });
});
