'use client';

/**
 * R1 University — Quick Note canvas geometry helpers.
 *
 * Pure functions (no DOM) so shape math is unit-testable and the canvas
 * component stays a thin rendering layer over Pointer Events.
 */

import type { StrokePoint } from './types';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Normalize any drag direction into a positive-size rect. */
export function normalizeRect(x0: number, y0: number, x1: number, y1: number): Rect {
  return {
    x: Math.min(x0, x1),
    y: Math.min(y0, y1),
    w: Math.abs(x1 - x0),
    h: Math.abs(y1 - y0),
  };
}

/** Angle (radians) of the segment a → b. */
export function segmentAngle(a: StrokePoint, b: StrokePoint): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

export interface ArrowHead {
  left: StrokePoint;
  right: StrokePoint;
}

/** Two barb points for an arrow tip, given the shaft direction. */
export function arrowHeadPoints(
  tip: StrokePoint,
  angle: number,
  size = 10,
): ArrowHead {
  const spread = Math.PI / 7;
  return {
    left: {
      x: tip.x - size * Math.cos(angle - spread),
      y: tip.y - size * Math.sin(angle - spread),
    },
    right: {
      x: tip.x - size * Math.cos(angle + spread),
      y: tip.y - size * Math.sin(angle + spread),
    },
  };
}

/** Squared distance from point p to segment a→b (for eraser hit-testing). */
export function distToSegmentSq(p: StrokePoint, a: StrokePoint, b: StrokePoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 0) {
    t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
    t = Math.min(1, Math.max(0, t));
  }
  const cx = a.x + t * dx;
  const cy = a.y + t * dy;
  const ex = p.x - cx;
  const ey = p.y - cy;
  return ex * ex + ey * ey;
}

/**
 * True when point p touches a stroke (freehand polyline or 2-point shape).
 * Used by the eraser to remove whole strokes on pointer contact.
 */
export function strokeHitTest(
  points: StrokePoint[],
  p: StrokePoint,
  radius: number,
  isShape = false,
): boolean {
  if (points.length === 0) return false;
  const rSq = radius * radius;
  if (isShape && points.length >= 2) {
    const a = points[0];
    const b = points[points.length - 1];
    return distToSegmentSq(p, a, b) <= rSq;
  }
  if (points.length === 1) {
    const dx = p.x - points[0].x;
    const dy = p.y - points[0].y;
    return dx * dx + dy * dy <= rSq;
  }
  for (let i = 1; i < points.length; i++) {
    if (distToSegmentSq(p, points[i - 1], points[i]) <= rSq) return true;
  }
  return false;
}
