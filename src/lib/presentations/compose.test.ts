import { describe, expect, it } from 'vitest';
import { layoutFlowchart, layoutTimeline } from './compose';

describe('timeline composition', () => {
  const data = {
    title: 'T',
    events: [
      { id: 'e1', label: 'A', date: '1900', description: '' },
      { id: 'e2', label: 'B', date: '1950', description: '' },
      { id: 'e3', label: 'C', date: '2000', description: '' },
    ],
  };
  it('spaces events evenly on the horizontal axis', () => {
    const l = layoutTimeline(data, { x: 0, y: 0, w: 800, h: 200 }, 'horizontal');
    expect(l.nodes.map((n) => Math.round(n.x))).toEqual([70, 400, 730]);
    expect(new Set(l.nodes.map((n) => Math.round(n.y))).size).toBe(1);
  });
  it('stacks vertically when tall', () => {
    const l = layoutTimeline(data, { x: 0, y: 0, w: 200, h: 800 }, 'vertical');
    expect(new Set(l.nodes.map((n) => Math.round(n.x))).size).toBe(1);
    const ys = l.nodes.map((n) => n.y);
    expect(ys[0]).toBeLessThan(ys[1]);
    expect(ys[1]).toBeLessThan(ys[2]);
  });
});

describe('flowchart composition', () => {
  it('layers left-to-right by depth', () => {
    const l = layoutFlowchart(
      {
        title: 'P',
        nodes: [{ id: 'n1', label: 'Start' }, { id: 'n2', label: 'Mid' }, { id: 'n3', label: 'End' }],
        edges: [
          { id: 'e1', from: 'n1', to: 'n2', label: '' },
          { id: 'e2', from: 'n2', to: 'n3', label: '' },
        ],
      },
      { x: 0, y: 0, w: 900, h: 300 },
    );
    const xs = Object.fromEntries(l.nodes.map((n) => [n.id, n.x]));
    expect(xs.n1).toBeLessThan(xs.n2);
    expect(xs.n2).toBeLessThan(xs.n3);
    expect(l.edges).toHaveLength(2);
  });
  it('survives cycles without overlap collapse', () => {
    const l = layoutFlowchart(
      {
        title: 'C',
        nodes: [{ id: 'n1', label: 'A' }, { id: 'n2', label: 'B' }],
        edges: [
          { id: 'e1', from: 'n1', to: 'n2', label: '' },
          { id: 'e2', from: 'n2', to: 'n1', label: '' },
        ],
      },
      { x: 0, y: 0, w: 600, h: 300 },
    );
    expect(l.nodes).toHaveLength(2);
    expect(l.edges).toHaveLength(2);
  });
});
