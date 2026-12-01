// ─── R1 Presentation Agent: strict operation language (M3, M10, Phase 2) ────
// The model emits ONLY these ops. Structured payloads are still closed and
// validated; authored code travels through exactly two ops (`set_custom_code`
// for an html element block, `set_slide_source` for a slide scene) and is
// sanitized server-side before it can enter a document. Everything else —
// invented kinds, raw markup smuggled through other fields, image URLs — is
// rejected here and re-checked by the pipeline before commit.

import { z } from 'zod';
import { COMPONENT_KINDS, CustomCodeSchema, SlideSourcePayloadSchema } from '../schema';
import { ChartDataSchema, DiagramDataSchema, TableDataSchema, TimelineDataSchema } from '../schema';
import { TextContentSchema } from '../schema';
import { AlignOpSchema, DistributeOrientationSchema, EasingSchema, EntranceTypeSchema, EmphasisTypeSchema, ExitTypeSchema, LayerOpSchema, SlideTransitionSchema, StackDirectionSchema } from './enums';

const idRef = z.string().trim().min(1).max(80);
const slideRef = z.string().trim().min(1).max(80);
/**
 * Element ops accept slideId, slideRef (batch slide), or neither (global id
 * search). Slide-level ops accept the same scope: a slide created earlier in
 * the batch has no real id yet, so it can only be named by its create_slide
 * ref — with neither present the current slide is assumed (same tolerance
 * set_slide_source and add_element have).
 */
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
  /** Server-verified uploaded image asset handle (from ATTACHED REFERENCE FILES). */
  assetId: idRef.optional(),
  imageSlot: z.object({
    subject: z.string().trim().min(1).max(300),
    aspect: z.string().trim().max(20).optional(),
    assetId: idRef.optional(),
  }).strict().optional(),
  tableData: TableDataSchema.optional(),
  chartData: ChartDataSchema.optional(),
  timelineData: TimelineDataSchema.optional(),
  diagramData: DiagramDataSchema.optional(),
  /** M10: authored markup/styles/behaviour — only valid on kind=html. */
  code: CustomCodeSchema.optional(),
}).strict();

const mediaPatch = z.object({
  autoplay: z.boolean().optional(),
  loop: z.boolean().optional(),
  muted: z.boolean().optional(),
  volume: boundedNum(0, 1).optional(),
  start: boundedNum(0, 86400).optional(),
  end: z.number().positive().max(86400).nullable().optional(),
}).strict().optional();

