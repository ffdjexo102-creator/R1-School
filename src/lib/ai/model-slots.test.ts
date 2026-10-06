import { describe, expect, it } from 'vitest';
import {
  MODEL_SLOT_COUNT,
  hasDuplicateModelSlots,
  isUsableModelSlot,
  normalizeModelSlot,
  orderModelSlotRows,
  planModelSlotSync,
  type ModelSlotRow,
} from './model-slots';

function row(id: string, modelId: string, sortOrder: number): ModelSlotRow {
  return { id, modelId, sortOrder };
}

describe('model slot values', () => {
  it('normalizes whitespace and caps the length', () => {
    expect(normalizeModelSlot('  llama   3.3 70b  ')).toBe('llama 3.3 70b');
    expect(normalizeModelSlot(undefined as unknown as string)).toBe('');
    expect(normalizeModelSlot('x'.repeat(400))).toHaveLength(200);
  });

  it('treats blank slots as unusable rather than an empty model ID', () => {
    expect(isUsableModelSlot('   ')).toBe(false);
    expect(isUsableModelSlot('gemini-3.1-pro')).toBe(true);
  });

  it('detects duplicates only among filled slots', () => {
    expect(hasDuplicateModelSlots(['a', 'b', 'c'])).toBe(false);
    expect(hasDuplicateModelSlots(['a', '', 'a'])).toBe(true);
    expect(hasDuplicateModelSlots(['  a ', 'a', 'b'])).toBe(true);
    expect(hasDuplicateModelSlots(['', '', ''])).toBe(false);
  });
});

describe('planModelSlotSync', () => {
  it('keeps three slots in MODEL_SLOT_COUNT and never plans more', () => {
    expect(MODEL_SLOT_COUNT).toBe(3);
    const plan = planModelSlotSync([], ['a', 'b', 'c', 'd', 'e']);
    expect(plan.creates).toEqual([
      { modelId: 'a', sortOrder: 0 },
      { modelId: 'b', sortOrder: 1 },
      { modelId: 'c', sortOrder: 2 },
    ]);
    expect(plan.deleteIds).toEqual([]);
    expect(plan.patches).toEqual([]);
  });

  it('leaves untouched rows alone so their identity survives a save', () => {
    const rows = [row('r1', 'a', 0), row('r2', 'b', 1), row('r3', 'c', 2)];
    const plan = planModelSlotSync(rows, ['a', 'b', 'c']);
    expect(plan).toEqual({ deleteIds: [], patches: [], creates: [] });
  });

  it('deletes removed IDs first so a rewrite never trips the unique index', () => {
    const rows = [row('r1', 'a', 0), row('r2', 'b', 1)];
    const plan = planModelSlotSync(rows, ['b', 'a']);
    // Same two IDs swapped: nothing is created, nothing is deleted.
    expect(plan.creates).toEqual([]);
    expect(plan.deleteIds).toEqual([]);
    expect(plan.patches).toEqual([
      { id: 'r2', sortOrder: 0 },
      { id: 'r1', sortOrder: 1 },
    ]);

    const rewrite = planModelSlotSync(rows, ['a', 'zzz']);
    expect(rewrite.deleteIds).toEqual(['r2']);
    expect(rewrite.creates).toEqual([{ modelId: 'zzz', sortOrder: 1 }]);
    // The kept row is not patched when its position already matches.
    expect(rewrite.patches).toEqual([]);
  });

  it('clears every row when all three inputs are emptied', () => {
    const rows = [row('r1', 'a', 0), row('r2', 'b', 1), row('r3', 'c', 2)];
    const plan = planModelSlotSync(rows, ['', '  ', '']);
    expect(plan.deleteIds).toEqual(['r1', 'r2', 'r3']);
    expect(plan.creates).toEqual([]);
    expect(plan.patches).toEqual([]);
  });

  it('ignores rows beyond the three slots and duplicate inputs', () => {
    const rows = [row('r1', 'a', 0), row('r2', 'b', 1), row('r3', 'c', 2), row('r4', 'extra', 3)];
    const plan = planModelSlotSync(rows, ['a', 'a', 'zzz']);
    expect(plan.deleteIds).toEqual(['r2', 'r3']);
    expect(plan.creates).toEqual([{ modelId: 'zzz', sortOrder: 1 }]);
    expect(plan.creates.filter((create) => create.modelId === 'a')).toHaveLength(0);
    expect(plan.patches).toEqual([]);
    // The out-of-slot row is never touched by this UI.
    expect(plan.deleteIds).not.toContain('r4');
  });

  it('trims a saved value before comparing it with the stored row', () => {
    const rows = [row('r1', 'gemini-3.1-pro', 0)];
    const plan = planModelSlotSync(rows, ['  gemini-3.1-pro  ']);
    expect(plan).toEqual({ deleteIds: [], patches: [], creates: [] });
  });
});

describe('orderModelSlotRows', () => {
  it('sorts by sort order and keeps source order for ties', () => {
    const rows = [row('c', 'c', 2), row('a', 'a', 0), row('b', 'b', 1), row('a2', 'a', 0)];
    expect(orderModelSlotRows(rows).map((entry) => entry.id)).toEqual(['a', 'a2', 'b', 'c']);
  });
});
