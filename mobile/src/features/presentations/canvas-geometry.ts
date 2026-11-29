/**
 * Pure canvas geometry, 16:9 fit viewport, zoom/pan math, resize bounds,
 * rotation snapping, and magnetic alignment guides in canonical 1280×720 space.
 */

import { SLIDE_HEIGHT, SLIDE_WIDTH } from './elements';

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3;

export interface FitViewport {
  width: number;
  height: number;
  scale: number;
}

/** Compute centered exact 16:9 stage size fitted inside `availW × availH`. */
export function computeFitViewport(
  availW: number,
  availH: number,
  padding = 16,
): FitViewport {
  const usableW = Math.max(80, availW - padding * 2);
  const usableH = Math.max(45, availH - padding * 2);
  let width = usableW;
  let height = (width * 9) / 16;
  if (height > usableH) {
    height = usableH;
    width = (height * 16) / 9;
  }
  return {
    width,
    height,
    scale: width / SLIDE_WIDTH,
  };
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom * 100) / 100));
}

export function clampPan(
  panX: number,
  panY: number,
  stageW: number,
  stageH: number,
  zoom: number,
  viewportW: number,
  viewportH: number,
): { x: number; y: number } {
  if (zoom <= 1) return { x: 0, y: 0 };
  const maxX = Math.max(40, (stageW * zoom - viewportW) / 2 + 48);
  const maxY = Math.max(40, (stageH * zoom - viewportH) / 2 + 48);
  return {
    x: Math.max(-maxX, Math.min(maxX, panX)),
    y: Math.max(-maxY, Math.min(maxY, panY)),
  };
}

/** Convert a screen-pixel drag delta into canonical 1280×720 slide coordinates. */
export function screenDeltaToSlideDelta(
  dxScreen: number,
  dyScreen: number,
  fitScale: number,
  zoom = 1,
): { dx: number; dy: number } {
  const denom = Math.max(0.01, fitScale * Math.max(0.1, zoom));
  return {
    dx: dxScreen / denom,
    dy: dyScreen / denom,
  };
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

/** Resize bounds from an anchored corner or edge handle in slide coordinates. */
export function computeResizedBounds(
  start: Rect,
  handle: ResizeHandle,
  dxSlide: number,
  dySlide: number,
  minW: number,
  minH: number,
  fixedAspect = false,
): Rect {
  let left = start.x;
  let right = start.x + start.w;
  let top = start.y;
  let bottom = start.y + start.h;

  if (handle.includes('w')) left = Math.min(right - minW, start.x + dxSlide);
  if (handle.includes('e')) right = Math.max(left + minW, start.x + start.w + dxSlide);
  if (handle.includes('n')) top = Math.min(bottom - minH, start.y + dySlide);
  if (handle.includes('s')) bottom = Math.max(top + minH, start.y + start.h + dySlide);

  let x = left;
  let y = top;
  let w = Math.max(minW, right - left);
  let h = Math.max(minH, bottom - top);

  if (fixedAspect) {
    const size = Math.max(minW, minH, Math.max(w, h));
    if (handle.includes('w')) x = right - size;
    if (handle.includes('n')) y = bottom - size;
    w = size;
    h = size;
  }

  return {
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(w),
    h: Math.round(h),
  };
}

/** Magnetic snap rotation (to 45° multiples within 5° threshold) in [-180, 180]. */
export function snapRotationAngle(rawDegrees: number): number {
  let deg = rawDegrees;
  while (deg > 180) deg -= 360;
  while (deg < -180) deg += 360;
  for (const anchor of [-180, -135, -90, -45, 0, 45, 90, 135, 180]) {
    if (Math.abs(deg - anchor) <= 5) {
      return anchor === 180 ? 180 : anchor;
    }
  }
  return Math.round(deg);
}

export interface SnapGuide {
  axis: 'x' | 'y';
  position: number;
}

/** Snap a moving rect to slide centers, safe margins, and sibling element edges/centers. */
export function computeSnapPosition(
  moving: Rect,
  siblings: Rect[],
  threshold = 12,
): { x: number; y: number; guides: SnapGuide[] } {
  const xTargets: number[] = [SLIDE_WIDTH / 2, 64, SLIDE_WIDTH - 64];
  const yTargets: number[] = [SLIDE_HEIGHT / 2, 48, SLIDE_HEIGHT - 48];
  for (const s of siblings) {
    xTargets.push(s.x, s.x + s.w / 2, s.x + s.w);
    yTargets.push(s.y, s.y + s.h / 2, s.y + s.h);
  }

  let bestDx = 0;
  let bestDistX = threshold + 1;
  let guideX: number | null = null;
  const movingXs = [
    { val: moving.x, offset: 0 },
    { val: moving.x + moving.w / 2, offset: moving.w / 2 },
    { val: moving.x + moving.w, offset: moving.w },
  ];
  for (const pt of movingXs) {
    for (const target of xTargets) {
      const dist = Math.abs(pt.val - target);
      if (dist < bestDistX) {
        bestDistX = dist;
        bestDx = target - pt.val;
        guideX = target;
      }
    }
  }

  let bestDy = 0;
  let bestDistY = threshold + 1;
  let guideY: number | null = null;
  const movingYs = [
    { val: moving.y, offset: 0 },
    { val: moving.y + moving.h / 2, offset: moving.h / 2 },
    { val: moving.y + moving.h, offset: moving.h },
  ];
  for (const pt of movingYs) {
    for (const target of yTargets) {
      const dist = Math.abs(pt.val - target);
      if (dist < bestDistY) {
        bestDistY = dist;
        bestDy = target - pt.val;
        guideY = target;
      }
    }
  }

  const guides: SnapGuide[] = [];
  if (guideX !== null && bestDistX <= threshold) guides.push({ axis: 'x', position: guideX });
  if (guideY !== null && bestDistY <= threshold) guides.push({ axis: 'y', position: guideY });

  return {
    x: Math.round(moving.x + (bestDistX <= threshold ? bestDx : 0)),
    y: Math.round(moving.y + (bestDistY <= threshold ? bestDy : 0)),
    guides,
  };
}
