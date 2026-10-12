// ─── VisualObjectEngine: one reusable engine for Timeline/Graph/Diagram ────
// The AI generates structured educational data; this engine validates,
// normalizes, versions, refines, and histories it. Rendering is owned by the
// R1 predefined templates (see src/components/lessons/visuals/).

import {
  DiagramData,
  GraphData,
  TimelineData,
  VisualBlock,
  VisualNeed,
  VisualObjectType,
  validateVisualBlock,
  validateVisuals,
} from './types';

// ─── Visual need detection (deterministic fallback / pre-filter) ─────────────
// The LLM makes the final call (see buildPartPrompt visuals block). This
// heuristic exists so the pipeline degrades gracefully and so the API can
// cheaply decide whether an AI visual pass is even worth attempting.

const TIMELINE_HINTS =
  /(century|timeline|chronolog|history of|historical|era\b|evolution of|development of|war\b|empire|dynasty|reign|ancient|medieval|ottoman|roman|revolution|in \d{3,4}\b|\b\d{3,4}\s*(ad|bc|bce|ce)\b|founded|independence|treaty)/i;

const GRAPH_HINTS =
  /(relationship between|related to|network of|connected|compare .* and|versus|vs\.|taxonomy|classification|family of|hierarchy|interact|influence|ecosystem|food web|social network)/i;

const DIAGRAM_HINTS =
  /(process|mechanism|how .* works|step[- ]by[- ]step|cycle|cause and effect|photosynthesis|respiration|digestion|circuit|water cycle|carbon cycle|workflow|feedback loop|system\b|pathway)/i;

export interface VisualNeedHint {
  visual_need: VisualNeed;
  visual_type: VisualObjectType | null;
  reason: string;
}

export function detectVisualNeed(text: string): VisualNeedHint {
  const input = (text || '').slice(0, 4000);
  if (!input.trim()) return { visual_need: 'none', visual_type: null, reason: 'empty input' };
  if (TIMELINE_HINTS.test(input)) {
    return { visual_need: 'optional', visual_type: 'timeline', reason: 'chronological structure detected' };
  }
  if (DIAGRAM_HINTS.test(input)) {
    return { visual_need: 'optional', visual_type: 'diagram', reason: 'process/mechanism structure detected' };
  }
  if (GRAPH_HINTS.test(input)) {
    return { visual_need: 'optional', visual_type: 'graph', reason: 'entity-relationship structure detected' };
  }
  return { visual_need: 'none', visual_type: null, reason: 'explanatory text needs no visual' };
}

// ─── Normalization ───────────────────────────────────────────────────────────

function slugId(prefix: string, index: number, label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return `${prefix}-${index + 1}${slug ? `-${slug}` : ''}`;
}

function ensureUniqueIds<T extends { id?: string }>(
  items: T[],
  prefix: string,
  labelOf: (item: T) => string,
): (T & { id: string })[] {
  const seen = new Set<string>();
  return items.map((item, i) => {
    let id = (item.id || '').trim() || slugId(prefix, i, labelOf(item));
    let n = 1;
    while (seen.has(id)) id = `${id}-${(n += 1)}`;
    seen.add(id);
    return { ...item, id };
  });
}

/**
 * Normalize raw AI JSON into a validated VisualBlock:
 * fills missing ids, stamps version, drops nothing silently (validation
 * throws on real problems; validateVisuals is the lossy variant).
 */
export function normalizeVisualBlock(raw: unknown): VisualBlock {
  const withIds = structuredCloneSafe(raw);
  const obj = (withIds || {}) as Record<string, unknown>;
  const data = (obj.data || {}) as Record<string, unknown>;
  if (Array.isArray(data.events)) {
    data.events = ensureUniqueIds(data.events, 'event', (e: any) => String(e?.label || ''));
  }
  if (Array.isArray(data.eras)) {
    data.eras = ensureUniqueIds(data.eras, 'era', (e: any) => String(e?.label || ''));
  }
  if (Array.isArray(data.nodes)) {
    data.nodes = ensureUniqueIds(data.nodes, 'node', (e: any) => String(e?.label || ''));
  }
  if (Array.isArray(data.edges)) {
    data.edges = ensureUniqueIds(data.edges, 'edge', (e: any) => String(e?.label || e?.relationship || ''));
  }
  if (Array.isArray(data.connections)) {
    data.connections = ensureUniqueIds(data.connections, 'conn', (e: any) => String(e?.label || e?.relationship || ''));
  }
  obj.data = data;
  if (typeof obj.version !== 'number') obj.version = 1;
  return validateVisualBlock(obj);
}

/** Lossy variant: never throws, returns [] when unusable. */
export function normalizeVisuals(raw: unknown): VisualBlock[] {
  if (!Array.isArray(raw)) return [];
  const out: VisualBlock[] = [];
  for (const entry of raw.slice(0, 3)) {
    try {
      out.push(normalizeVisualBlock(entry));
    } catch (err) {
      console.warn('[visual-objects] dropping invalid visual', err instanceof Error ? err.message : err);
    }
  }
  return out;
}

