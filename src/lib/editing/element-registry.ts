// ─── Visual Editing: Element Registry ────────────────────────────────────────
// Bridges the rendered slide DOM to canonical elements. DOM state NEVER
// commits — the registry only identifies elements and classifies what can be
// safely edited; the Patch Engine turns edits into ops/commands.
//
// Identity strategy (in priority order):
//  1. `data-r1cc-editor` (html blocks carry their canonical id verbatim)
//  2. `data-r1-el` / `data-element-id` when present
//  3. Geometry matching against scaled canonical geometry (pure, tested)
//  4. Unidentified (reported, never guessed — complex/generated scenes stay safe)

import type { PresentationElement } from '@/lib/presentations/schema';
import { getComponentDef } from '@/lib/presentations/registry';

export type PropertyClass = 'editable' | 'conditional' | 'readonly' | 'unsupported';
export type IdentitySource = 'dom-id' | 'geometry' | 'unidentified';

export interface RegistryProperty {
  /** Property name (canonical). */
  name: string;
  claim: PropertyClass;
  /** Canonical command that patches it (when editable). */
  command?: string;
  reason?: string;
}

export interface RegistryEntry {
  elementId: string | null;
  domNode: Element | null;
  kind: string;
  identity: IdentitySource;
  /** 0..1 confidence for geometry matches. */
  confidence: number;
  rect: { x: number; y: number; w: number; h: number } | null;
  properties: RegistryProperty[];
}

/** Per-kind property → class mapping, built from the component registry. */
export function classifyProperties(kind: string): RegistryProperty[] {
  let caps: string[] = [];
  try {
    caps = getComponentDef(kind as never).capabilities as unknown as string[];
  } catch {
    caps = [];
  }
  const has = (c: string) => caps.includes(c);

  const props: RegistryProperty[] = [];
  // Text
  if (has('typography') || kind === 'html') {
    props.push({ name: 'text', claim: 'editable', command: 'update_text' });
    props.push({ name: 'fontFamily', claim: kind === 'html' ? 'conditional' : 'editable', command: 'update_run', reason: kind === 'html' ? 'Authored code — patch via code surface' : undefined });
    props.push({ name: 'fontSize', claim: 'editable', command: 'update_run' });
    props.push({ name: 'color', claim: 'editable', command: 'update_run' });
  }
  // Appearance
  if (has('fill') || has('color')) props.push({ name: 'fill', claim: 'editable', command: 'update_appearance' });
  if (has('stroke')) props.push({ name: 'strokeWidth', claim: 'editable', command: 'update_appearance' });
  // Geometry
  props.push({ name: 'position', claim: has('move') ? 'editable' : 'unsupported', command: 'move_element' });
  props.push({ name: 'size', claim: has('resize') ? 'editable' : 'unsupported', command: 'resize_element' });
  props.push({ name: 'rotation', claim: has('rotate') ? 'editable' : 'unsupported', command: 'rotate_element' });
  // Media
  if (kind === 'image') props.push({ name: 'imageUrl', claim: 'editable', command: 'set_image_url' });
  if (kind === 'image-slot') props.push({ name: 'imageUrl', claim: 'editable', command: 'fill_image_slot' });
  if (kind === 'media-frame') {
    props.push({ name: 'mediaUrl', claim: 'editable', command: 'update_media' });
    props.push({ name: 'playback', claim: 'editable', command: 'update_media' });
  }
  if (kind === 'html') {
    props.push({ name: 'innerHTML', claim: 'unsupported', reason: 'Authored code is never string-patched by the visual layer' });
  }
  // Layer/lock always available through commands.
  props.push({ name: 'layer', claim: 'editable', command: 'set_layer' });
  props.push({ name: 'locked', claim: 'editable', command: 'set_lock' });
  return props;
}

// ─── Geometry matching (pure) ────────────────────────────────────────────────

export interface GeometryMatchInput {
  elements: Pick<PresentationElement, 'id' | 'kind' | 'x' | 'y' | 'w' | 'h'>[];
  /** Rendered rects in unscaled slide space (1280x720). */
  rects: { x: number; y: number; w: number; h: number }[];
  /** Center-distance tolerance (px in slide space). */
  tolerance?: number;
}

