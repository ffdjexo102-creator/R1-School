import { describe, expect, it } from 'vitest';
import { applyCommand } from './ops';
import { reflowGroup, stackLayout } from './layout';
import { createPresentation } from './schema';
import type { PresentationElement } from './schema';

function el(id: string, x: number, y: number, w: number, h: number, layerIndex: number): PresentationElement {
  return {
    id, kind: 'rect', x, y, w, h, rotation: 0, layerIndex,
    locked: false, hidden: false, constraints: {}, appearance: {}, metadata: {},
  };
}

describe('stack layout', () => {
  it('stacks rows left-to-right with gaps', () => {
    const moves = stackLayout(
      [el('a', 500, 300, 100, 50, 0), el('b', 0, 0, 100, 50, 1)],
      { direction: 'row', gap: 20, align: 'start' },
    );
    // Union box starts at x=0; order follows layerIndex (a first).
    expect(moves.a).toEqual({ x: 0, y: 0 });
    expect(moves.b).toEqual({ x: 120, y: 0 });
  });

  it('centers columns', () => {
    const moves = stackLayout(
      [el('a', 0, 0, 100, 40, 0), el('b', 0, 0, 200, 40, 1)],
      { direction: 'column', gap: 10, align: 'center' },
    );
    // Union box is {0,0,200,40}; center alignment offsets within it.
    expect(moves.a.x).toBe(50);
    expect(moves.b.x).toBe(0);
    expect(moves.b.y).toBe(25);
  });

  it('reflows groups from recorded intent', () => {
    const kids = [el('a', 0, 0, 100, 50, 0), el('b', 0, 0, 100, 50, 1)];
    const out = reflowGroup(
      { id: 'grp-1', slideId: 's', children: ['a', 'b'], transform: { x: 0, y: 0, rotation: 0 }, bounds: { x: 10, y: 10, w: 400, h: 200 }, locked: false, hidden: false, layout: { direction: 'row', gap: 10, align: 'start' }, metadata: {} },
      kids,
    );
    expect(out.a).toEqual({ x: 10, y: 10 });
    expect(out.b).toEqual({ x: 120, y: 10 });
  });

  it('stacks via command and records group intent', () => {
    let doc = createPresentation('T');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: {} });
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'rect' } });
    doc = applyCommand(doc, { type: 'add_element', label: 'b', payload: { slideId, kind: 'rect' } });
    const ids = doc.slides[0].elements.map((e) => e.id);
    doc = applyCommand(doc, { type: 'group', label: 'g', payload: { slideId, elementIds: ids } });
    doc = applyCommand(doc, { type: 'stack', label: 'st', payload: { slideId, elementIds: ids, direction: 'column', gap: 8, align: 'start' } });
    expect(doc.slides[0].groups[0].layout?.direction).toBe('column');
    const [a, b] = doc.slides[0].elements;
    expect(b.y).toBe(a.y + a.h + 8);
  });
});
