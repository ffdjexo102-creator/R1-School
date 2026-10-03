// ─── R1 Presentation Studio: geometry engine (M1) ────────────────────────────
// Pure functions over presentation coordinates. UI pointer handlers call these;
// no DOM measurement is ever the source of truth.

import { SLIDE_HEIGHT, SLIDE_WIDTH } from './schema';
import type { ElementGroup, PresentationElement } from './schema';

export interface Bounds { x: number; y: number; w: number; h: number }
export interface GuideLine {
  orientation: 'vertical' | 'horizontal';
  position: number;
  kind: 'edge' | 'center' | 'slide-center' | 'spacing';
  elementIds: string[];
}

const GUIDE_SNAP = 5;
const GRID_SIZE = 8;

export function clampGeometry(
  el: Pick<PresentationElement, 'w' | 'h' | 'constraints'>,
  w: number,
  h: number,
): { w: number; h: number } {
  const c = el.constraints ?? {};
  let cw = Math.max(1, w);
  let ch = Math.max(1, h);
  if (c.minWidth) cw = Math.max(cw, c.minWidth);
  if (c.maxWidth) cw = Math.min(cw, c.maxWidth);
  if (c.minHeight) ch = Math.max(ch, c.minHeight);
  if (c.maxHeight) ch = Math.min(ch, c.maxHeight);
  if (c.aspectRatio) {
    // Preserve ratio using width as driver.
    ch = cw / c.aspectRatio;
  }
  return { w: Math.round(cw), h: Math.round(ch) };
}

export function clampToSlide(b: Bounds, slideW = SLIDE_WIDTH, slideH = SLIDE_HEIGHT): Bounds {
  return {
    x: Math.min(Math.max(0, b.x), Math.max(0, slideW - 8)),
    y: Math.min(Math.max(0, b.y), Math.max(0, slideH - 8)),
    w: Math.min(Math.max(1, b.w), slideW),
    h: Math.min(Math.max(1, b.h), slideH),
  };
}

export function elementBounds(e: Pick<PresentationElement, 'x' | 'y' | 'w' | 'h'>): Bounds {
  return { x: e.x, y: e.y, w: e.w, h: e.h };
}