export const AgentOpSchema = z.discriminatedUnion('op', [
  // ── slides ──
  z.object({ op: z.literal('create_slide'), slideId: idRef.optional(), ref: slideRef.optional(), name: z.string().trim().max(200).optional(), afterSlideId: idRef.optional() }).strict(),
  z.object({ op: z.literal('duplicate_slide'), ...slideScope }).strict(),
  z.object({ op: z.literal('delete_slide'), ...slideScope }).strict(),
  z.object({ op: z.literal('reorder_slide'), ...slideScope, toIndex: z.number().int().min(0).max(200) }).strict(),
  z.object({ op: z.literal('rename_slide'), ...slideScope, name: z.string().trim().max(200) }).strict(),
  z.object({ op: z.literal('set_slide_background'), ...slideScope, fill: z.string().trim().max(40) }).strict(),
  z.object({ op: z.literal('set_slide_notes'), ...slideScope, notes: z.string().max(5000) }).strict(),
  z.object({ op: z.literal('toggle_slide_hidden'), ...slideScope, hidden: z.boolean() }).strict(),
  z.object({ op: z.literal('set_slide_transition'), ...slideScope, transition: SlideTransitionSchema, duration: boundedNum(0, 10).optional() }).strict(),
  z.object({ op: z.literal('update_media'), ...slideScope, elementId: idRef, imageUrl: z.string().trim().min(1).max(2000).optional(), media: mediaPatch }).strict(),
  // ── slide source (Phase 2) ──
  // The slide's canonical scene as one atomic artifact — the same sanitized
  // source object the slide stores. expectedSourceVersion is the revision the
  // context reported; a mismatch means someone else committed first.
  z.object({
    op: z.literal('set_slide_source'), ...slideScope,
    source: SlideSourcePayloadSchema,
    expectedSourceVersion: z.number().int().min(1).max(1000000).optional(),
    narrative: z.object({
      purpose: z.string().trim().max(500).optional(),
      keyMessage: z.string().trim().max(500).optional(),
      role: z.string().trim().max(120).optional(),
      visualFocus: z.string().trim().max(300).optional(),
      transitionIntent: z.string().trim().max(300).optional(),
    }).strict().optional(),
  }).strict(),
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
  z.object({ op: z.literal('set_layer'), ...slideScope, elementId: idRef, layerOp: LayerOpSchema }).strict(),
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
  z.object({ op: z.literal('align'), ...slideScope, elementIds: z.array(idRef).min(2).max(50), alignOp: AlignOpSchema }).strict(),
  z.object({ op: z.literal('distribute'), ...slideScope, elementIds: z.array(idRef).min(3).max(50), orientation: DistributeOrientationSchema }).strict(),
  z.object({ op: z.literal('stack'), ...slideScope, elementIds: z.array(idRef).min(2).max(50), direction: StackDirectionSchema, gap: boundedNum(0, 400).optional(), align: z.enum(['start', 'center', 'end']).optional() }).strict(),
  z.object({ op: z.literal('update_data'), ...slideScope, elementId: idRef, field: z.enum(['tableData', 'chartData', 'timelineData', 'diagramData']), value: z.unknown() }).strict(),
  // ── authored code (M10) ──
  z.object({
    op: z.literal('set_custom_code'), ...slideScope,
    elementId: idRef, code: CustomCodeSchema,
  }).strict(),
  // ── presentation ──
  z.object({ op: z.literal('apply_theme'), theme: z.string().trim().min(1).max(120) }).strict(),
  z.object({
    op: z.literal('update_theme'),
    theme: z.object({
      name: z.string().trim().min(1).max(120).optional(),
      variant: z.enum(['hero', 'editorial', 'minimal', 'two-column', 'data', 'quote', 'divider']).optional(),
      tokens: z.record(z.string().trim().max(80)).optional(),
      fontPair: z.object({
        display: z.string().trim().min(1).max(120).optional(),
        body: z.string().trim().min(1).max(120).optional(),
      }).strict().optional(),
    }).strict(),
  }).strict(),
  z.object({ op: z.literal('update_title'), title: z.string().trim().min(1).max(300) }).strict(),
  z.object({
    op: z.literal('set_deck_story'),
    story: z.object({
      topic: z.string().trim().max(300).optional(),
      audience: z.string().trim().max(300).optional(),
      goal: z.string().trim().max(500).optional(),
      tone: z.string().trim().max(120).optional(),
      narrativeArc: z.string().trim().max(500).optional(),
      visualLanguage: z.string().trim().max(500).optional(),
    }).strict(),
  }).strict(),
  z.object({
    op: z.literal('set_animation'), ...slideScope, elementId: idRef,
    animation: z.object({
      entrance: z.object({ type: EntranceTypeSchema, duration: boundedNum(0, 10).optional(), delay: boundedNum(0, 30).optional(), easing: EasingSchema.optional() }).strict().optional(),
      emphasis: z.object({ type: EmphasisTypeSchema, duration: boundedNum(0, 10).optional(), delay: boundedNum(0, 30).optional(), easing: EasingSchema.optional() }).strict().optional(),
      exit: z.object({ type: ExitTypeSchema, duration: boundedNum(0, 10).optional(), delay: boundedNum(0, 30).optional(), easing: EasingSchema.optional() }).strict().optional(),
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
// Structured text/data strings must never carry scripts, iframes, event
// handlers, or markup the renderer would execute. Rendering escapes
// everything, and the agent layer rejects hostile payloads first so they never
// enter state.
//
// M10: authored code is a sanctioned exception, and only as the `code`
// payload of `set_custom_code` / `props.code`, or the `source` payload of
// `set_slide_source`. Those payloads are not trusted here — they go straight
// to custom-code.ts, which rebuilds the markup from an allowlist, scopes the
// CSS, and policy-checks the script. No other field, and no other nesting,
// may carry markup.

const DANGEROUS_RE = /<\s*(script|iframe|object|embed|form|style|link|meta|base)\b|on[a-z]+\s*=\s*["']|javascript\s*:/i;

/** The paths whose contents are authored code rather than data. */
function isAuthoredCodePath(path: string): boolean {
  return /(^|\.)code(\.|$)/.test(path) || /\.code\./.test(path) || /(^|\.)source(\.|$)/.test(path) || /\.source\./.test(path);
}

export function assertNoDangerousMarkup(value: unknown, path = '$'): void {
  if (isAuthoredCodePath(path)) return;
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

/** Collect all server-verified `assetId` handles referenced inside an ops batch. */
export function collectReferencedAssetIds(ops: AgentOp[]): string[] {
  const out = new Set<string>();
  for (const op of ops) {
    if (op.op === 'add_element' && op.props) {
      if (typeof op.props.assetId === 'string' && op.props.assetId.trim()) {
        out.add(op.props.assetId.trim());
      }
      if (typeof op.props.imageSlot?.assetId === 'string' && op.props.imageSlot.assetId.trim()) {
        out.add(op.props.imageSlot.assetId.trim());
      }
    }
  }
  return [...out];
}

/**
 * The authored-code counterpart: reject a code payload that tries to smuggle
 * anything the sanitizer could not rebuild. The sanitizer is still the final
 * authority (it strips rather than throws), this only fails fast on the
 * obvious escapes so the agent gets a precise reason to retry.
 */
export function assertCodePayloadIsBounded(code: unknown): void {
  if (code === null || typeof code !== 'object') return;
  for (const [k, v] of Object.entries(code as Record<string, unknown>)) {
    if (!['html', 'css', 'js'].includes(k)) {
      throw new Error(`code.${k} is not an authored-code field (only html, css, js)`);
    }
    if (typeof v !== 'string') throw new Error(`code.${k} must be a string`);
  }
}
