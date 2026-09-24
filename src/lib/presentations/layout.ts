// ─── R1 Presentation Studio: layout primitives (M2) ──────────────────────────
// Predictable composition helpers — NOT a web layout engine. Stacks compute
// absolute positions from current sizes; groups can record the arrangement
// intent (Group.layout) so a later re-flow reproduces it.

import type { ElementGroup, PresentationElement } from './schema';
import { unionBounds } from './geometry';

export interface StackOptions {
  direction: 'row' | 'column';
  gap?: number;
  align?: 'start' | 'center' | 'end';
  /** Arrange inside this box; defaults to the selection union box. */
  box?: { x: number; y: number; w: number; h: number };
}

/** Order-preserving stack layout. Sizes are never changed, only positions. */
export function stackLayout(
  elements: PresentationElement[],
  opts: StackOptions,
): Record<string, { x: number; y: number }> {
  const gap = Math.max(0, opts.gap ?? 16);
  const align = opts.align ?? 'start';
  const items = [...elements.filter((e) => !e.hidden)].sort((a, b) => a.layerIndex - b.layerIndex);
  if (items.length === 0) return {};
  const box = opts.box ?? unionBounds(items.map((e) => ({ x: e.x, y: e.y, w: e.w, h: e.h })));
  const out: Record<string, { x: number; y: number }> = {};
  if (opts.direction === 'row') {
    const totalW = items.reduce((n, e) => n + e.w, 0) + gap * (items.length - 1);
    let x = box.x + (align === 'center' ? (box.w - totalW) / 2 : align === 'end' ? box.w - totalW : 0);
    for (const e of items) {
      const y = align === 'center' ? box.y + (box.h - e.h) / 2 : align === 'end' ? box.y + box.h - e.h : box.y;
      out[e.id] = { x: Math.round(x), y: Math.round(y) };
      x += e.w + gap;
    }
  } else {
    const totalH = items.reduce((n, e) => n + e.h, 0) + gap * (items.length - 1);
    let y = box.y + (align === 'center' ? (box.h - totalH) / 2 : align === 'end' ? box.h - totalH : 0);
    for (const e of items) {
      const x = align === 'center' ? box.x + (box.w - e.w) / 2 : align === 'end' ? box.x + box.w - e.w : box.x;
      out[e.id] = { x: Math.round(x), y: Math.round(y) };
      y += e.h + gap;
    }
  }
  return out;
}

/** Re-flow a group's children from its recorded layout intent. */
export function reflowGroup(
  group: ElementGroup,
  children: PresentationElement[],
): Record<string, { x: number; y: number }> {
  if (!group.layout?.direction) return {};
  const pad = group.layout.padding ?? 0;
  return stackLayout(children, {
    direction: group.layout.direction,
    gap: group.layout.gap ?? 16,
    align: group.layout.align ?? 'start',
    box: {
      x: group.bounds.x + pad,
      y: group.bounds.y + pad,
      w: Math.max(1, group.bounds.w - pad * 2),
      h: Math.max(1, group.bounds.h - pad * 2),
    },
  });
}
