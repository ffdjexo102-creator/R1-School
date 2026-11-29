/**
 * Responsive 16:9 viewport math, zoom/pan transforms, resize handles, rotation
 * snapping, and magnetic snap guides tests.
 */

import { describe, expect, it } from '@jest/globals';

import {
  clampPan,
  clampZoom,
  computeFitViewport,
  computeResizedBounds,
  computeSnapPosition,
  screenDeltaToSlideDelta,
  snapRotationAngle,
} from '../canvas-geometry';
import { SLIDE_HEIGHT, SLIDE_WIDTH } from '../elements';

describe('canvas-geometry', () => {
  it('computes exact 16:9 fit viewport for both portrait and landscape containers', () => {
    const portrait = computeFitViewport(390, 520, 16);
    expect(portrait.width).toBe(358);
    expect(Math.round(portrait.height * 100) / 100).toBe(Math.round((358 * 9) / 16 * 100) / 100);
    expect(portrait.scale).toBeCloseTo(portrait.width / SLIDE_WIDTH, 5);

    const landscape = computeFitViewport(680, 260, 16);
    expect(landscape.height).toBe(228);
    expect(Math.round(landscape.width)).toBe(Math.round((228 * 16) / 9));
  });

  it('maps screen drag deltas back to 1280x720 coordinates accurately across zoom levels', () => {
    const fit = computeFitViewport(672, 400, 16); // usable width = 640 -> scale = 0.5
    expect(fit.scale).toBeCloseTo(0.5, 4);

    // At 1x zoom, 50px screen drag = 100 slide units
    expect(screenDeltaToSlideDelta(50, 25, fit.scale, 1)).toEqual({ dx: 100, dy: 50 });
    // At 2x zoom, 50px screen drag = 50 slide units (zooming never alters slide geometry!)
    expect(screenDeltaToSlideDelta(50, 25, fit.scale, 2)).toEqual({ dx: 50, dy: 25 });
  });

  it('clamps zoom and resets pan when zoomed back to fit', () => {
    expect(clampZoom(0.1)).toBe(0.5);
    expect(clampZoom(5)).toBe(3);
    expect(clampPan(120, -80, 320, 180, 1, 360, 260)).toEqual({ x: 0, y: 0 });
  });

  it('resizes from corners & edges honoring minimum sizes and fixed aspect ratio', () => {
    const base = { x: 200, y: 200, w: 300, h: 160 };
    expect(computeResizedBounds(base, 'se', 50, 40, 40, 20, false)).toEqual({
      x: 200,
      y: 200,
      w: 350,
      h: 200,
    });
    expect(computeResizedBounds(base, 'nw', 400, 300, 40, 20, false)).toEqual({
      x: 460,
      y: 340,
      w: 40,
      h: 20,
    });
    const circle = { x: 100, y: 100, w: 120, h: 120 };
    const resizedCircle = computeResizedBounds(circle, 'se', 80, 20, 16, 16, true);
    expect(resizedCircle.w).toBe(resizedCircle.h);
    expect(resizedCircle.w).toBe(200);
  });

  it('snaps rotation near 45-degree increments and snaps moving elements to slide center & siblings', () => {
    expect(snapRotationAngle(3)).toBe(0);
    expect(snapRotationAngle(87)).toBe(90);
    expect(snapRotationAngle(-43)).toBe(-45);
    expect(snapRotationAngle(22)).toBe(22);

    const snappedCenter = computeSnapPosition(
      { x: SLIDE_WIDTH / 2 - 50 + 5, y: SLIDE_HEIGHT / 2 - 20 - 4, w: 100, h: 40 },
      [],
      10,
    );
    expect(snappedCenter.x).toBe(SLIDE_WIDTH / 2 - 50);
    expect(snappedCenter.y).toBe(SLIDE_HEIGHT / 2 - 20);
    expect(snappedCenter.guides).toHaveLength(2);
  });
});