function structuredCloneSafe<T>(value: T): T {
  try {
    return JSON.parse(JSON.stringify(value ?? null)) as T;
  } catch {
    return value;
  }
}

// ─── Versioned history (undo / redo / save / restore) ────────────────────────

export interface VisualHistory {
  past: VisualBlock[];
  present: VisualBlock;
  future: VisualBlock[];
}

export function createHistory(initial: VisualBlock): VisualHistory {
  return { past: [], present: withBumpedVersion(initial, 1), future: [] };
}

function withBumpedVersion(block: VisualBlock, version: number): VisualBlock {
  return { ...block, version } as VisualBlock;
}

/** Push a new edited state; clears the redo stack, bumps the version. */
export function pushHistory(history: VisualHistory, next: VisualBlock): VisualHistory {
  const version = history.present.version + 1;
  return {
    past: [...history.past.slice(-49), history.present],
    present: withBumpedVersion(next, version),
    future: [],
  };
}

export function undoHistory(history: VisualHistory): VisualHistory {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistory(history: VisualHistory): VisualHistory {
  if (history.future.length === 0) return history;
  const [next, ...rest] = history.future;
  return {
    past: [...history.past, history.present],
    present: next,
    future: rest,
  };
}

export function canUndo(history: VisualHistory): boolean {
  return history.past.length > 0;
}

export function canRedo(history: VisualHistory): boolean {
  return history.future.length > 0;
}

// ─── Deterministic local refinements ─────────────────────────────────────────
// Small teacher intents ("remove this event", "add …") are applied locally
// without an LLM round-trip. Broader rewrites go through refineVisualPrompt.

export type LocalRefinement =
  | { op: 'remove_event'; id: string }
  | { op: 'remove_node'; id: string }
  | { op: 'remove_edge'; id: string }
  | { op: 'remove_connection'; id: string }
  | { op: 'add_event'; event: Partial<TimelineData['events'][number]> & { label: string } }
  | { op: 'add_node'; node: Partial<GraphData['nodes'][number]> & { label: string } }
  | { op: 'add_diagram_node'; node: Partial<DiagramData['nodes'][number]> & { label: string } }
  | { op: 'move_event'; id: string; direction: -1 | 1 }
  | { op: 'retitle'; title: string };

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`;
}

export function applyLocalRefinement(block: VisualBlock, op: LocalRefinement): VisualBlock {
  const next = structuredCloneSafe(block);
  if (op.op === 'retitle') {
    (next.data as { title: string }).title = op.title.trim().slice(0, 200);
    return validateVisualBlock(next);
  }
  if (next.type === 'timeline') {
    const data = next.data as TimelineData;
    if (op.op === 'remove_event') data.events = data.events.filter((e) => e.id !== op.id);
    else if (op.op === 'add_event') {
      data.events = [
        ...data.events,
        {
          id: newId('event'),
          label: op.event.label.slice(0, 200),
          date: (op.event.date || '').slice(0, 80),
          sortKey: (op.event.sortKey || '').slice(0, 80),
          description: (op.event.description || '').slice(0, 2000),
          category: (op.event.category || '').slice(0, 80),
          milestone: Boolean(op.event.milestone),
        },
      ];
    } else if (op.op === 'move_event') {
      const i = data.events.findIndex((e) => e.id === op.id);
      const j = i + op.direction;
      if (i >= 0 && j >= 0 && j < data.events.length) {
        const copy = [...data.events];
        const [moved] = copy.splice(i, 1);
        copy.splice(j, 0, moved);
        data.events = copy;
      }
    }
    return validateVisualBlock(next);
  }
  if (next.type === 'graph') {
    const data = next.data as GraphData;
    if (op.op === 'remove_node') {
      data.nodes = data.nodes.filter((n) => n.id !== op.id);
      data.edges = data.edges.filter((e) => e.from !== op.id && e.to !== op.id);
    } else if (op.op === 'remove_edge') {
      data.edges = data.edges.filter((e) => e.id !== op.id);
    } else if (op.op === 'add_node') {
      data.nodes = [
        ...data.nodes,
        {
          id: newId('node'),
          label: op.node.label.slice(0, 200),
          description: (op.node.description || '').slice(0, 2000),
          kind: (op.node.kind || '').slice(0, 80),
        },
      ];
    }
    return validateVisualBlock(next);
  }
  const data = (next as Extract<VisualBlock, { type: 'diagram' }>).data as DiagramData;
  if (op.op === 'remove_node') {
    data.nodes = data.nodes.filter((n) => n.id !== op.id);
    data.connections = data.connections.filter((c) => c.from !== op.id && c.to !== op.id);
  } else if (op.op === 'remove_connection') {
    data.connections = data.connections.filter((c) => c.id !== op.id);
  } else if (op.op === 'add_diagram_node') {
    data.nodes = [
      ...data.nodes,
      {
        id: newId('node'),
        label: op.node.label.slice(0, 200),
        description: (op.node.description || '').slice(0, 2000),
        shape: (op.node.shape || '').slice(0, 40),
        group: (op.node.group || '').slice(0, 80),
      },
    ];
  }
  return validateVisualBlock(next);
}

// ─── AI refinement prompt (single visual object only) ────────────────────────

// ─── Client storage helpers (stable ids + cross-source dedupe) ─────────────
// AI-generated parts embed visuals without ids; the table assigns real ones.
// These helpers give every block a stable key and collapse promotion
// duplicates (same structure from table + embedded content) by signature.

function blockSignature(block: VisualBlock): string {
  const data = block.data as { title?: string; events?: unknown[]; nodes?: unknown[] };
  const title = String(data.title || '').trim().toLowerCase();
  const count = Array.isArray(data.events)
    ? data.events.length
    : Array.isArray(data.nodes)
      ? data.nodes.length
      : 0;
  const first = Array.isArray(data.events)
    ? String((data.events[0] as { label?: string })?.label || '')
    : Array.isArray(data.nodes)
      ? String((data.nodes[0] as { label?: string })?.label || '')
      : '';
  return `${block.type}|${title}|${count}|${first.trim().toLowerCase()}`;
}

/** Assign stable synthetic ids to id-less (embedded) blocks. */
export function withStableIds(blocks: VisualBlock[], partNumber: number): VisualBlock[] {
  return blocks.map((block, i) => {
    if (block.id) return block;
    const slug = blockSignature(block).replace(/[^a-z0-9|]/g, '').slice(0, 24) || 'visual';
    return { ...block, id: `embedded-${partNumber}-${i}-${slug}` } as VisualBlock;
  });
}

/**
 * Collapse duplicates across table rows + embedded part content.
 * Prefers table rows (real ids) over embedded copies with the same signature.
 */
export function dedupeVisualBlocks(blocks: VisualBlock[]): VisualBlock[] {
  const bySignature = new Map<string, VisualBlock>();
  for (const block of blocks) {
    const key = blockSignature(block);
    const prev = bySignature.get(key);
    if (!prev) {
      bySignature.set(key, block);
      continue;
    }
    const prevReal = prev.id && !prev.id.startsWith('embedded-');
    const nextReal = block.id && !block.id.startsWith('embedded-');
    if (nextReal && !prevReal) bySignature.set(key, block);
    else if (prevReal === nextReal && block.version > prev.version) bySignature.set(key, block);
  }
  return [...bySignature.values()];
}

export function buildVisualRefinePrompt(  block: VisualBlock,
  instruction: string,
  language: string,
): { systemPrompt: string; userPrompt: string } {
  const shape =
    block.type === 'timeline'
      ? '{ "type": "timeline", "data": { "title": "...", "events": [{ "id": "...", "label": "...", "date": "...", "sortKey": "...", "description": "...", "category": "...", "milestone": false }], "eras": [{ "id": "...", "label": "...", "description": "..." }] } }'
      : block.type === 'graph'
        ? '{ "type": "graph", "data": { "title": "...", "nodes": [{ "id": "...", "label": "...", "description": "...", "kind": "..." }], "edges": [{ "id": "...", "from": "<node id>", "to": "<node id>", "label": "...", "relationship": "..." }] } }'
        : '{ "type": "diagram", "data": { "title": "...", "nodes": [{ "id": "...", "label": "...", "description": "...", "shape": "...", "group": "..." }], "connections": [{ "id": "...", "from": "<node id>", "to": "<node id>", "label": "...", "relationship": "..." }] } }';

  const systemPrompt = `You refine ONE visual learning object for R1 University. Reply with ONLY valid JSON, no markdown fences, no prose.

Required JSON shape for this ${block.type}:
${shape}

Rules:
- Output STRUCTURED EDUCATIONAL DATA only. NEVER emit SVG, HTML, CSS, DOM, pixel coordinates, positions, or rendering code.
- Keep existing item ids stable unless the teacher asked to remove them; new items get short alphanumeric ids (letters, digits, -/_).
- Preserve every item the instruction does not mention; change only what was asked.
- Graph edges and diagram connections MUST reference existing node ids.
- Timeline events stay in chronological order; include sortKey when dates are ambiguous.
- Write labels/descriptions in ${language === 'ar' ? 'Arabic (العربية)' : language === 'fr' ? 'French' : 'English'}.
- Respond ONLY with the JSON object.`;

  const userPrompt = `CURRENT ${block.type.toUpperCase()} OBJECT (JSON):
${JSON.stringify(block).slice(0, 8000)}

TEACHER INSTRUCTION:
${instruction.slice(0, 1000)}

Return the updated visual object as valid JSON.`;

  return { systemPrompt, userPrompt };
}

export { validateVisuals };
