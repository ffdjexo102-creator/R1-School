// ─── R1 Presentation Agent: strict operation language (M3) ───────────────────
// The model emits ONLY these ops. Everything else — HTML, CSS, SVG, JS,
// coordinates-drawing, invented kinds, image URLs — is rejected by schema
// here and re-checked by the server pipeline before commit.

import { z } from 'zod';
import { COMPONENT_KINDS } from '../schema';
import { ChartDataSchema, DiagramDataSchema, TableDataSchema, TimelineDataSchema } from '../schema';
import { TextContentSchema } from '../schema';

const idRef = z.string().trim().min(1).max(80);
const slideRef = z.string().trim().min(1).max(80);
/** Element ops accept slideId, slideRef (batch slide), or neither (global id search). */
const slideScope = {
  slideId: idRef.optional(),
  slideRef: slideRef.optional(),
};

const boundedNum = (min: number, max: number) =>
  z.number().finite().min(min).max(max);

const appearancePatch = z.object({
  fill: z.string().trim().max(40).optional(),
  stroke: z.string().trim().max(40).optional(),
  strokeWidth: boundedNum(0, 40).optional(),
  radius: boundedNum(0, 400).optional(),
  opacity: boundedNum(0, 1).optional(),
}).strict();

const textPatch = TextContentSchema;

const runPatch = z.object({
  weight: z.enum(['normal', 'bold']).optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  color: z.string().trim().max(40).optional(),
  fontSize: boundedNum(1, 800).optional(),
  fontFamily: z.string().trim().max(120).optional(),
}).strict();

const elementProps = z.object({
  text: textPatch.optional(),
  appearance: appearancePatch.optional(),
  imageSlot: z.object({
    subject: z.string().trim().min(1).max(300),
    aspect: z.string().trim().max(20).optional(),
  }).strict().optional(),
  tableData: TableDataSchema.optional(),
  chartData: ChartDataSchema.optional(),
  timelineData: TimelineDataSchema.optional(),
  diagramData: DiagramDataSchema.optional(),
}).strict();

export const AgentOpSchema = z.discriminatedUnion('op', [
  // ── slides ──
  z.object({ op: z.literal('create_slide'), slideId: idRef.optional(), ref: slideRef.optional(), name: z.string().trim().max(200).optional(), afterSlideId: idRef.optional() }).strict(),
  z.object({ op: z.literal('duplicate_slide'), slideId: idRef }).strict(),
  z.object({ op: z.literal('delete_slide'), slideId: idRef }).strict(),
  z.object({ op: z.literal('reorder_slide'), slideId: idRef, toIndex: z.number().int().min(0).max(200) }).strict(),
  z.object({ op: z.literal('rename_slide'), slideId: idRef, name: z.string().trim().max(200) }).strict(),
  z.object({ op: z.literal('set_slide_background'), slideId: idRef, fill: z.string().trim().max(40) }).strict(),
  z.object({ op: z.literal('set_slide_notes'), slideId: idRef, notes: z.string().max(5000) }).strict(),
  z.object({ op: z.literal('toggle_slide_hidden'), slideId: idRef, hidden: z.boolean() }).strict(),
  z.object({ op: z.literal('set_slide_transition'), slideId: idRef, transition: z.enum(['none', 'fade', 'slide']), duration: boundedNum(0, 10).optional() }).strict(),
  // ── elements ──
  z.object({
    op: z.literal('add_element'), slideId: idRef.optional(), slideRef: slideRef.optional(),
    kind: z.enum(COMPONENT_KINDS), ref: z.string().trim().min(1).max(80).optional(),
    x: boundedNum(0, 2560).optional(), y: boundedNum(0, 2560).optional(),
    w: boundedNum(1, 2560).optional(), h: boundedNum(1, 2560).optional(),
    props: elementProps.optional(),
  }).strict(),
  z.object({ op: z.literal('duplicate_element'), ...slideScope, elementIds: z.array(idRef).min(1).max(50) }).strict(),
  z.object({ op: z.literal('remove_element'), ...slideScope, elementIds: z.array(idRef).min(1).max(50) }).strict(),
  z.object({ op: z.literal('move_element'), ...slideScope, moves: z.record(idRef, z.object({ x: boundedNum(-2560, 5120), y: boundedNum(-2560, 5120) }).strict()).refine((m) => Object.keys(m).length >= 1 && Object.keys(m).length <= 50, 'moves: 1-50 entries') }).strict(),
  z.object({ op: z.literal('resize_element'), ...slideScope, elementId: idRef, w: boundedNum(1, 2560), h: boundedNum(1, 2560), x: boundedNum(-2560, 5120).optional(), y: boundedNum(-2560, 5120).optional() }).strict(),
  z.object({ op: z.literal('rotate_element'), ...slideScope, elementId: idRef, rotation: boundedNum(-180, 180) }).strict(),
  z.object({ op: z.literal('update_text'), ...slideScope, elementId: idRef, text: textPatch }).strict(),
  z.object({ op: z.literal('update_run'), ...slideScope, elementId: idRef, paragraph: z.number().int().min(0).max(99), run: z.number().int().min(0).max(199), patch: runPatch }).strict(),
  z.object({ op: z.literal('update_appearance'), ...slideScope, elementIds: z.array(idRef).min(1).max(50), appearance: appearancePatch }).strict(),
  z.object({ op: z.literal('set_layer'), ...slideScope, elementId: idRef, layerOp: z.enum(['forward', 'front', 'backward', 'back']) }).strict(),
  z.object({ op: z.literal('set_lock'), ...slideScope, elementIds: z.array(idRef).min(1).max(50), locked: z.boolean() }).strict(),
  z.object({ op: z.literal('set_hidden'), ...slideScope, elementIds: z.array(idRef).min(1).max(50), hidden: z.boolean() }).strict(),
  z.object({ op: z.literal('update_slot'), ...slideScope, elementId: idRef, subject: z.string().trim().min(1).max(300).optional(), aspect: z.string().trim().max(20).optional() }).strict(),
  z.object({
    op: z.literal('set_crop'), ...slideScope, elementId: idRef,
    crop: z.object({ x: boundedNum(0, 1), y: boundedNum(0, 1), w: z.number().finite().positive().max(1), h: z.number().finite().positive().max(1), zoom: boundedNum(1, 8).optional() }).strict().nullable(),
    fit: z.enum(['fit', 'fill']).optional(),
    focalX: boundedNum(0, 1).optional(), focalY: boundedNum(0, 1).optional(),
  }).strict(),
  // ── composition ──
  z.object({ op: z.literal('group'), ...slideScope, elementIds: z.array(idRef).min(2).max(50) }).strict(),
  z.object({ op: z.literal('ungroup'), ...slideScope, groupId: idRef }).strict(),
  z.object({ op: z.literal('align'), ...slideScope, elementIds: z.array(idRef).min(2).max(50), alignOp: z.enum(['left', 'center-h', 'right', 'top', 'center-v', 'bottom']) }).strict(),
  z.object({ op: z.literal('distribute'), ...slideScope, elementIds: z.array(idRef).min(3).max(50), orientation: z.enum(['horizontal', 'vertical']) }).strict(),
  z.object({ op: z.literal('stack'), ...slideScope, elementIds: z.array(idRef).min(2).max(50), direction: z.enum(['row', 'column']), gap: boundedNum(0, 400).optional(), align: z.enum(['start', 'center', 'end']).optional() }).strict(),
  z.object({ op: z.literal('update_data'), ...slideScope, elementId: idRef, field: z.enum(['tableData', 'chartData', 'timelineData', 'diagramData']), value: z.unknown() }).strict(),
  // ── presentation ──
  z.object({ op: z.literal('apply_theme'), theme: z.string().trim().min(1).max(120) }).strict(),
  z.object({ op: z.literal('update_title'), title: z.string().trim().min(1).max(300) }).strict(),
  z.object({
    op: z.literal('set_animation'), ...slideScope, elementId: idRef,
    animation: z.object({
      entrance: z.object({ type: z.string().trim().max(40), duration: boundedNum(0, 10).optional(), delay: boundedNum(0, 30).optional(), easing: z.enum(['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out']).optional() }).strict().optional(),
      emphasis: z.object({ type: z.string().trim().max(40), duration: boundedNum(0, 10).optional(), delay: boundedNum(0, 30).optional(), easing: z.enum(['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out']).optional() }).strict().optional(),
      exit: z.object({ type: z.string().trim().max(40), duration: boundedNum(0, 10).optional(), delay: boundedNum(0, 30).optional(), easing: z.enum(['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out']).optional() }).strict().optional(),
    }).strict().nullable(),
  }).strict(),
]);