export function boundsCenter(b: Bounds): { cx: number; cy: number } {
  return { cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
}

/** Union bounds of a set of elements (group bounds computation). */
export function unionBounds(items: Bounds[]): Bounds {
  if (items.length === 0) return { x: 0, y: 0, w: 8, h: 8 };
  const x1 = Math.min(...items.map((b) => b.x));
  const y1 = Math.min(...items.map((b) => b.y));
  const x2 = Math.max(...items.map((b) => b.x + b.w));
  const y2 = Math.max(...items.map((b) => b.y + b.h));
  return { x: x1, y: y1, w: Math.max(1, x2 - x1), h: Math.max(1, y2 - y1) };
}

export function snapToGrid(v: number, grid = GRID_SIZE): number {
  return Math.round(v / grid) * grid;
}

/** Snap rotation to 15° increments when shift-snapping is on. */
export function snapRotation(deg: number, snap = true): number {
  if (!snap) return deg;
  return Math.round(deg / 15) * 15;
}

export function normalizeRotation(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

// ─── Alignment / distribution (operate on bounds, return new positions) ──────

export type AlignOp =
  | 'left' | 'center-h' | 'right'
  | 'top' | 'center-v' | 'bottom';

export function alignElements(
  elements: PresentationElement[],
  op: AlignOp,
): Record<string, { x: number; y: number }> {
  const visible = elements.filter((e) => !e.hidden);
  if (visible.length < 2) return {};
  const box = unionBounds(visible.map(elementBounds));
  const out: Record<string, { x: number; y: number }> = {};
  for (const e of visible) {
    let { x, y } = e;
    if (op === 'left') x = box.x;
    if (op === 'right') x = box.x + box.w - e.w;
    if (op === 'center-h') x = box.x + box.w / 2 - e.w / 2;
    if (op === 'top') y = box.y;
    if (op === 'bottom') y = box.y + box.h - e.h;
    if (op === 'center-v') y = box.y + box.h / 2 - e.h / 2;
    out[e.id] = { x: Math.round(x), y: Math.round(y) };
  }
  return out;
}

export function distributeElements(
  elements: PresentationElement[],
  orientation: 'horizontal' | 'vertical',
): Record<string, { x: number; y: number }> {
  const visible = [...elements.filter((e) => !e.hidden)].sort((a, b) =>
    orientation === 'horizontal' ? a.x - b.x : a.y - b.y,
  );
  if (visible.length < 3) return {};
  const first = visible[0];
  const last = visible[visible.length - 1];
  const out: Record<string, { x: number; y: number }> = {};
  if (orientation === 'horizontal') {
    const start = first.x + first.w / 2;
    const end = last.x + last.w / 2;
    const step = (end - start) / (visible.length - 1);
    visible.forEach((e, i) => {
      if (i === 0 || i === visible.length - 1) return;
      out[e.id] = { x: Math.round(start + step * i - e.w / 2), y: e.y };
    });
  } else {
    const start = first.y + first.h / 2;
    const end = last.y + last.h / 2;
    const step = (end - start) / (visible.length - 1);
    visible.forEach((e, i) => {
      if (i === 0 || i === visible.length - 1) return;
      out[e.id] = { x: e.x, y: Math.round(start + step * i - e.h / 2) };
    });
  }
  return out;
}

// ─── Smart guides (Amendment 5) ──────────────────────────────────────────────
// Pure: given the dragged bounds + siblings, return guide lines + snap delta.

export interface GuideResult {
  guides: GuideLine[];
  dx: number;
  dy: number;
}

export function computeGuides(
  dragged: Bounds & { id: string },
  siblings: (Bounds & { id: string })[],
  slideW = SLIDE_WIDTH,
  slideH = SLIDE_HEIGHT,
  threshold = GUIDE_SNAP,
): GuideResult {
  const guides: GuideLine[] = [];
  let dx = 0;
  let dy = 0;

  const candX: { pos: number; kind: GuideLine['kind']; ids: string[] }[] = [
    { pos: slideW / 2, kind: 'slide-center', ids: [] },
    { pos: 0, kind: 'edge', ids: [] },
    { pos: slideW, kind: 'edge', ids: [] },
  ];
  const candY: { pos: number; kind: GuideLine['kind']; ids: string[] }[] = [
    { pos: slideH / 2, kind: 'slide-center', ids: [] },
    { pos: 0, kind: 'edge', ids: [] },
    { pos: slideH, kind: 'edge', ids: [] },
  ];
  for (const s of siblings) {
    candX.push({ pos: s.x, kind: 'edge', ids: [s.id] });
    candX.push({ pos: s.x + s.w, kind: 'edge', ids: [s.id] });
    candX.push({ pos: s.x + s.w / 2, kind: 'center', ids: [s.id] });
    candY.push({ pos: s.y, kind: 'edge', ids: [s.id] });
    candY.push({ pos: s.y + s.h, kind: 'edge', ids: [s.id] });
    candY.push({ pos: s.y + s.h / 2, kind: 'center', ids: [s.id] });
  }

  const selfX = [
    { v: dragged.x, key: 'left' },
    { v: dragged.x + dragged.w, key: 'right' },
    { v: dragged.x + dragged.w / 2, key: 'center' },
  ];
  const selfY = [
    { v: dragged.y, key: 'top' },
    { v: dragged.y + dragged.h, key: 'bottom' },
    { v: dragged.y + dragged.h / 2, key: 'center' },
  ];

  let bestX = threshold + 1;
  for (const c of candX) {
    for (const s of selfX) {
      const d = Math.abs(c.pos - s.v);
      if (d < bestX) {
        bestX = d;
        dx = c.pos - s.v;
        guides.splice(
          0,
          guides.length,
          ...guides.filter((g) => g.orientation !== 'vertical'),
          { orientation: 'vertical', position: c.pos, kind: c.kind, elementIds: c.ids },
        );
      }
    }
  }
  if (bestX > threshold) {
    dx = 0;
    for (let i = guides.length - 1; i >= 0; i -= 1) {
      if (guides[i].orientation === 'vertical') guides.splice(i, 1);
    }
  }

  let bestY = threshold + 1;
  const vGuides = guides.filter((g) => g.orientation === 'vertical');
  guides.length = 0;
  guides.push(...vGuides);
  for (const c of candY) {
    for (const s of selfY) {
      const d = Math.abs(c.pos - s.v);
      if (d < bestY) {
        bestY = d;
        dy = c.pos - s.v;
        for (let i = guides.length - 1; i >= 0; i -= 1) {
          if (guides[i].orientation === 'horizontal') guides.splice(i, 1);
        }
        guides.push({ orientation: 'horizontal', position: c.pos, kind: c.kind, elementIds: c.ids });
      }
    }
  }
  if (bestY > threshold) {
    dy = 0;
    for (let i = guides.length - 1; i >= 0; i -= 1) {
      if (guides[i].orientation === 'horizontal') guides.splice(i, 1);
    }
  }

  return { guides, dx: Math.round(dx), dy: Math.round(dy) };
}

/** Equal-spacing detection for 3+ collinear elements; returns gap deltas. */
export function equalSpacingGaps(
  elements: (Bounds & { id: string })[],
  orientation: 'horizontal' | 'vertical',
  tolerance = 2,
): { even: boolean; gaps: number[] } {
  const sorted = [...elements].sort((a, b) => (orientation === 'horizontal' ? a.x - b.x : a.y - b.y));
  if (sorted.length < 3) return { even: false, gaps: [] };
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    gaps.push(
      orientation === 'horizontal' ? cur.x - (prev.x + prev.w) : cur.y - (prev.y + prev.h),
    );
  }
  const even = Math.max(...gaps) - Math.min(...gaps) <= tolerance;
  return { even, gaps: gaps.map(Math.round) };
}

// ─── Group scaling / rotation (M2): children preserve relative geometry ─────

export interface ScalableChild { id: string; x: number; y: number; w: number; h: number }

/** Scale children proportionally when the group bounds change. */
export function scaleGroupChildren(
  from: Bounds,
  to: Bounds,
  children: ScalableChild[],
): Record<string, { x: number; y: number; w: number; h: number }> {
  const sx = from.w === 0 ? 1 : to.w / from.w;
  const sy = from.h === 0 ? 1 : to.h / from.h;
  const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const c of children) {
    out[c.id] = {
      x: Math.round(to.x + (c.x - from.x) * sx),
      y: Math.round(to.y + (c.y - from.y) * sy),
      w: Math.max(1, Math.round(c.w * sx)),
      h: Math.max(1, Math.round(c.h * sy)),
    };
  }
  return out;
}

