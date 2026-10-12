// ─── Visual Learning Objects: shared types + strict validation ─────────────
// AI outputs STRUCTURED EDUCATIONAL DATA only. The AI must NEVER emit SVG,
// HTML, CSS, DOM, pixel coordinates, or rendering code — the R1 renderers own
// all visual presentation. These schemas enforce that boundary.

import { z } from 'zod';

export const VISUAL_OBJECT_TYPES = ['timeline', 'graph', 'diagram'] as const;
export type VisualObjectType = (typeof VISUAL_OBJECT_TYPES)[number];

export const VISUAL_NEEDS = ['required', 'optional', 'none'] as const;
export type VisualNeed = (typeof VISUAL_NEEDS)[number];

export const VISUAL_OBJECT_VERSION = 1;

// ─── String hygiene ──────────────────────────────────────────────────────────

const MAX_SHORT = 200;
const MAX_LONG = 2000;

const shortText = z.string().trim().min(1).max(MAX_SHORT);
const longText = z.string().trim().max(MAX_LONG).default('');
const optionalLong = z.string().trim().max(MAX_LONG).optional().default('');
const itemId = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[A-Za-z0-9_-]+$/, 'id must be alphanumeric with -/_');

// ─── Timeline ────────────────────────────────────────────────────────────────

export const TimelineEventSchema = z.object({
  id: itemId,
  label: shortText,
  date: z.string().trim().max(80).default(''),
  sortKey: z.string().trim().max(80).default(''),
  description: optionalLong,
  category: z.string().trim().max(80).optional().default(''),
  milestone: z.boolean().optional().default(false),
});
export type TimelineEvent = z.infer<typeof TimelineEventSchema>;

export const TimelineEraSchema = z.object({
  id: itemId,
  label: shortText,
  description: optionalLong,
});
export type TimelineEra = z.infer<typeof TimelineEraSchema>;

export const TimelineDataSchema = z.object({
  title: shortText,
  events: z.array(TimelineEventSchema).min(2).max(40),
  eras: z.array(TimelineEraSchema).max(10).optional().default([]),
});
export type TimelineData = z.infer<typeof TimelineDataSchema>;

// ─── Graph ───────────────────────────────────────────────────────────────────

export const GraphNodeSchema = z.object({
  id: itemId,
  label: shortText,
  description: optionalLong,
  kind: z.string().trim().max(80).optional().default(''),
});
export type GraphNode = z.infer<typeof GraphNodeSchema>;

export const GraphEdgeSchema = z.object({
  id: itemId,
  from: itemId,
  to: itemId,
  label: z.string().trim().max(120).optional().default(''),
  relationship: z.string().trim().max(80).optional().default(''),
});
export type GraphEdge = z.infer<typeof GraphEdgeSchema>;

export const GraphDataSchema = z.object({
  title: shortText,
  nodes: z.array(GraphNodeSchema).min(2).max(30),
  edges: z.array(GraphEdgeSchema).max(60),
});
export type GraphData = z.infer<typeof GraphDataSchema>;

// ─── Diagram ─────────────────────────────────────────────────────────────────

export const DiagramNodeSchema = z.object({
  id: itemId,
  label: shortText,
  description: optionalLong,
  shape: z.string().trim().max(40).optional().default(''),
  group: z.string().trim().max(80).optional().default(''),
});
export type DiagramNode = z.infer<typeof DiagramNodeSchema>;

export const DiagramConnectionSchema = z.object({
  id: itemId,
  from: itemId,
  to: itemId,
  label: z.string().trim().max(120).optional().default(''),
  relationship: z.string().trim().max(80).optional().default(''),
});
export type DiagramConnection = z.infer<typeof DiagramConnectionSchema>;

export const DiagramDataSchema = z.object({
  title: shortText,
  nodes: z.array(DiagramNodeSchema).min(2).max(30),
  connections: z.array(DiagramConnectionSchema).max(60),
});
export type DiagramData = z.infer<typeof DiagramDataSchema>;

// ─── Generic visual block (first-class lesson block) ─────────────────────────

export const VisualStyleSchema = z
  .object({
    orientation: z.enum(['horizontal', 'vertical', 'auto']).optional().default('auto'),
  })
  .catchall(z.unknown())
  .optional()
  .default({});

export const VisualBlockSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('timeline'),
    id: z.string().trim().max(80).optional().default(''),
    version: z.number().int().min(1).optional().default(1),
    data: TimelineDataSchema,
    style: VisualStyleSchema,
  }),
  z.object({
    type: z.literal('graph'),
    id: z.string().trim().max(80).optional().default(''),
    version: z.number().int().min(1).optional().default(1),
    data: GraphDataSchema,
    style: VisualStyleSchema,
  }),
  z.object({
    type: z.literal('diagram'),
    id: z.string().trim().max(80).optional().default(''),
    version: z.number().int().min(1).optional().default(1),
    data: DiagramDataSchema,
    style: VisualStyleSchema,
  }),
]);
export type VisualBlock = z.infer<typeof VisualBlockSchema>;

