// ─── R1 Presentation Studio: timeline/diagram composition (M2) ───────────────
// Deterministic layout from structured data. Renderers (canvas, HTML export)
// consume these positions; the AI and editors only ever mutate the data.

import type { DiagramData, TimelineData } from './schema';

export interface PlacedNode {
  id: string;
  label: string;
  date: string;
  description: string;
  x: number; // center, slide coords
  y: number; // center, slide coords
}

export interface TimelineLayout {
  orientation: 'horizontal' | 'vertical';
  axis: { x1: number; y1: number; x2: number; y2: number };
  nodes: PlacedNode[];
}

/** Automatic even spacing along the long axis with margins for labels. */
export function layoutTimeline(
  data: TimelineData,
  bounds: { x: number; y: number; w: number; h: number },
  orientation: 'horizontal' | 'vertical' = 'horizontal',
): TimelineLayout {
  const n = Math.max(1, data.events.length);
  const padX = 70;
  const padY = 46;
  if (orientation === 'horizontal') {
    const y = bounds.y + bounds.h / 2;
    const x0 = bounds.x + padX;
    const x1 = bounds.x + bounds.w - padX;
    const nodes = data.events.map((e, i) => ({
      id: e.id,
      label: e.label,
      date: e.date,
      description: e.description ?? '',
      x: n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1),
      y,
    }));
    return { orientation, axis: { x1: x0, y1: y, x2: x1, y2: y }, nodes };
  }
  const x = bounds.x + bounds.w / 2;
  const y0 = bounds.y + padY;
  const y1 = bounds.y + bounds.h - padY;
  const nodes = data.events.map((e, i) => ({
    id: e.id,
    label: e.label,
    date: e.date,
    description: e.description ?? '',
    x,
    y: n === 1 ? (y0 + y1) / 2 : y0 + ((y1 - y0) * i) / (n - 1),
  }));
  return { orientation, axis: { x1: x, y1: y0, x2: x, y2: y1 }, nodes };
}

export interface FlowNode { id: string; label: string; x: number; y: number; w: number; h: number }
export interface FlowEdge { id: string; from: string; to: string; label: string; x1: number; y1: number; x2: number; y2: number }
export interface FlowLayout { nodes: FlowNode[]; edges: FlowEdge[] }

/**
 * Layered left-to-right layout: depth = longest path from a sourceless node.
 * Cycles fall back to input order in a single column so nothing overlaps.
 */
export function layoutFlowchart(
  data: DiagramData,
  bounds: { x: number; y: number; w: number; h: number },
): FlowLayout {
  const incoming = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of data.nodes) {
    incoming.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const e of data.edges) {
    if (!adj.has(e.from) || !incoming.has(e.to)) continue;
    adj.get(e.from)!.push(e.to);
    incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1);
  }
  const depth = new Map<string, number>();
  const queue = data.nodes.filter((n) => (incoming.get(n.id) ?? 0) === 0).map((n) => n.id);
  queue.forEach((id) => depth.set(id, 0));
  const seen = new Set(queue);
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const next of adj.get(id) ?? []) {
      const d = Math.max(depth.get(next) ?? 0, (depth.get(id) ?? 0) + 1);
      depth.set(next, d);
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  // Unreached (cycles): append after max depth in input order.
  const maxD = Math.max(0, ...depth.values());
  data.nodes.forEach((n, i) => {
    if (!depth.has(n.id)) depth.set(n.id, maxD + 1 + i * 0);
  });

  const layers = new Map<number, typeof data.nodes>();
  for (const n of data.nodes) {
    const d = depth.get(n.id) ?? 0;
    if (!layers.has(d)) layers.set(d, []);
    layers.get(d)!.push(n);
  }
  const sorted = [...layers.entries()].sort((a, b) => a[0] - b[0]);
  const cols = Math.max(1, sorted.length);
  const nodeW = Math.min(200, (bounds.w - 40) / cols - 24);
  const nodeH = 64;
  const nodes: FlowNode[] = [];
  const byId = new Map<string, FlowNode>();
  sorted.forEach(([d, members], ci) => {
    const cx = bounds.x + ((ci + 0.5) / cols) * bounds.w;
    members.forEach((m, ri) => {
      const cy = bounds.y + ((ri + 0.5) / members.length) * bounds.h;
      const node: FlowNode = { id: m.id, label: m.label, x: cx - nodeW / 2, y: cy - nodeH / 2, w: nodeW, h: nodeH };
      nodes.push(node);
      byId.set(m.id, node);
    });
    void d;
  });
  const edges: FlowEdge[] = [];
  for (const e of data.edges) {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b) continue;
    edges.push({
      id: e.id, from: e.from, to: e.to, label: e.label ?? '',
      x1: a.x + a.w, y1: a.y + a.h / 2, x2: b.x, y2: b.y + b.h / 2,
    });
  }
  return { nodes, edges };
}
