/**
 * R1 Circuit Lab — viewport geometry regression tests (vitest).
 *
 * Regression coverage for the negative-SVG-geometry bug: fit-to-view used to
 * compute a camera scale ≤ 0 whenever the container was smaller than the
 * fit chrome (hidden panel, narrow window, pre-layout flash), producing
 * `<rect> attribute width/height: A negative value is not valid` and
 * `<svg> attribute viewBox: A negative value is not valid` browser errors
 * (observed: viewBox "330 260 -1768.54… -1519.52…").
 *
 * The geometry itself must stay correct (fitCamera scale finite and > 0);
 * viewportDims is the render-boundary safety net (finite dims ≥ 1).
 */
import { describe, expect, it } from 'vitest';
import {
  FIT_MAX_SCALE,
  MIN_VIEWPORT,
  fitCamera,
  isValidViewportSize,
  viewportDims,
} from './viewport';

// Bounding box of the default voltage-divider example: x 180..620, y 100..460.
const DIVIDER = [
  { x: 180, y: 300 },
  { x: 340, y: 180 },
  { x: 460, y: 300 },
  { x: 180, y: 460 },
  { x: 460, y: 180 },
  { x: 620, y: 400 },
  { x: 460, y: 100 },
  { x: 620, y: 180 },
  { x: 180, y: 180 },
  { x: 460, y: 460 },
  { x: 300, y: 400 },
];

/** Rendered SVG dimensions for a camera, as Canvas.tsx computes them. */
function rendered(cam: { scale: number }, size: { width: number; height: number }) {
  return viewportDims(size, cam.scale);
}

describe('r1-circuit-lab viewport geometry', () => {
  it('fits a normal container exactly as before (scale 0.75 for the divider)', () => {
    const cam = fitCamera(DIVIDER, { width: 800, height: 450 });
    expect(cam.scale).toBeCloseTo(0.75, 12);
    expect(cam.x).toBeCloseTo(-133.33333333333334, 9);
    expect(cam.y).toBeCloseTo(-20, 12);
    const view = rendered(cam, { width: 800, height: 450 });
    expect(view.width).toBeCloseTo(1066.6666666666667, 9);
    expect(view.height).toBeCloseTo(600, 12);
    expect(isValidViewportSize(view.width, view.height)).toBe(true);
  });

  it('provides a valid default viewport for an empty circuit', () => {
    const cam = fitCamera([], { width: 800, height: 450 });
    expect(cam).toEqual({ x: 0, y: 0, scale: 1 });
    const view = rendered(cam, { width: 800, height: 450 });
    expect(view).toEqual({ width: 800, height: 450, scale: 1 });
  });

  it('never yields a non-positive scale for a hidden (0x0) container', () => {
    const cam = fitCamera(DIVIDER, { width: 0, height: 0 });
    expect(Number.isFinite(cam.scale)).toBe(true);
    expect(cam.scale).toBeGreaterThan(0);
    const view = rendered(cam, { width: 0, height: 0 });
    expect(isValidViewportSize(view.width, view.height)).toBe(true);
  });

  it('regression: small containers no longer produce the reported negative viewBox', () => {
    // Containers in the ~50–100 px range previously produced scales < 0 and
    // viewBox dimensions around -1768 x -1519.
    const offenders = [
      { width: 94, height: 81 },
      { width: 80, height: 69 },
      { width: 60, height: 40 },
      { width: 50, height: 43 },
      { width: 1, height: 1 },
    ];
    for (const size of offenders) {
      const cam = fitCamera(DIVIDER, size);
      expect(Number.isFinite(cam.scale)).toBe(true);
      expect(cam.scale).toBeGreaterThan(0);
      const view = rendered(cam, size);
      expect(isValidViewportSize(view.width, view.height)).toBe(true);
      expect(view.width).toBeGreaterThanOrEqual(MIN_VIEWPORT);
      expect(view.height).toBeGreaterThanOrEqual(MIN_VIEWPORT);
    }
  });

  it('handles the exact zero-scale boundary (container == fit chrome)', () => {
    // width - 100 === 0 previously forced scale 0 → ±Infinity viewBox.
    const cam = fitCamera(DIVIDER, { width: 100, height: 105 });
    expect(Number.isFinite(cam.scale)).toBe(true);
    expect(cam.scale).toBeGreaterThan(0);
    const view = rendered(cam, { width: 100, height: 105 });
    expect(isValidViewportSize(view.width, view.height)).toBe(true);
  });

  it('stays valid for every edge-case circuit state', () => {
    const circuits: { name: string; pts: { x: number; y: number }[] }[] = [
      { name: 'single component at origin', pts: [{ x: 0, y: 0 }] },
      { name: 'single component, negative', pts: [{ x: -554, y: -500 }] },
      { name: 'overlapping components', pts: [{ x: 100, y: 100 }, { x: 100, y: 100 }] },
      { name: 'far apart', pts: [{ x: -5000, y: -4000 }, { x: 5000, y: 4000 }] },
      { name: 'very large coords', pts: [{ x: 1e7, y: -1e7 }, { x: -1e7, y: 1e7 }] },
      { name: 'fractional coords', pts: [{ x: 0.5, y: -0.25 }] },
    ];
    const sizes = [
      { width: 800, height: 450 },
      { width: 0, height: 0 },
      { width: 40, height: 30 },
      { width: 375, height: 640 },
    ];
    for (const c of circuits) {
      for (const size of sizes) {
        const cam = fitCamera(c.pts, size);
        expect(Number.isFinite(cam.scale), `${c.name} scale`).toBe(true);
        expect(cam.scale, `${c.name} scale`).toBeGreaterThan(0);
        const view = rendered(cam, size);
        expect(isValidViewportSize(view.width, view.height), `${c.name}`).toBe(true);
      }
    }
  });

  it('viewportDims sanitizes corrupted inputs instead of passing them through', () => {
    for (const scale of [0, -0.05, -1, NaN, Infinity, -Infinity]) {
      const view = viewportDims({ width: 800, height: 450 }, scale);
      expect(view.scale).toBe(1);
      expect(isValidViewportSize(view.width, view.height)).toBe(true);
    }
    for (const size of [
      { width: NaN, height: 450 },
      { width: 800, height: NaN },
      { width: Infinity, height: 450 },
      { width: 0, height: 0 },
    ]) {
      const view = viewportDims(size, 1);
      expect(isValidViewportSize(view.width, view.height)).toBe(true);
    }
  });

  it('fitCamera result always feeds a valid viewBox string', () => {
    const cam = fitCamera(DIVIDER, { width: 94, height: 81 });
    const view = viewportDims({ width: 94, height: 81 }, cam.scale);
    const viewBox = `${cam.x} ${cam.y} ${view.width} ${view.height}`;
    const parts = viewBox.split(' ').map(Number);
    expect(parts).toHaveLength(4);
    expect(parts.every(Number.isFinite)).toBe(true);
    expect(parts[2]).toBeGreaterThan(0);
    expect(parts[3]).toBeGreaterThan(0);
  });

  it('caps zoom-in at FIT_MAX_SCALE for tiny circuits', () => {
    const cam = fitCamera([{ x: 0, y: 0 }], { width: 800, height: 450 });
    expect(cam.scale).toBeLessThanOrEqual(FIT_MAX_SCALE);
    expect(cam.scale).toBeGreaterThan(0);
  });
});