/** Persisted visual object row (lesson_visual_objects). */
export interface VisualObjectRow {
  id: string;
  lesson_id: string;
  part_number: number | null;
  type: VisualObjectType;
  version: number;
  data: TimelineData | GraphData | DiagramData;
  style: Record<string, unknown>;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

// ─── Forbidden-markup guard ──────────────────────────────────────────────────
// The model must describe educational content, never rendering instructions.
// Any payload carrying raw markup / coordinates is rejected outright.

const FORBIDDEN_KEY_RE = /^(svg|html|css|dom|canvas|markup|code|script|styleAttr|pixels?|coordinates?|position|absolutePosition|x|y|cx|cy|width|height|top|left|right|bottom|transform|d|path|polygon|viewBox)$/i;

const MARKUP_SNIPPET_RE = /<\s*(svg|html|body|div|span|canvas|script|style|path|polygon|circle|rect|foreignObject)\b/i;

function containsForbiddenKeys(value: unknown, path = '$'): string | null {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const hit = containsForbiddenKeys(value[i], `${path}[${i}]`);
      if (hit) return hit;
    }
    return null;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEY_RE.test(k)) return `${path}.${k}`;
      const hit = containsForbiddenKeys(v, `${path}.${k}`);
      if (hit) return hit;
    }
  }
  return null;
}

function containsMarkupSnippet(value: unknown): boolean {
  if (typeof value === 'string') return MARKUP_SNIPPET_RE.test(value);
  if (Array.isArray(value)) return value.some(containsMarkupSnippet);
  if (value !== null && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some(containsMarkupSnippet);
  }
  return false;
}

/** Rejects raw visual markup / coordinates before schema validation. */
export function assertNoRawMarkup(payload: unknown): void {
  const badKey = containsForbiddenKeys(payload);
  if (badKey) {
    throw new Error(
      `Visual data must be structured educational content — forbidden rendering key at ${badKey}`,
    );
  }
  if (containsMarkupSnippet(payload)) {
    throw new Error('Visual data must not contain SVG/HTML markup — structured data only');
  }
}

/** Strictly validate one AI-produced visual block; throws on any violation. */
export function validateVisualBlock(raw: unknown): VisualBlock {
  assertNoRawMarkup(raw);
  const parsed = VisualBlockSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(
      `Invalid visual object${first ? `: ${first.path.join('.')} — ${first.message}` : ''}`,
    );
  }
  const block = parsed.data as VisualBlock;
  // Referential integrity: edges/connections must point at known nodes.
  // (Zero edges/connections are tolerated as intermediate editing states —
  // the editors surface an "isolated node" hint until one is added.)
  if (block.type === 'graph') {
    const ids = new Set(block.data.nodes.map((n) => n.id));
    for (const e of block.data.edges) {
      if (!ids.has(e.from) || !ids.has(e.to)) {
        throw new Error(`Graph edge "${e.id}" references an unknown node`);
      }
    }
  }
  if (block.type === 'diagram') {
    const ids = new Set(block.data.nodes.map((n) => n.id));
    for (const c of block.data.connections) {
      if (!ids.has(c.from) || !ids.has(c.to)) {
        throw new Error(`Diagram connection "${c.id}" references an unknown node`);
      }
    }
  }
  return block;
}

/**
 * Validate the optional `visuals` array of a lesson part. Malformed entries
 * are dropped (safe fallback) so one bad visual can never crash the lesson.
 * Caps at 3 visuals per part to avoid clutter.
 */
export function validateVisuals(raw: unknown): VisualBlock[] {
  if (!Array.isArray(raw)) return [];
  const out: VisualBlock[] = [];
  for (const entry of raw.slice(0, 3)) {
    try {
      out.push(validateVisualBlock(entry));
    } catch (err) {
      console.warn('[visual-objects] dropping invalid visual block', err instanceof Error ? err.message : err);
    }
  }
  return out;
}

/** AI visual-need envelope: { visual_need, visual_type, visual_data }. */
export const VisualNeedEnvelopeSchema = z.object({
  visual_need: z.enum(VISUAL_NEEDS),
  visual_type: z.enum(VISUAL_OBJECT_TYPES).nullable().optional(),
  visual_data: z.unknown().nullable().optional(),
});

export interface VisualNeedDecision {
  visual_need: VisualNeed;
  visual_type: VisualObjectType | null;
  visual_data: VisualBlock | null;
}

export function validateVisualNeedEnvelope(raw: unknown): VisualNeedDecision {
  const parsed = VisualNeedEnvelopeSchema.safeParse(raw);
  if (!parsed.success) {
    return { visual_need: 'none', visual_type: null, visual_data: null };
  }
  const { visual_need, visual_type, visual_data } = parsed.data;
  if (visual_need === 'none' || !visual_type) {
    return { visual_need: 'none', visual_type: null, visual_data: null };
  }
  try {
    const block = validateVisualBlock({ ...(visual_data as object), type: visual_type });
    return { visual_need, visual_type, visual_data: block };
  } catch {
    return { visual_need, visual_type: null, visual_data: null };
  }
}
