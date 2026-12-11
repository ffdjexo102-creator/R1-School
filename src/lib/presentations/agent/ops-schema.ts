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
import { AlignOpSchema, DistributeOrientationSchema, EasingSchema, EntranceTypeSchema, EmphasisTypeSchema, ExitTypeSchema, LayerOpSchema, SlideTransitionSchema, StackDirectionSchema, ThemeVariantSchema } from './enums';

export const STORY_TONE_MAX = 120;

/** Trim text on a clean word boundary without cutting words in half. */
function trimWordBounded(raw: string, maxLen: number): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  const bounded = lastSpace >= Math.floor(maxLen * 0.45) ? sliced.slice(0, lastSpace) : sliced;
  return bounded.replace(/[,;:\-—–]+$/g, '').trim();
}

/**
 * Semantically normalize `story.tone` so verbose sentences or rationale-length
 * prose always condense into a concise tonal label <= STORY_TONE_MAX (120) chars.
 */
export function normalizeStoryTone(raw: string, maxLen = STORY_TONE_MAX): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const firstClause = clean.split(/\s*[—–:;.!?]\s*/)[0]?.trim() ?? '';
  if (firstClause.length >= 8 && firstClause.length <= maxLen) {
    return firstClause.replace(/[,;:\-—–]+$/g, '').trim();
  }
  return trimWordBounded(clean, maxLen);
}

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
      variant: ThemeVariantSchema.optional(),
      tokens: z.record(z.string().trim().max(160)).optional(),
      fontPair: z.object({
        display: z.string().trim().min(1).max(120).optional(),
        body: z.string().trim().min(1).max(120).optional(),
        mono: z.string().trim().min(1).max(120).optional(),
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
      tone: z.string().trim().max(STORY_TONE_MAX).optional(),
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

/** Single authoritative list of every canonical operation discriminator in AgentOpSchema. */
export const CANONICAL_OP_NAMES = AgentOpSchema.options.map(
  (opt) => opt.shape.op.value,
) as readonly AgentOp['op'][];

const OP_NAME_ALIASES: Record<string, AgentOp['op']> = {
  set_title: 'update_title',
  set_deck_title: 'update_title',
  rename_deck: 'update_title',
  rename_presentation: 'update_title',
  update_deck_story: 'set_deck_story',
  set_story: 'set_deck_story',
  update_story: 'set_deck_story',
  add_slide: 'create_slide',
  new_slide: 'create_slide',
  insert_slide: 'create_slide',
  update_slide_source: 'set_slide_source',
  set_source: 'set_slide_source',
  update_source: 'set_slide_source',
  replace_slide_source: 'set_slide_source',
  write_slide_source: 'set_slide_source',
  set_slide_html: 'set_slide_source',
  set_slide_code: 'set_slide_source',
  set_slide_design: 'set_slide_source',
  author_slide_source: 'set_slide_source',
  update_slide_html: 'set_slide_source',
  render_slide: 'set_slide_source',
  design_slide: 'set_slide_source',
  update_slide_background: 'set_slide_background',
  set_background: 'set_slide_background',
  update_background: 'set_slide_background',
  update_slide_transition: 'set_slide_transition',
  set_transition: 'set_slide_transition',
  set_slide_animation: 'set_slide_transition',
  slide_transition: 'set_slide_transition',
  update_slide_notes: 'set_slide_notes',
  set_notes: 'set_slide_notes',
  set_slide_title: 'rename_slide',
  set_slide_name: 'rename_slide',
  update_slide_name: 'rename_slide',
  remove_slide: 'delete_slide',
  clone_slide: 'duplicate_slide',
  copy_slide: 'duplicate_slide',
  move_slide: 'reorder_slide',
  hide_slide: 'toggle_slide_hidden',
  create_element: 'add_element',
  insert_element: 'add_element',
  delete_element: 'remove_element',
  delete_elements: 'remove_element',
  remove_elements: 'remove_element',
  clone_element: 'duplicate_element',
  copy_element: 'duplicate_element',
  set_text: 'update_text',
  edit_text: 'update_text',
  replace_text: 'update_text',
  set_style: 'update_appearance',
  style_element: 'update_appearance',
  update_style: 'update_appearance',
  set_appearance: 'update_appearance',
  update_custom_code: 'set_custom_code',
  set_code: 'set_custom_code',
  update_animation: 'set_animation',
  add_animation: 'set_animation',
  animate_element: 'set_animation',
  set_motion: 'set_animation',
  set_element_animation: 'set_animation',
};

const ELEMENT_SHORTHAND_KINDS: Record<string, (typeof COMPONENT_KINDS)[number]> = {
  add_image: 'image',
  insert_image: 'image',
  place_image: 'image',
  add_image_slot: 'image-slot',
  insert_image_slot: 'image-slot',
  add_text: 'paragraph',
  insert_text: 'paragraph',
  add_paragraph: 'paragraph',
  add_heading: 'heading',
  add_title: 'heading',
  add_subheading: 'subheading',
  add_caption: 'caption',
  add_list: 'list',
  add_numbered_list: 'numbered-list',
  add_quote: 'quote',
  add_chart: 'bar-chart',
  add_table: 'table',
  add_timeline: 'timeline',
  add_diagram: 'flowchart',
  add_shape: 'rect',
  add_rect: 'rect',
  add_circle: 'circle',
  add_html: 'html',
  add_custom_code: 'html',
};

const SLIDE_PATCH_ALIAS_OPS = new Set([
  'update_slide',
  'edit_slide',
  'modify_slide',
  'patch_slide',
  'set_slide',
]);

const ELEMENT_PATCH_ALIAS_OPS = new Set([
  'update_element',
  'edit_element',
  'modify_element',
  'patch_element',
  'set_element',
]);

const DROPPABLE_NOOP_OPS = new Set([
  'noop',
  'no_op',
  'comment',
  'note',
  'plan',
  'add_fragment',
  'set_fragment',
  'set_fragments',
  'update_fragment',
  'configure_fragments',
]);

const UPDATE_THEME_ALIAS_OPS = new Set([
  'set_theme_tokens',
  'set_design_system',
  'configure_theme',
  'apply_custom_theme',
  'customize_theme',
]);

const THEME_AMBIGUOUS_ALIASES = new Set(['set_theme', 'change_theme', 'select_theme']);

const FLAT_STORY_KEYS = [
  'topic',
  'audience',
  'goal',
  'purpose',
  'tone',
  'narrativeArc',
  'narrative',
  'visualLanguage',
  'designLanguage',
] as const;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function toSnakeCaseOp(rawOp: string): string {
  return rawOp
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_')
    .toLowerCase();
}

function normalizeNullableCode(code: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...code };
  if (out.css === null) out.css = '';
  if (out.js === null) out.js = '';
  return out;
}

function normalizeStoryObject(rawStory: Record<string, unknown>): Record<string, unknown> {
  const story: Record<string, unknown> = { ...rawStory };
  if (story.goal === undefined && story.purpose !== undefined) {
    story.goal = story.purpose;
    delete story.purpose;
  }
  if (story.narrativeArc === undefined && story.narrative !== undefined) {
    story.narrativeArc = story.narrative;
    delete story.narrative;
  }
  if (story.visualLanguage === undefined && story.designLanguage !== undefined) {
    story.visualLanguage = story.designLanguage;
    delete story.designLanguage;
  }
  for (const k of Object.keys(story)) {
    if (story[k] === null) delete story[k];
  }
  if (typeof story.tone === 'string') {
    story.tone = normalizeStoryTone(story.tone);
  }
  const caps: readonly [string, number][] = [
    ['topic', 300],
    ['audience', 300],
    ['goal', 500],
    ['narrativeArc', 500],
    ['visualLanguage', 500],
  ];
  for (const [key, max] of caps) {
    const val = story[key];
    if (typeof val === 'string' && val.length > max) {
      story[key] = trimWordBounded(val, max);
    }
  }
  return story;
}

function normalizeUpdateThemeObject(rawTheme: Record<string, unknown>): Record<string, unknown> {
  const theme: Record<string, unknown> = { ...rawTheme };
  for (const k of ['name', 'variant', 'tokens', 'fontPair'] as const) {
    if (theme[k] === null) delete theme[k];
  }
  if (isPlainObject(theme.fontPair)) {
    const fp: Record<string, unknown> = { ...theme.fontPair };
    for (const fk of Object.keys(fp)) {
      if (fp[fk] === null || (typeof fp[fk] === 'string' && fp[fk].trim() === '')) {
        delete fp[fk];
      }
    }
    theme.fontPair = fp;
  }
  if (isPlainObject(theme.tokens)) {
    const toks: Record<string, unknown> = { ...theme.tokens };
    for (const tk of Object.keys(toks)) {
      if (toks[tk] === null || (typeof toks[tk] === 'string' && toks[tk].trim() === '')) {
        delete toks[tk];
      }
    }
    theme.tokens = toks;
  }
  return theme;
}

/**
 * Safely normalize unambiguous casing, wrapper-key, legacy op aliases, and
 * `story.tone` / nullable authored-code drift before strict schema validation.
 * Unsupported / invented op names pass through untouched so Zod rejects them.
 */
export function normalizeAgentOp(raw: unknown): unknown {
  if (!isPlainObject(raw)) return raw;
  const copy: Record<string, unknown> = { ...raw };

  if (copy.op === undefined) {
    for (const key of ['type', 'action', 'operation', 'name', 'cmd', 'command', 'tool'] as const) {
      if (typeof copy[key] === 'string' && copy[key].trim().length > 0) {
        copy.op = copy[key];
        delete copy[key];
        break;
      }
    }
  }

  // Handle nested wrapper `{ op: { ... } }` or `{ params: { ... } }` when `copy.op` is not yet canonical
  if (isPlainObject(copy.op) && typeof copy.op.op === 'string') {
    const inner = copy.op;
    delete copy.op;
    Object.assign(copy, inner);
  }
  if (isPlainObject(copy.params) && typeof copy.op === 'string') {
    const p = copy.params;
    delete copy.params;
    for (const [pk, pv] of Object.entries(p)) {
      if (copy[pk] === undefined) copy[pk] = pv;
    }
  }
  if (isPlainObject(copy.payload) && typeof copy.op === 'string') {
    const p = copy.payload;
    delete copy.payload;
    for (const [pk, pv] of Object.entries(p)) {
      if (copy[pk] === undefined) copy[pk] = pv;
    }
  }

  if (typeof copy.op !== 'string') return copy;

  const normalizedName = toSnakeCaseOp(copy.op);
  if (SLIDE_PATCH_ALIAS_OPS.has(normalizedName)) {
    if (
      isPlainObject(copy.source) ||
      typeof copy.html === 'string' ||
      typeof copy.css === 'string'
    ) {
      copy.op = 'set_slide_source';
    } else if (typeof copy.fill === 'string' || typeof copy.background === 'string') {
      copy.op = 'set_slide_background';
      if (copy.fill === undefined && typeof copy.background === 'string') {
        copy.fill = copy.background;
        delete copy.background;
      }
    } else if (typeof copy.transition === 'string') {
      copy.op = 'set_slide_transition';
    } else if (typeof copy.notes === 'string') {
      copy.op = 'set_slide_notes';
    } else if (typeof copy.name === 'string' || typeof copy.title === 'string') {
      copy.op = 'rename_slide';
      if (copy.name === undefined && typeof copy.title === 'string') {
        copy.name = copy.title;
        delete copy.title;
      }
    } else if (typeof copy.hidden === 'boolean') {
      copy.op = 'toggle_slide_hidden';
    }
  } else if (ELEMENT_PATCH_ALIAS_OPS.has(normalizedName)) {
    if (copy.text !== undefined || typeof copy.content === 'string') {
      copy.op = 'update_text';
      if (copy.text === undefined && typeof copy.content === 'string') {
        copy.text = { paragraphs: [{ runs: [{ text: copy.content }] }] };
        delete copy.content;
      }
    } else if (isPlainObject(copy.code)) {
      copy.op = 'set_custom_code';
    } else if (copy.animation !== undefined || copy.motion !== undefined) {
      copy.op = 'set_animation';
      if (copy.animation === undefined && copy.motion !== undefined) {
        copy.animation = copy.motion;
        delete copy.motion;
      }
    } else if (isPlainObject(copy.appearance) || isPlainObject(copy.style) || copy.fill !== undefined || copy.stroke !== undefined) {
      copy.op = 'update_appearance';
      if (copy.appearance === undefined) {
        if (isPlainObject(copy.style)) {
          copy.appearance = copy.style;
          delete copy.style;
        } else {
          const liftedApp: Record<string, unknown> = {};
          for (const ak of ['fill', 'stroke', 'strokeWidth', 'radius', 'opacity'] as const) {
            if (copy[ak] !== undefined) {
              liftedApp[ak] = copy[ak];
              delete copy[ak];
            }
          }
          copy.appearance = liftedApp;
        }
      }
    } else if (typeof copy.w === 'number' && typeof copy.h === 'number') {
      copy.op = 'resize_element';
    } else if (typeof copy.x === 'number' && typeof copy.y === 'number' && typeof copy.elementId === 'string') {
      copy.op = 'move_element';
      copy.moves = { [copy.elementId]: { x: copy.x, y: copy.y } };
      delete copy.elementId;
      delete copy.x;
      delete copy.y;
    }
  } else if (ELEMENT_SHORTHAND_KINDS[normalizedName]) {
    copy.op = 'add_element';
    if (copy.kind === undefined) {
      copy.kind = ELEMENT_SHORTHAND_KINDS[normalizedName];
    }
  } else if (THEME_AMBIGUOUS_ALIASES.has(normalizedName)) {
    if (isPlainObject(copy.theme)) {
      copy.op = 'update_theme';
    } else {
      copy.op = 'apply_theme';
      if (copy.theme === undefined && typeof copy.themeName === 'string') {
        copy.theme = copy.themeName;
        delete copy.themeName;
      }
    }
  } else if (UPDATE_THEME_ALIAS_OPS.has(normalizedName)) {
    copy.op = 'update_theme';
    if (copy.theme === undefined) {
      const lifted: Record<string, unknown> = {};
      for (const tk of ['name', 'variant', 'tokens', 'fontPair'] as const) {
        if (copy[tk] !== undefined) {
          lifted[tk] = copy[tk];
          delete copy[tk];
        }
      }
      if (Object.keys(lifted).length > 0) copy.theme = lifted;
    }
  } else if (OP_NAME_ALIASES[normalizedName]) {
    copy.op = OP_NAME_ALIASES[normalizedName];
  } else if ((CANONICAL_OP_NAMES as readonly string[]).includes(normalizedName)) {
    copy.op = normalizedName;
  }

  // Lift flat properties on coerced ops
  if (copy.op === 'update_text' && typeof copy.text === 'string') {
    copy.text = { paragraphs: [{ runs: [{ text: copy.text }] }] };
  }
  if (copy.op === 'update_appearance' && copy.elementIds === undefined && typeof copy.elementId === 'string') {
    copy.elementIds = [copy.elementId];
    delete copy.elementId;
  }
  if (copy.op === 'duplicate_element' && copy.elementIds === undefined && typeof copy.elementId === 'string') {
    copy.elementIds = [copy.elementId];
    delete copy.elementId;
  }
  if (copy.op === 'set_lock' && copy.elementIds === undefined && typeof copy.elementId === 'string') {
    copy.elementIds = [copy.elementId];
    delete copy.elementId;
  }
  if (copy.op === 'set_hidden' && copy.elementIds === undefined && typeof copy.elementId === 'string') {
    copy.elementIds = [copy.elementId];
    delete copy.elementId;
  }

  if (copy.op === 'remove_element' && copy.elementIds === undefined && typeof copy.elementId === 'string') {
    copy.elementIds = [copy.elementId];
    delete copy.elementId;
  }

  if (copy.op === 'set_deck_story') {
    if (copy.story === undefined) {
      const lifted: Record<string, unknown> = {};
      for (const key of FLAT_STORY_KEYS) {
        if (copy[key] !== undefined) {
          lifted[key] = copy[key];
          delete copy[key];
        }
      }
      if (Object.keys(lifted).length > 0) copy.story = lifted;
    }
    if (isPlainObject(copy.story)) {
      copy.story = normalizeStoryObject(copy.story);
    }
  } else if (copy.op === 'set_slide_source') {
    if (copy.source === undefined && (typeof copy.html === 'string' || typeof copy.css === 'string' || typeof copy.js === 'string')) {
      copy.source = {
        html: typeof copy.html === 'string' ? copy.html : '',
        css: typeof copy.css === 'string' ? copy.css : '',
        js: typeof copy.js === 'string' ? copy.js : '',
      };
      delete copy.html;
      delete copy.css;
      delete copy.js;
    }
    if (isPlainObject(copy.source)) {
      copy.source = normalizeNullableCode(copy.source);
    }
    if (isPlainObject(copy.narrative)) {
      const n: Record<string, unknown> = { ...copy.narrative };
      for (const nk of Object.keys(n)) {
        if (n[nk] === null) delete n[nk];
      }
      for (const [nk, max] of [['role', 120], ['purpose', 500], ['keyMessage', 500], ['visualFocus', 300], ['transitionIntent', 300]] as const) {
        const v = n[nk];
        if (typeof v === 'string' && v.length > max) n[nk] = trimWordBounded(v, max);
      }
      copy.narrative = n;
    }
  } else if (copy.op === 'set_custom_code') {
    if (isPlainObject(copy.code)) {
      copy.code = normalizeNullableCode(copy.code);
    }
  } else if (copy.op === 'add_element') {
    const nextProps: Record<string, unknown> = isPlainObject(copy.props) ? { ...copy.props } : {};
    let propsTouched = false;
    if (typeof copy.assetId === 'string' && nextProps.assetId === undefined) {
      nextProps.assetId = copy.assetId;
      delete copy.assetId;
      propsTouched = true;
    }
    if (typeof copy.text === 'string' && nextProps.text === undefined) {
      nextProps.text = { paragraphs: [{ runs: [{ text: copy.text }] }] };
      delete copy.text;
      propsTouched = true;
    } else if (isPlainObject(copy.text) && nextProps.text === undefined) {
      nextProps.text = copy.text;
      delete copy.text;
      propsTouched = true;
    }
    for (const pk of ['code', 'chartData', 'tableData', 'timelineData', 'diagramData', 'appearance', 'imageSlot'] as const) {
      if (isPlainObject(copy[pk]) && nextProps[pk] === undefined) {
        nextProps[pk] = copy[pk];
        delete copy[pk];
        propsTouched = true;
      }
    }
    if (isPlainObject(nextProps.code)) {
      nextProps.code = normalizeNullableCode(nextProps.code);
      propsTouched = true;
    }
    if (propsTouched || isPlainObject(copy.props)) {
      copy.props = nextProps;
    }
  } else if (copy.op === 'update_theme') {
    if (isPlainObject(copy.theme)) {
      copy.theme = normalizeUpdateThemeObject(copy.theme);
    }
  } else if (copy.op === 'set_slide_background') {
    if (copy.fill === undefined && typeof copy.background === 'string') {
      copy.fill = copy.background;
      delete copy.background;
    }
    if (typeof copy.fill === 'string' && (copy.fill.length > 40 || /\([^)]*\)/.test(copy.fill))) {
      const hexMatch = /#(?:[0-9a-f]{3,8})\b/i.exec(copy.fill);
      if (hexMatch) copy.fill = hexMatch[0];
    }
  }

  return copy;
}

