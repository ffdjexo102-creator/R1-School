// @vitest-environment jsdom
//
// Two-finger navigation maths shared by CAD Lab, Circuit Lab and Construction
// Lab. These functions decide what a pinch does to a camera, so the invariants
// worth pinning are: a single finger is never mistaken for a pinch, a
// degenerate frame cannot teleport the camera, the world point under the
// gesture midpoint stays pinned, and a mouse keeps its exact desktop
// hit-testing.

import { describe, expect, it } from 'vitest';
import {
  COARSE_POINTER_QUERY,
  TOUCH_HIT_RADIUS_PX,
  hitRadius,
  isCoarsePointerNow,
  pinchCameraDelta,
  pinchFrame,
  pinchRatio,
} from './gestures';

const pt = (clientX: number, clientY: number) => ({ clientX, clientY });
const RECT = { left: 0, top: 0, width: 400, height: 300 };

describe('pinchFrame', () => {
  it('reduces two pointers to their midpoint and separation', () => {
    const f = pinchFrame(pt(100, 200), pt(200, 300));
    expect(f).not.toBeNull();
    expect(f!.cx).toBe(150);
    expect(f!.cy).toBe(250);
    expect(f!.distance).toBeCloseTo(Math.hypot(100, 100), 10);
  });

  it('is symmetric in pointer order — swapping fingers cannot flip the result', () => {
    const a = pinchFrame(pt(10, 20), pt(90, 60));
    const b = pinchFrame(pt(90, 60), pt(10, 20));
    expect(b).toEqual(a);
  });

  it('returns null for a one-finger drag so the caller keeps pan behaviour', () => {
    expect(pinchFrame(pt(50, 50), undefined)).toBeNull();
    expect(pinchFrame(undefined, pt(50, 50))).toBeNull();
    expect(pinchFrame(undefined, undefined)).toBeNull();
  });

  it('reports zero distance, never NaN, for coincident fingers', () => {
    const f = pinchFrame(pt(120, 120), pt(120, 120));
    expect(f!.distance).toBe(0);
    expect(Number.isNaN(f!.distance)).toBe(false);
  });
});

describe('pinchRatio', () => {
  it('reports the multiplicative scale factor between frames', () => {
    const prev = { cx: 0, cy: 0, distance: 100 };
    const next = { cx: 0, cy: 0, distance: 150 };
    expect(pinchRatio(prev, next)).toBeCloseTo(1.5, 10);
  });

  it('is 1 for a pure two-finger pan at constant separation', () => {
    expect(pinchRatio({ cx: 0, cy: 0, distance: 80 }, { cx: 40, cy: 40, distance: 80 })).toBe(1);
  });

  it('treats a degenerate previous frame as no zoom instead of dividing by zero', () => {
    // Two fingers landing on the same pixel is real on a small phone. Dividing
    // here would send the camera to the zoom limits.
    const ratio = pinchRatio({ cx: 5, cy: 5, distance: 0 }, { cx: 5, cy: 5, distance: 90 });
    expect(ratio).toBe(1);
    expect(Number.isFinite(ratio)).toBe(true);
  });

  it('compounds across incremental frames (the bug that broke incremental pinch)', () => {
    // Pointer events arrive as many small steps. A caller that carries the new
    // scale forward must reach the same total as one big jump.
    const start = { cx: 0, cy: 0, distance: 100 };
    const step1 = { cx: 0, cy: 0, distance: 110 };
    const step2 = { cx: 0, cy: 0, distance: 121 };
    const compounded = 1 * pinchRatio(start, step1) * pinchRatio(step1, step2);
    const single = pinchRatio(start, step2);
    expect(compounded).toBeCloseTo(single, 10);
  });
});

