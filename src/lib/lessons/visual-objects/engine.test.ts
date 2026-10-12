// ─── VisualObjectEngine tests ────────────────────────────────────────────────
import { describe, it, expect } from 'vitest';
import {
  applyLocalRefinement,
  buildVisualRefinePrompt,
  canRedo,
  canUndo,
  createHistory,
  detectVisualNeed,
  normalizeVisualBlock,
  pushHistory,
  redoHistory,
  undoHistory,
} from './engine';
import { validateVisualBlock, validateVisuals } from './types';

const TIMELINE = {
  type: 'timeline',
  data: {
    title: 'Ottoman Empire',
    events: [
      { id: 'e1', label: 'Foundation', date: '1299', description: 'Osman I founds the beylik.' },
      { id: 'e2', label: 'Conquest of Constantinople', date: '1453', description: 'Mehmed II takes the city.', milestone: true },
      { id: 'e3', label: 'Control of Egypt and Syria', date: '1517', description: 'Selim I expands south.' },
    ],
  },
};

const GRAPH = {
  type: 'graph',
  data: {
    title: 'Food web',
    nodes: [
      { id: 'n1', label: 'Grass' },
      { id: 'n2', label: 'Rabbit' },
      { id: 'n3', label: 'Fox' },
    ],
    edges: [
      { id: 'g1', from: 'n1', to: 'n2', relationship: 'eaten-by' },
      { id: 'g2', from: 'n2', to: 'n3', relationship: 'eaten-by' },
    ],
  },
};

describe('validateVisualBlock', () => {
  it('accepts a well-formed timeline', () => {
    const block = validateVisualBlock(TIMELINE);
    expect(block.type).toBe('timeline');
    if (block.type === 'timeline') expect(block.data.events).toHaveLength(3);
  });

  it('rejects raw SVG/HTML markup', () => {
    expect(() =>
      validateVisualBlock({
        type: 'timeline',
        data: { title: 'X', events: [{ id: 'a', label: '<svg>evil</svg>' }, { id: 'b', label: 'ok' }] },
      }),
    ).toThrow(/structured/i);
  });

  it('rejects coordinate/rendering keys', () => {
    expect(() =>
      validateVisualBlock({
        type: 'graph',
        data: {
          title: 'X',
          nodes: [
            { id: 'n1', label: 'A', x: 10, y: 20 },
            { id: 'n2', label: 'B' },
          ],
          edges: [{ id: 'e1', from: 'n1', to: 'n2' }],
        },
      }),
    ).toThrow(/forbidden/i);
  });

  it('rejects edges pointing at unknown nodes', () => {
    expect(() =>
      validateVisualBlock({
        type: 'graph',
        data: {
          title: 'X',
          nodes: [
            { id: 'n1', label: 'A' },
            { id: 'n2', label: 'B' },
          ],
          edges: [{ id: 'e1', from: 'n1', to: 'ghost' }],
        },
      }),
    ).toThrow(/unknown node/);
  });

  it('tolerates empty edges as an intermediate editing state, still checks references', () => {
    const block = validateVisualBlock({
      type: 'graph',
      data: { title: 'X', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [] },
    });
    expect(block.type).toBe('graph');
  });
});

describe('validateVisuals (safe fallback)', () => {
  it('drops malformed entries instead of throwing', () => {
    const out = validateVisuals([TIMELINE, { type: 'timeline', data: { title: '', events: [] } }, GRAPH]);
    expect(out).toHaveLength(2);
  });

  it('returns [] for non-arrays and caps at 3', () => {
    expect(validateVisuals(null)).toEqual([]);
    expect(validateVisuals([TIMELINE, TIMELINE, TIMELINE, TIMELINE])).toHaveLength(3);
  });
});

describe('detectVisualNeed', () => {
  it('suggests timeline for chronological content', () => {
    const hint = detectVisualNeed('Create a lesson about the Ottoman Empire and its chronological history from 1299.');
    expect(hint.visual_type).toBe('timeline');
  });

  it('suggests diagram for processes and graph for relationships', () => {
    expect(detectVisualNeed('Explain the step-by-step process of photosynthesis').visual_type).toBe('diagram');
    expect(detectVisualNeed('Describe the relationship between producers and consumers in a food web').visual_type).toBe('graph');
  });

  it('returns none for plain explanatory text', () => {
    const hint = detectVisualNeed('Explain what a noun is with a few simple examples.');
    expect(hint.visual_need).toBe('none');
    expect(hint.visual_type).toBeNull();
  });
});

describe('normalizeVisualBlock', () => {
  it('fills missing ids and stamps version 1', () => {
    const block = normalizeVisualBlock({
      type: 'timeline',
      data: { title: 'T', events: [{ label: 'A', date: '1' }, { label: 'B', date: '2' }] },
    });
    expect(block.version).toBe(1);
    if (block.type === 'timeline') {
      expect(block.data.events[0].id).toMatch(/event-1/);
      expect(block.data.events[1].id).toMatch(/event-2/);
    }
  });
});

describe('history (undo/redo/versioning)', () => {
  it('bumps versions and supports undo/redo round-trips', () => {
    const initial = validateVisualBlock(TIMELINE);
    let h = createHistory(initial);
    expect(h.present.version).toBe(1);
    expect(canUndo(h)).toBe(false);

    const edited = applyLocalRefinement(h.present, { op: 'retitle', title: 'Ottomans v2' });
    h = pushHistory(h, edited);
    expect(h.present.version).toBe(2);
    expect(canUndo(h)).toBe(true);

    h = undoHistory(h);
    if (h.present.type === 'timeline') expect(h.present.data.title).toBe('Ottoman Empire');
    expect(canRedo(h)).toBe(true);

    h = redoHistory(h);
    if (h.present.type === 'timeline') expect(h.present.data.title).toBe('Ottomans v2');
  });

  it('undo with empty past is a no-op', () => {
    const h = createHistory(validateVisualBlock(GRAPH));
    expect(undoHistory(h)).toBe(h);
  });
});

describe('applyLocalRefinement', () => {
  it('removes events and keeps timeline valid', () => {
    const block = validateVisualBlock(TIMELINE);
    const next = applyLocalRefinement(block, { op: 'remove_event', id: 'e1' });
    if (next.type === 'timeline') {
      expect(next.data.events).toHaveLength(2);
      expect(next.data.events.find((e) => e.id === 'e1')).toBeUndefined();
    } else throw new Error('wrong type');
  });

  it('reorders events with move_event', () => {
    const block = validateVisualBlock(TIMELINE);
    const next = applyLocalRefinement(block, { op: 'move_event', id: 'e1', direction: 1 });
    if (next.type === 'timeline') expect(next.data.events[1].id).toBe('e1');
    else throw new Error('wrong type');
  });

  it('removing a graph node cascades to its edges', () => {
    const block = validateVisualBlock(GRAPH);
    const next = applyLocalRefinement(block, { op: 'remove_node', id: 'n2' });
    if (next.type === 'graph') {
      expect(next.data.nodes).toHaveLength(2);
      expect(next.data.edges).toHaveLength(0);
    } else throw new Error('wrong type');
  });
});

describe('buildVisualRefinePrompt', () => {
  it('forbids markup in the refine contract', () => {
    const block = validateVisualBlock(TIMELINE);
    const { systemPrompt, userPrompt } = buildVisualRefinePrompt(block, 'Add the fall of Constantinople.', 'en');
    expect(systemPrompt).toMatch(/NEVER emit SVG, HTML/);
    expect(userPrompt).toContain('Add the fall of Constantinople.');
  });
});