function formatIssueSummary(first: z.ZodIssue | undefined, receivedOp?: unknown): string {
  if (!first) return 'invalid op';
  const base = first.message;
  if (first.code === 'invalid_union_discriminator' && typeof receivedOp === 'string') {
    return `Unsupported op "${receivedOp}" — ${base}`;
  }
  return base;
}

/** Validate and normalize a single operation through the canonical schema. */
export function parseAgentOp(raw: unknown): AgentOp {
  const normalized = normalizeAgentOp(raw);
  const parsed = AgentOpSchema.safeParse(normalized);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const pathStr = first ? first.path.join('.') : '';
    const opName = isPlainObject(normalized) ? normalized.op : undefined;
    throw new Error(
      `Invalid operation${pathStr ? `: ${pathStr} — ` : ': '}${formatIssueSummary(first, opName)}`,
    );
  }
  return parsed.data;
}

/** Model envelope: plan + operations + self-declared summary. */
export const AgentResponseSchema = z.object({
  plan: z.array(z.string().trim().max(300)).max(20).default([]),
  operations: z.array(AgentOpSchema).min(1).max(120),
  summary: z.array(z.string().trim().max(200)).max(20).default([]),
  destructive: z.boolean().default(false),
}).strict();

export type AgentResponse = z.infer<typeof AgentResponseSchema>;