describe('pinchCameraDelta', () => {
  const camera = { x: 0, y: 0, scale: 1 };

  it('pins the world point under the midpoint as the midpoint travels', () => {
    const prev = { cx: 100, cy: 100, distance: 100 };
    const next = { cx: 140, cy: 130, distance: 100 }; // pure pan, same zoom
    const out = pinchCameraDelta(prev, next, RECT, camera, 1);
    // A pure pan must move the camera by exactly the opposite midpoint delta,
    // otherwise the model slides out from under the fingers.
    expect(out.x).toBeCloseTo(-40, 10);
    expect(out.y).toBeCloseTo(-30, 10);
    expect(out.scale).toBe(1);
  });

  it('holds the anchor fixed through a pure zoom about that anchor', () => {
    const anchor = { cx: 200, cy: 150, distance: 100 };
    const zoomed = { cx: 200, cy: 150, distance: 200 }; // 2x, same midpoint
    const out = pinchCameraDelta(anchor, zoomed, RECT, camera, 2);
    expect(out.scale).toBe(2);

    // The real invariant: the WORLD point that was under the midpoint before the
    // zoom is still under it after. Asserting the camera offset instead would
    // bake in the arithmetic; this states what the user actually perceives.
    const worldBefore = { x: camera.x + (anchor.cx - RECT.left) / camera.scale, y: camera.y + (anchor.cy - RECT.top) / camera.scale };
    const worldAfter = { x: out.x + (zoomed.cx - RECT.left) / out.scale, y: out.y + (zoomed.cy - RECT.top) / out.scale };
    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 10);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 10);
  });

  it('accounts for an inset canvas rect', () => {
    const inset = { left: 30, top: 50, width: 400, height: 300 };
    const prev = { cx: 130, cy: 150, distance: 100 };
    const next = { cx: 130, cy: 150, distance: 100 };
    const out = pinchCameraDelta(prev, next, inset, camera, 1);
    // Same midpoint, same rect => no camera motion, whatever the offset.
    expect(out.x).toBeCloseTo(0, 10);
    expect(out.y).toBeCloseTo(0, 10);
  });

  it('guards a zero or negative scale instead of producing Infinity/NaN', () => {
    const prev = { cx: 10, cy: 10, distance: 50 };
    const next = { cx: 20, cy: 20, distance: 60 };
    for (const bad of [0, -1, Number.NaN]) {
      const out = pinchCameraDelta(prev, next, RECT, camera, bad);
      expect(Number.isFinite(out.x)).toBe(true);
      expect(Number.isFinite(out.y)).toBe(true);
      expect(out.scale).toBeGreaterThan(0);
    }
  });

  it('scales the translation by the previous zoom, not the next one', () => {
    // Regression guard: using the NEW scale for the "where was it" step makes a
    // zoom drift sideways on every incremental frame.
    const prev = { cx: 100, cy: 100, distance: 100 };
    const next = { cx: 100, cy: 100, distance: 150 };
    const cam2 = { x: 0, y: 0, scale: 2 };
    const out = pinchCameraDelta(prev, next, RECT, cam2, 3);
    const worldX = 0 + (100 - 0) / 2;
    expect(out.x).toBeCloseTo(worldX - (100 - 0) / 3, 10);
  });
});

describe('hitRadius', () => {
  it('leaves a mouse at its exact desktop radius', () => {
    expect(hitRadius(7, false)).toBe(7);
    expect(hitRadius(10, false)).toBe(10);
    // Desktop parity is bit-for-bit; no rounding, no floor, no clamp.
    expect(hitRadius(7.5, false)).toBe(7.5);
  });

  it('raises a finger target to the 44px-class touch floor', () => {
    expect(hitRadius(7, true)).toBe(TOUCH_HIT_RADIUS_PX);
    expect(hitRadius(8, true)).toBe(TOUCH_HIT_RADIUS_PX);
  });

  it('never shrinks an already-generous desktop radius', () => {
    expect(hitRadius(30, true)).toBe(30);
    expect(hitRadius(30, false)).toBe(30);
  });

  it('uses a floor that is at least a 44px touch target across its diameter', () => {
    // A fingertip contact patch is ~40px; 22px radius => 44px across.
    expect(TOUCH_HIT_RADIUS_PX * 2).toBeGreaterThanOrEqual(44);
  });
});

describe('isCoarsePointerNow', () => {
  it('does not throw and returns a boolean in jsdom', () => {
    const seen = isCoarsePointerNow();
    expect(typeof seen).toBe('boolean');
  });

  it('matches the layout layer query so CSS and JS cannot disagree', () => {
    expect(COARSE_POINTER_QUERY).toBe('(pointer: coarse)');
  });
});