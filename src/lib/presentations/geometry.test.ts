import { describe, expect, it } from 'vitest';
import {
  alignElements,
  applyGroupMove,
  childOffsets,
  clampGeometry,
  clampPolygonSides,
  computeGuides,
  distributeElements,
  equalSpacingGaps,
  polygonPoints,
  unionBounds,
} from './geometry';

describe('geometry engine', () => {
  it('clamps to min/max constraints', () => {
    expect(clampGeometry({ w: 10, h: 10, constraints: { minWidth: 80, minHeight: 32 } }, 10, 10)).toEqual({ w: 80, h: 32 });
    expect(clampGeometry({ w: 10, h: 10, constraints: { maxWidth: 100 } }, 500, 10)).toEqual({ w: 100, h: 10 });
    expect(clampGeometry({ w: 10, h: 10, constraints: {} }, -5, 0)).toEqual({ w: 1, h: 1 });
  });

  it('aligns left edges', () => {
    const els = [
      { id: 'a', kind: 'rect', x: 0, y: 0, w: 100, h: 50, layerIndex: 0 },
      { id: 'b', kind: 'rect', x: 300, y: 200, w: 100, h: 50, layerIndex: 1 },
    ] as never as Parameters<typeof alignElements>[0];
    const moves = alignElements(els, 'left');
    expect(moves.b.x).toBe(0);
    expect(moves.b.y).toBe(200);
  });

  it('distributes three elements evenly', () => {
    const els = [
      { id: 'a', kind: 'rect', x: 0, y: 0, w: 50, h: 50, layerIndex: 0 },
      { id: 'b', kind: 'rect', x: 200, y: 0, w: 50, h: 50, layerIndex: 1 },
      { id: 'c', kind: 'rect', x: 400, y: 0, w: 50, h: 50, layerIndex: 2 },
    ] as never as Parameters<typeof distributeElements>[0];
    const moves = distributeElements(els, 'horizontal');
    expect(moves.b.x).toBe(200 - 25 + 25 - 25 + 25); // centered between a and c
    expect(Object.keys(moves)).toEqual(['b']);
  });

  it('detects slide-center guides while dragging', () => {
    // Element centered horizontally on a 1280 slide.
    const dragged = { id: 'd', x: 640 - 100, y: 100, w: 200, h: 100 };
    const res = computeGuides(dragged, []);
    expect(res.dx).toBe(0);
    expect(res.guides.some((g) => g.orientation === 'vertical' && g.kind === 'slide-center')).toBe(true);
  });

  it('snaps to sibling edges', () => {
    const dragged = { id: 'd', x: 303, y: 100, w: 100, h: 100 };
    const res = computeGuides(dragged, [{ id: 's', x: 100, y: 100, w: 200, h: 100 }]);
    // Sibling right edge at 300, dragged left at 303 → snap -3.
    expect(res.dx).toBe(-3);
  });

  it('computes union bounds and group moves', () => {
    const box = unionBounds([{ x: 10, y: 20, w: 100, h: 50 }, { x: 200, y: 100, w: 60, h: 60 }]);
    expect(box).toEqual({ x: 10, y: 20, w: 250, h: 140 });
    const group = { bounds: box };
    const offs = childOffsets(group as never, [{ id: 'a', x: 10, y: 20 }, { id: 'b', x: 200, y: 100 }]);
    const moved = applyGroupMove({ ...box, x: 30, y: 40 }, offs);
    expect(moved.a).toEqual({ x: 30, y: 40 });
    expect(moved.b).toEqual({ x: 220, y: 120 });
  });

  it('detects even spacing', () => {
    const els = [
      { id: 'a', x: 0, y: 0, w: 50, h: 50 },
      { id: 'b', x: 100, y: 0, w: 50, h: 50 },
      { id: 'c', x: 200, y: 0, w: 50, h: 50 },
    ];
    expect(equalSpacingGaps(els, 'horizontal').even).toBe(true);
  });

  it('clamps polygon side counts to 3–12', () => {
    expect(clampPolygonSides(6)).toBe(6);
    expect(clampPolygonSides(3)).toBe(3);
    expect(clampPolygonSides(12)).toBe(12);
    expect(clampPolygonSides(2)).toBe(3);
    expect(clampPolygonSides(99)).toBe(12);
    expect(clampPolygonSides(Number.NaN)).toBe(6);
    expect(clampPolygonSides(undefined)).toBe(6);
    expect(clampPolygonSides(4.9)).toBe(4);
  });

  it('generates deterministic pointy-top polygon vertices', () => {
    // Triangle: apex at top centre, base along the bottom.
    expect(polygonPoints(3)).toBe('50,0 93.3,75 6.7,75');
    // Square: axis-aligned, starting at top centre.
    expect(polygonPoints(4)).toBe('50,0 100,50 50,100 0,50');
    // Hexagon vertex count and first/last vertices.
    const hex = polygonPoints(6).split(' ');
    expect(hex).toHaveLength(6);
    expect(hex[0]).toBe('50,0');
    // Non-square boxes inscribe an ellipse, not a circle.
    expect(polygonPoints(4, 200, 100)).toBe('100,0 200,50 100,100 0,50');
    // Out-of-range sides clamp instead of throwing.
    expect(polygonPoints(99).split(' ')).toHaveLength(12);
  });
});