/**
 * Greedily match rendered rects to canonical elements by center distance.
 * Each element and rect is used at most once. Returns rect → elementId|null.
 */
export function matchByGeometry(input: GeometryMatchInput): (string | null)[] {
  const tolerance = input.tolerance ?? 40;
  const rectCenters = input.rects.map((r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 }));
  const elCenters = input.elements.map((e) => ({ x: e.x + e.w / 2, y: e.y + e.h / 2 }));
  const usedEls = new Set<number>();
  const matched: (string | null)[] = [];
  const confidence: number[] = [];

  for (const rc of rectCenters) {
    let best: number | null = null;
    let bestDist = Infinity;
    input.elements.forEach((_, i) => {
      if (usedEls.has(i)) return;
      const d = Math.hypot(rc.x - elCenters[i].x, rc.y - elCenters[i].y);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    if (best != null && bestDist <= tolerance) {
      usedEls.add(best);
      matched.push(input.elements[best].id);
      confidence.push(Math.max(0, 1 - bestDist / tolerance));
    } else {
      matched.push(null);
      confidence.push(0);
    }
  }
  void confidence;
  return matched;
}

function idFromNode(node: Element): string | null {
  return (
    node.getAttribute?.('data-r1cc-editor') ||
    node.getAttribute?.('data-r1-el') ||
    node.getAttribute?.('data-element-id') ||
    node.getAttribute?.('id') ||
    null
  );
}

/**
 * Discover editable elements inside a rendered slide root.
 * `scale` = rootCssWidth / 1280 (canvas transform). DOM-free geometry
 * matching uses `el.getBoundingClientRect()` unscaled by the caller.
 */
export function discoverElements(
  root: Element,
  slideElements: PresentationElement[],
  options?: { scale?: number }
): RegistryEntry[] {
  const scale = options?.scale ?? 1;
  const candidates = Array.from(root.querySelectorAll('[data-r1cc-editor], [data-r1-el], [data-element-id]'));
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  const entries: RegistryEntry[] = [];

  for (const node of candidates) {
    const r = node.getBoundingClientRect?.() ?? ({ left: 0, top: 0, width: 0, height: 0 });
    const rect = { x: (r.left ?? 0) / scale, y: (r.top ?? 0) / scale, w: (r.width ?? 0) / scale, h: (r.height ?? 0) / scale };
    rects.push(rect);
    const id = idFromNode(node);
    const el = id ? slideElements.find((e) => e.id === id) : undefined;
    entries.push({
      elementId: el?.id ?? id,
      domNode: node,
      kind: el?.kind ?? 'unknown',
      identity: el ? 'dom-id' : 'unidentified',
      confidence: el ? 1 : 0,
      rect,
      properties: el ? classifyProperties(el.kind) : [],
    });
  }

  // Geometry fallback for unidentified nodes (only when they look like boxes).
  const orphans = entries.map((e, i) => (e.identity === 'unidentified' ? i : -1)).filter((i) => i >= 0);
  if (orphans.length) {
    const remaining = slideElements.filter((e) => !entries.some((en) => en.elementId === e.id));
    const matched = matchByGeometry({ elements: remaining, rects: orphans.map((i) => rects[i]) });
    orphans.forEach((entryIdx, k) => {
      const elId = matched[k];
      if (!elId) return;
      const el = slideElements.find((e) => e.id === elId);
      if (!el) return;
      entries[entryIdx] = {
        ...entries[entryIdx],
        elementId: el.id,
        kind: el.kind,
        identity: 'geometry',
        confidence: 0.8,
        properties: classifyProperties(el.kind),
      };
    });
  }

  return entries;
}

/** True when the element exists in the document (not deleted underneath us). */
export function isRegistryValid(entry: RegistryEntry, slideElements: PresentationElement[]): boolean {
  if (!entry.elementId) return false;
  return slideElements.some((e) => e.id === entry.elementId);
}
