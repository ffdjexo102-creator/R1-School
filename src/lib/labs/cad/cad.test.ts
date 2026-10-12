/**
 * R1 CAD — integration regression tests (vitest).
 * Exercises the verbatim-ported solver core: the driven rectangle must
 * solve to tight independent residuals, and the store must support
 * undo around edits.
 */
import { describe, expect, it } from 'vitest';
import { emptyDocument } from './model';
import { rectangle } from './examples';
import { measureResiduals, solve } from './solver';
import { SketchStore } from './store';

describe('r1-cad solver parity', () => {
  it('driven rectangle solves to tight residuals', () => {
    const doc = rectangle();
    const result = solve(doc);
    expect(result.ok).toBe(true);
    const m = measureResiduals(result.document);
    expect(m.position).toBeLessThan(1e-6);
  });

  it('empty document carries no entities and solves trivially', () => {
    const doc = emptyDocument();
    expect(doc.entities).toHaveLength(0);
    const result = solve(doc);
    expect(result.ok).toBe(true);
  });

  it('store supports undo around document edits', () => {
    const store = new SketchStore(rectangle());
    const before = JSON.stringify(store.document);
    const ok = store.transact((d) => {
      d.entities.push({ id: 'p-test', type: 'point', x: 5, y: 5, construction: false });
    });
    expect(ok).toBe(true);
    expect(JSON.stringify(store.document)).not.toBe(before);
    expect(store.past.length).toBeGreaterThan(0);
    expect(store.undo()).toBe(true);
    expect(JSON.stringify(store.document)).toBe(before);
  });
});