export type AgentOp = z.infer<typeof AgentOpSchema>;

/** Model envelope: plan + operations + self-declared summary. */
export const AgentResponseSchema = z.object({
  plan: z.array(z.string().trim().max(300)).max(20).default([]),
  operations: z.array(AgentOpSchema).min(1).max(120),
  summary: z.array(z.string().trim().max(200)).max(20).default([]),
  destructive: z.boolean().default(false),
}).strict();

export type AgentResponse = z.infer<typeof AgentResponseSchema>;

const MAX_OPS = 120;

/** Parse + bound a raw model response. Throws with a clear message. */
export function parseAgentResponse(raw: unknown): AgentResponse {
  const parsed = AgentResponseSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(
      `Invalid agent response${first ? `: ${first.path.join('.')} — ${first.message}` : ''}`,
    );
  }
  if (parsed.data.operations.length > MAX_OPS) {
    throw new Error(`Too many operations (max ${MAX_OPS})`);
  }
  return parsed.data;
}

// ─── Dangerous-markup guard ──────────────────────────────────────────────────
// Text/data strings must never carry scripts, iframes, event handlers, or
// markup the renderer would execute. Rendering escapes everything, but the
// agent layer rejects it first so hostile payloads never enter state.

const DANGEROUS_RE = /<\s*(script|iframe|object|embed|form|style|link|meta|base)\b|on[a-z]+\s*=\s*["']|javascript\s*:/i;

export function assertNoDangerousMarkup(value: unknown, path = '$'): void {
  if (typeof value === 'string') {
    if (DANGEROUS_RE.test(value)) throw new Error(`Dangerous markup rejected at ${path}`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoDangerousMarkup(v, `${path}[${i}]`));
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      // No image URLs from the model, ever — slots carry subjects, users paste.
      if (/^(imageUrl|.*url|.*src|href)$/i.test(k) && typeof v === 'string' && v.length > 0) {
        throw new Error(`Model-provided URLs are forbidden at ${path}.${k} (use image slots)`);
      }
      assertNoDangerousMarkup(v, `${path}.${k}`);
    }
  }
}