const MAX_OPS = 120;

function normalizeAgentEnvelope(raw: unknown): unknown {
  if (!isPlainObject(raw)) return raw;
  const copy: Record<string, unknown> = { ...raw };
  if (copy.operations === undefined) {
    for (const key of ['ops', 'actions', 'commands'] as const) {
      if (Array.isArray(copy[key])) {
        copy.operations = copy[key];
        delete copy[key];
        break;
      }
    }
  }
  if (Array.isArray(copy.operations)) {
    const normalizedOps = copy.operations.map(normalizeAgentOp);
    const filtered = normalizedOps.filter((item) => {
      if (!isPlainObject(item) || typeof item.op !== 'string') return true;
      return !DROPPABLE_NOOP_OPS.has(toSnakeCaseOp(item.op));
    });
    // Preserve non-empty array when filtering removes harmless metadata ops (e.g. noop / add_fragment)
    copy.operations = filtered.length > 0 ? filtered : normalizedOps;
  }
  if (typeof copy.plan === 'string') {
    const p = copy.plan.trim();
    copy.plan = p ? [p.slice(0, 300)] : [];
  }
  if (typeof copy.summary === 'string') {
    const s = copy.summary.trim();
    copy.summary = s ? [s.slice(0, 200)] : [];
  }
  return copy;
}