export interface RotatableChild extends ScalableChild { rotation: number }

/** Rotate children around the group center by deltaDeg. */
export function rotateGroupChildren(
  center: { x: number; y: number },
  deltaDeg: number,
  children: RotatableChild[],
): Record<string, { x: number; y: number; rotation: number }> {
  const rad = (deltaDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const out: Record<string, { x: number; y: number; rotation: number }> = {};
  for (const c of children) {
    const cx = c.x + c.w / 2;
    const cy = c.y + c.h / 2;
    const dx = cx - center.x;
    const dy = cy - center.y;
    const nx = center.x + dx * cos - dy * sin;
    const ny = center.y + dx * sin + dy * cos;
    out[c.id] = {
      x: Math.round(nx - c.w / 2),
      y: Math.round(ny - c.h / 2),
      rotation: normalizeRotation(Math.round((c.rotation + deltaDeg) * 10) / 10),
    };
  }
  return out;
}

// ─── Group transforms (Amendment 4): children keep relative geometry ─────────

export interface ChildOffset {
  id: string;
  dx: number; // child.x - group.x
  dy: number; // child.y - group.y
}

/** Offsets of children relative to group origin (rotation handled by UI layer). */
export function childOffsets(
  group: Pick<ElementGroup, 'bounds'>,
  children: Pick<PresentationElement, 'id' | 'x' | 'y'>[],
): ChildOffset[] {
  return children.map((c) => ({ id: c.id, dx: c.x - group.bounds.x, dy: c.y - group.bounds.y }));
}

/** Apply a group translation to children via stored offsets. */
export function applyGroupMove(
  groupBounds: Bounds,
  offsets: ChildOffset[],
): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {};
  for (const o of offsets) {
    out[o.id] = { x: Math.round(groupBounds.x + o.dx), y: Math.round(groupBounds.y + o.dy) };
  }
  return out;
}

// ─── Regular polygons (shape rendering) ──────────────────────────────────────
// One deterministic vertex generator shared by the canvas renderer and the
// HTML exporter, so a polygon looks identical in the editor, present mode
// and exported files.

export const POLYGON_SIDES_MIN = 3;
export const POLYGON_SIDES_MAX = 12;
export const POLYGON_SIDES_DEFAULT = 6;

/** Clamp/normalize a requested side count to the supported range. */
export function clampPolygonSides(sides: unknown): number {
  const n = Math.floor(Number(sides));
  if (!Number.isFinite(n)) return POLYGON_SIDES_DEFAULT;
  return Math.max(POLYGON_SIDES_MIN, Math.min(POLYGON_SIDES_MAX, n));
}

/**
 * Vertices of a regular polygon inscribed in a w×h box, as an SVG
 * `points` string (`"x1,y1 x2,y2 …"`). The first vertex sits at the top
 * (pointy-top), matching presentation-editor conventions. Coordinates are
 * rounded to 2 decimals for deterministic output.
 */
export function polygonPoints(sides: number, w = 100, h = 100): string {
  const n = clampPolygonSides(sides);
  const rx = Math.max(0, w / 2);
  const ry = Math.max(0, h / 2);
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const x = Math.round((rx + rx * Math.cos(a)) * 100) / 100;
    const y = Math.round((ry + ry * Math.sin(a)) * 100) / 100;
    pts.push(`${x},${y}`);
  }
  return pts.join(' ');
}