/** Parse + bound a raw model response. Throws with a clear message. */
export function parseAgentResponse(raw: unknown): AgentResponse {
  const normalized = normalizeAgentEnvelope(raw);
  const parsed = AgentResponseSchema.safeParse(normalized);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    let badOpName: unknown;
    if (
      first?.code === 'invalid_union_discriminator' &&
      isPlainObject(normalized) &&
      Array.isArray(normalized.operations) &&
      typeof first.path[1] === 'number'
    ) {
      const badOp = normalized.operations[first.path[1]];
      if (isPlainObject(badOp)) badOpName = badOp.op;
    }
    throw new Error(
      `Invalid agent response${first ? `: ${first.path.join('.')} — ${formatIssueSummary(first, badOpName)}` : ''}`,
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
  const scanHtmlForAssets = (html: unknown) => {
    if (typeof html !== 'string' || !html) return;
    for (const m of html.matchAll(/\br1-asset:\/\/([A-Za-z0-9_-]{1,80})\b/g)) {
      out.add(m[1]);
    }
    for (const m of html.matchAll(/\bdata-r1-asset=["']([A-Za-z0-9_-]{1,80})["']/gi)) {
      out.add(m[1]);
    }
    for (const m of html.matchAll(/\/api\/files\/([A-Za-z0-9_-]{1,80})\/raw\b/g)) {
      out.add(decodeURIComponent(m[1]));
    }
  };

  for (const op of ops) {
    if (op.op === 'add_element' && op.props) {
      if (typeof op.props.assetId === 'string' && op.props.assetId.trim()) {
        out.add(op.props.assetId.trim());
      }
      if (typeof op.props.imageSlot?.assetId === 'string' && op.props.imageSlot.assetId.trim()) {
        out.add(op.props.imageSlot.assetId.trim());
      }
      if (op.props.code?.html) scanHtmlForAssets(op.props.code.html);
    } else if (op.op === 'set_slide_source') {
      scanHtmlForAssets(op.source?.html);
    } else if (op.op === 'set_custom_code') {
      scanHtmlForAssets(op.code?.html);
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
