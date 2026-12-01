// ─── R1 Presentation Studio: canonical document schema (Milestone 1) ────────
// Presentation State is the authoritative editable representation.
// HTML is a deterministic derived representation (see html-mapping.ts).
// AI operates on this state via validated operations only — never raw HTML.
//
// Versioning: PRESENTATION_SCHEMA_VERSION bumps on breaking changes;
// migratePresentation() upgrades older documents forward one step at a time and
// refuses documents newer than this build (fail closed — a future document must
// never be silently reinterpreted with today's schema). Unknown component kinds
// are rejected by validation; unknown *style keys* are tolerated
// (forward-compatible).

import { z } from 'zod';
import { CUSTOM_CODE_LIMITS, SLIDE_SOURCE_LIMITS } from './custom-code';

export const PRESENTATION_SCHEMA_VERSION = 3;

export const SLIDE_WIDTH = 1280;
export const SLIDE_HEIGHT = 720;

// ─── Identity ────────────────────────────────────────────────────────────────

export const stableId = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[A-Za-z0-9_-]+$/, 'id must be alphanumeric with -/_');

export function newId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

// ─── Geometry ────────────────────────────────────────────────────────────────

export const GeometrySchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().finite().positive('width must be positive'),
  h: z.number().finite().positive('height must be positive'),
  rotation: z.number().finite().min(-180).max(180).default(0),
});
export type Geometry = z.infer<typeof GeometrySchema>;

// ─── Constraints / anchors (Amendment 6: primitives only) ────────────────────

export const ANCHORS = [
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'center',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
] as const;
export type Anchor = (typeof ANCHORS)[number];

export const ConstraintsSchema = z
  .object({
    anchor: z.enum(ANCHORS).optional(),
    minWidth: z.number().finite().positive().optional(),
    maxWidth: z.number().finite().positive().optional(),
    minHeight: z.number().finite().positive().optional(),
    maxHeight: z.number().finite().positive().optional(),
    aspectRatio: z.number().finite().positive().optional(),
  })
  .optional()
  .default({});
export type ElementConstraints = z.infer<typeof ConstraintsSchema>;

// ─── Rich text model (Amendment 3: runs now, full rich-text later) ───────────

export const TextRunSchema = z.object({
  text: z.string().max(5000),
  fontFamily: z.string().trim().max(120).optional(),
  fontSize: z.number().finite().min(1).max(800).optional(),
  weight: z.enum(['normal', 'bold']).optional().default('normal'),
  italic: z.boolean().optional().default(false),
  underline: z.boolean().optional().default(false),
  color: z.string().trim().max(40).optional(),
});
export type TextRun = z.infer<typeof TextRunSchema>;

export const TextParagraphSchema = z.object({
  id: z.string().trim().max(80).optional().default(''),
  runs: z.array(TextRunSchema).min(1).max(200),
  /** Space after this paragraph in px (additive M2 field, optional). */
  spaceAfter: z.number().finite().min(0).max(200).optional(),
});
export type TextParagraph = z.infer<typeof TextParagraphSchema>;

export const TextContentSchema = z.object({
  paragraphs: z.array(TextParagraphSchema).min(1).max(100),
  alignment: z.enum(['start', 'center', 'end', 'justify']).optional().default('start'),
  lineHeight: z.number().finite().min(0.5).max(2.5).optional().default(1.2),
  letterSpacing: z.number().finite().min(-5).max(20).optional().default(0),
  overflow: z.enum(['visible', 'hidden', 'auto-fit']).optional().default('visible'),
  autoFit: z.boolean().optional().default(false),
});
export type TextContent = z.infer<typeof TextContentSchema>;

/** Migrate a legacy plain string into the rich-text model (lossless). */
export function textFromString(s: string): TextContent {
  return {
    paragraphs: [{ id: '', runs: [{ text: s, weight: 'normal', italic: false, underline: false }] }],
    alignment: 'start',
    lineHeight: 1.2,
    letterSpacing: 0,
    overflow: 'visible',
    autoFit: false,
  };
}

/** Plain-text extraction for HTML export, AI digests, thumbnails. */
export function textToPlain(content: TextContent): string {
  return content.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n');
}

// ─── Appearance ──────────────────────────────────────────────────────────────

export const ShadowSchema = z
  .object({
    enabled: z.boolean().optional(),
    blur: z.number().finite().min(0).max(100).optional(),
    offsetX: z.number().finite().min(-100).max(100).optional(),
    offsetY: z.number().finite().min(-100).max(100).optional(),
    color: z.string().trim().max(40).optional(),
  })
  .optional();

export const AppearanceSchema = z
  .object({
    fill: z.string().trim().max(40).optional(),
    stroke: z.string().trim().max(40).optional(),
    strokeWidth: z.number().finite().min(0).max(40).optional(),
    radius: z.number().finite().min(0).max(400).optional(),
    opacity: z.number().finite().min(0).max(1).optional(),
    /** Regular-polygon side count (the `polygon` kind only; ignored elsewhere). */
    sides: z.number().int().min(3).max(12).optional(),
    shadow: ShadowSchema,
  })
  .catchall(z.unknown())
  .optional()
  .default({});
export type Appearance = z.infer<typeof AppearanceSchema>;

// ─── Component kinds (closed enum — AI cannot invent kinds) ──────────────────

export const COMPONENT_KINDS = [
  // text
  'heading',
  'subheading',
  'paragraph',
  'caption',
  'quote',
  'label',
  'list',
  'numbered-list',
  // shapes
  'rect',
  'rounded-rect',
  'circle',
  'ellipse',
  'line',
  'arrow',
  'polygon',
  'divider',
  // media
  'image',
  'image-slot',
  'media-frame',
  // data (structured payloads; full engines in M2)
  'table',
  'bar-chart',
  'line-chart',
  'pie-chart',
  'donut-chart',
  'area-chart',
  'stat-card',
  'metric',
  'timeline',
  // presentation chrome
  'slide-title',
  'header',
  'footer',
  'page-number',
  'citation',
  'callout',
  'diagram-node',
  'diagram-connector',
  'flowchart',
  // extension: authored HTML/CSS/JS for anything the registry does not cover
  'html',
] as const;
export type ComponentKind = (typeof COMPONENT_KINDS)[number];

// ─── Structured data payloads (M1: schema + validation; engines in M2) ───────

export const ImageSlotSchema = z.object({
  subject: z.string().trim().min(1).max(300),
  aspect: z.string().trim().max(20).optional().default('16:9'),
  status: z.enum(['missing', 'filled']).optional().default('missing'),
  assetId: z.string().trim().max(200).optional(),
  imageUrl: z.string().trim().max(2000).optional(),
  fit: z.enum(['fit', 'fill']).optional().default('fill'),
  focalX: z.number().finite().min(0).max(1).optional().default(0.5),
  focalY: z.number().finite().min(0).max(1).optional().default(0.5),
  crop: z
    .object({
      x: z.number().finite().min(0).max(1),
      y: z.number().finite().min(0).max(1),
      w: z.number().finite().positive().max(1),
      h: z.number().finite().positive().max(1),
    })
    .optional(),
});
export type ImageSlot = z.infer<typeof ImageSlotSchema>;

export const TableCellStyleSchema = z.object({
  background: z.string().trim().max(40).optional(),
  color: z.string().trim().max(40).optional(),
});
export type TableCellStyle = z.infer<typeof TableCellStyleSchema>;

export const TableStyleSchema = z.object({
  /** Body-cell background. Falls back to transparent (slide shows through). */
  background: z.string().trim().max(40).optional(),
  /** Body-cell text colour. Falls back to the slide ink. */
  color: z.string().trim().max(40).optional(),
  headerBackground: z.string().trim().max(40).optional(),
  headerColor: z.string().trim().max(40).optional(),
  borderColor: z.string().trim().max(40).optional(),
  borderWidth: z.number().finite().min(0).max(8).optional(),
  fontSize: z.number().finite().min(6).max(120).optional(),
});
export type TableStyle = z.infer<typeof TableStyleSchema>;

export const TableDataSchema = z.object({
  headers: z.array(z.string().trim().max(200)).max(12).default([]),
  rows: z.array(z.array(z.string().max(500))).max(30).default([]),
  style: TableStyleSchema.optional().default({}),
  /** Per-cell overrides, keyed `tableCellKey(row, col)` (`row 0` = header). */
  cells: z.record(z.string().trim().max(16), TableCellStyleSchema).optional().default({}),
});
export type TableData = z.infer<typeof TableDataSchema>;

/** Stable key for a cell override: row 0 addresses the header row. */
export function tableCellKey(row: number, col: number): string {
  return `${Math.max(0, Math.floor(row))}:${Math.max(0, Math.floor(col))}`;
}

/** Parse a cell key back to [row, col]; garbage maps to the first header cell. */
export function parseTableCellKey(key: string): [number, number] {
  const m = /^(\d+):(\d+)$/.exec(key.trim());
  if (!m) return [0, 0];
  return [Number(m[1]), Number(m[2])];
}

/**
 * Invert a cell key into { header, index }: row 0 is the header row, row r
 * (≥ 1) is body row r − 1. Col is the 0-based column in both cases.
 */
export function tableKeyToCell(key: string): { header: boolean; index: number; col: number } {
  const [row, col] = parseTableCellKey(key);
  if (row === 0) return { header: true, index: -1, col };
  return { header: false, index: row - 1, col };
}

/** Resolved colours for one cell: cell override → row band → table default. */
export function tableCellStyle(
  table: Pick<TableData, 'style' | 'cells'>,
  header: boolean,
  row: number,
  col: number,
): { background?: string; color?: string } {
  const style = table.style ?? {};
  const override = (table.cells ?? {})[tableCellKey(header ? 0 : row + 1, col)];
  if (header) {
    return {
      background: override?.background ?? style.headerBackground ?? '#f9fafb',
      color: override?.color ?? style.headerColor,
    };
  }
  return {
    background: override?.background ?? style.background,
    color: override?.color ?? style.color,
  };
}

export const ChartDataSchema = z.object({
  labels: z.array(z.string().trim().max(120)).max(24).default([]),
  series: z
    .array(
      z.object({
        name: z.string().trim().max(120),
        values: z.array(z.number().finite()).max(24),
        color: z.string().trim().max(40).optional(),
      }),
    )
    .max(8)
    .default([]),
});
export type ChartData = z.infer<typeof ChartDataSchema>;

export const TimelineDataSchema = z.object({
  title: z.string().trim().max(200).default(''),
  events: z
    .array(
      z.object({
        id: z.string().trim().max(80),
        label: z.string().trim().max(200),
        date: z.string().trim().max(80).default(''),
        description: z.string().trim().max(2000).default(''),
      }),
    )
    .max(40)
    .default([]),
});
export type TimelineData = z.infer<typeof TimelineDataSchema>;

export const DiagramDataSchema = z.object({
  title: z.string().trim().max(200).default(''),
  nodes: z
    .array(
      z.object({
        id: z.string().trim().max(80),
        label: z.string().trim().max(200),
      }),
    )
    .max(30)
    .default([]),
  edges: z
    .array(
      z.object({
        id: z.string().trim().max(80),
        from: z.string().trim().max(80),
        to: z.string().trim().max(80),
        label: z.string().trim().max(120).default(''),
      }),
    )
    .max(60)
    .default([]),
});
export type DiagramData = z.infer<typeof DiagramDataSchema>;

// ─── Slide transitions (M11: DeckCraft-compatible gallery added) ─────
// Legacy values keep their meaning; new values map to CSS in lib/presentations/motion.ts.
export const TRANSITION_KINDS = [
  // R1 legacy ids
  'none', 'fade', 'slide', 'push', 'zoom', 'wipe',
  // DeckCraft Subtle (verified)
  'morph', 'split', 'reveal', 'cut', 'randomBar', 'shape', 'uncover', 'cover', 'flash',
  // DeckCraft Exciting (verified)
  'fallOver', 'drape', 'curtains', 'wind', 'prestige', 'fracture', 'crush',
  'peelOff', 'pageCurlDouble', 'airplane', 'origami', 'dissolve', 'checker',
  'blinds', 'clock', 'ripple', 'honeycomb', 'glitter', 'vortex', 'shred',
  'switch', 'flip', 'gallery', 'cube', 'doors', 'box', 'comb', 'random',
  // DeckCraft Dynamic Content (verified)
  'pan', 'ferris', 'conveyor', 'rotate', 'window', 'orbit', 'flythrough',
] as const;

/** DeckCraft built-in transition sounds (synthesized by the browser, no shipped assets). */
export const TRANSITION_SOUNDS = ['none', 'chime', 'click', 'camera', 'whoosh', 'drumRoll', 'laser'] as const;

// ─── Motion foundation (M2: schema + validation only, no animation engine) ──
// Elements may declare entrance/emphasis/exit animations; slides declare
// transitions. Renderers (present mode, HTML export) may honor them later
// without requiring a document rewrite.

export const EASINGS = ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out'] as const;

/** DeckCraft-compatible start triggers (animation.timing). Default: onClick. */
export const ANIMATION_STARTS = ['onClick', 'withPrevious', 'afterPrevious'] as const;

export const MotionStepSchema = z.object({
  type: z.string().trim().max(40),
  duration: z.number().finite().min(0).max(10).optional(),
  delay: z.number().finite().min(0).max(30).optional(),
  easing: z.enum(EASINGS).optional(),
  /** M11 (DeckCraft parity): how this step is triggered. Absent = onClick. */
  start: z.enum(ANIMATION_STARTS).optional(),
  /** M11: play count. Absent = 1 (DeckCraft default). */
  repeat: z.number().int().min(1).max(20).optional(),
  /** M11: rewind (restart from beginning) — reserved, UI-exposed, honored as iteration direction. */
  rewind: z.boolean().optional(),
  /** M11: explicit build order. Absent = layerIndex order (legacy behaviour). */
  order: z.number().int().min(0).max(299).optional(),
  /** M11: text build granularity for text-bearing elements. */
  textBuild: z.enum(['asOne', 'byParagraph', 'byWord', 'byLetter']).optional(),
});
export type MotionStep = z.infer<typeof MotionStepSchema>;

export const MotionSchema = z
  .object({
    entrance: MotionStepSchema.optional(),
    emphasis: MotionStepSchema.optional(),
    exit: MotionStepSchema.optional(),
  })
  .optional();
export type ElementMotion = z.infer<typeof MotionSchema>;

// ─── Non-destructive image geometry (M2) ─────────────────────────────────────
// The source URL is never rewritten by crop/zoom/focal edits; renderers
// reproduce the visual result from these parameters.

export const ImageCropSchema = z
  .object({
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    w: z.number().finite().positive().max(1),
    h: z.number().finite().positive().max(1),
    zoom: z.number().finite().min(1).max(8).optional(),
  })
  .optional();
export type ImageCrop = z.infer<typeof ImageCropSchema>;

// ─── Element ─────────────────────────────────────────────────────────────────

export const CustomCodeSchema = z.object({
  html: z.string().max(CUSTOM_CODE_LIMITS.html).optional().default(''),
  css: z.string().max(CUSTOM_CODE_LIMITS.css).optional().default(''),
  js: z.string().max(CUSTOM_CODE_LIMITS.js).optional().default(''),
}).strict();
export type CustomCodePayload = z.infer<typeof CustomCodeSchema>;

export const ElementSchema = z.object({
  id: stableId,
  kind: z.enum(COMPONENT_KINDS),
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().finite().positive('width must be positive'),
  h: z.number().finite().positive('height must be positive'),
  rotation: z.number().finite().min(-180).max(180).optional().default(0),
  scale: z.number().finite().positive().optional(),
  layerIndex: z.number().int(),
  locked: z.boolean().optional().default(false),
  hidden: z.boolean().optional().default(false),
  groupId: z.string().trim().max(80).optional(),
  constraints: ConstraintsSchema,
  appearance: AppearanceSchema,
  text: TextContentSchema.optional(),
  imageSlot: ImageSlotSchema.optional(),
  imageUrl: z.string().trim().max(2000).optional(),
  fit: z.enum(['fit', 'fill']).optional(),
  focalX: z.number().finite().min(0).max(1).optional(),
  focalY: z.number().finite().min(0).max(1).optional(),
  crop: ImageCropSchema,
  animation: MotionSchema,
  tableData: TableDataSchema.optional(),
  chartData: ChartDataSchema.optional(),
  timelineData: TimelineDataSchema.optional(),
  diagramData: DiagramDataSchema.optional(),
  code: CustomCodeSchema.optional(),
  metadata: z.record(z.unknown()).optional().default({}),
});
export type PresentationElement = z.infer<typeof ElementSchema>;

// ─── Group (Amendment 4: real entity; nesting reserved, disabled in M1) ──────

export const GroupSchema = z.object({
  id: stableId,
  slideId: stableId,
  children: z.array(stableId).min(1).max(200),
  transform: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
    rotation: z.number().finite().min(-180).max(180).optional().default(0),
  }),
  bounds: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
    w: z.number().finite().positive(),
    h: z.number().finite().positive(),
  }),
  locked: z.boolean().optional().default(false),
  hidden: z.boolean().optional().default(false),
  /** Stack layout for predictable composition (M2). Children are still
   *  absolutely positioned; this records the arrangement intent so a
   *  re-flow can reproduce it. */
  layout: z
    .object({
      direction: z.enum(['row', 'column']).optional(),
      gap: z.number().finite().min(0).max(400).optional(),
      padding: z.number().finite().min(0).max(400).optional(),
      align: z.enum(['start', 'center', 'end']).optional(),
    })
    .optional(),
  metadata: z.record(z.unknown()).optional().default({}),
});
export type ElementGroup = z.infer<typeof GroupSchema>;

// ─── Slide ───────────────────────────────────────────────────────────────────

export const SlideBackgroundSchema = z
  .object({
    fill: z.string().trim().max(40).optional().default('#ffffff'),
    imageUrl: z.string().trim().max(2000).optional(),
  })
  .optional()
  .default({ fill: '#ffffff' });

// ─── Slide-level canonical source (Phase 2: the slide itself is HTML-first) ─
// A slide MAY carry its own HTML/CSS/JS scene. When present, the visual
// canvas, HTML Mode, present mode and export all consume this source; native
// structured elements keep rendering above it (compatibility layer). Absent
// source means a legacy native-only slide — old documents parse unchanged.
export const SlideSourceSchema = z
  .object({
    html: z.string().max(100_000).optional().default(''),
    css: z.string().max(60_000).optional().default(''),
    js: z.string().max(30_000).optional().default(''),
    /** Increments on every successful source commit; AI edits check it. */
    sourceVersion: z.number().int().min(1).optional().default(1),
  })
  .optional();

/** Agent-facing payload: same bounds as storage, strict, no version inside. */
export const SlideSourcePayloadSchema = z.object({
  html: z.string().max(SLIDE_SOURCE_LIMITS.html).optional().default(''),
  css: z.string().max(SLIDE_SOURCE_LIMITS.css).optional().default(''),
  js: z.string().max(SLIDE_SOURCE_LIMITS.js).optional().default(''),
}).strict();

export const SlideNarrativeSchema = z
  .object({
    purpose: z.string().trim().max(500).optional(),
    keyMessage: z.string().trim().max(500).optional(),
    role: z.string().trim().max(120).optional(),
    visualFocus: z.string().trim().max(300).optional(),
    transitionIntent: z.string().trim().max(300).optional(),
  })
  .optional();

export const SlideSchema = z.object({
  id: stableId,
  name: z.string().trim().max(200).optional().default(''),
  background: SlideBackgroundSchema,
  source: SlideSourceSchema,
  narrative: SlideNarrativeSchema,
  transition: z.enum(TRANSITION_KINDS).optional().default('fade'),
  transitionDuration: z.number().finite().min(0).max(10).optional(),
  transitionEasing: z.enum(EASINGS).optional(),
  /** M11 (DeckCraft parity): effect option for the transition (gallery-specific, e.g. push "u|d|l|r", fade "throughBlack"). */
  transitionOption: z.string().trim().max(40).optional(),
  /** M11: transition sound, plays as the slide comes in (synthesized in-browser). */
  transitionSound: z.enum(TRANSITION_SOUNDS).optional(),
  /** M11: loop the transition sound until the next sound (DeckCraft "Loop Until Next Sound"). */
  transitionSoundLoop: z.boolean().optional(),
  /** M8: 'auto' plays entrances on slide entry (M4 behaviour); 'manual' reveals them step by step. */
  buildMode: z.enum(['auto', 'manual']).optional().default('auto'),
  notes: z.string().max(5000).optional().default(''),
  hidden: z.boolean().optional().default(false),
  elements: z.array(ElementSchema).max(300),
  groups: z.array(GroupSchema).max(100).optional().default([]),
});
export type Slide = z.infer<typeof SlideSchema>;

// ─── Theme ───────────────────────────────────────────────────────────────────

export const ThemeSchema = z
  .object({
    name: z.string().trim().max(120).optional(),
    variant: z
      .enum(['hero', 'editorial', 'minimal', 'two-column', 'data', 'quote', 'divider'])
      .optional(),
    tokens: z.record(z.string().trim().max(160)).optional(),
    fontPair: z
      .object({
        display: z.string().trim().max(120).optional(),
        body: z.string().trim().max(120).optional(),
        mono: z.string().trim().max(120).optional(),
      })
      .optional(),
  })
  .optional()
  .default({});
export type PresentationTheme = z.infer<typeof ThemeSchema>;

// ─── Sharing (Canva-style link permissions, document-embedded) ───────────────
// Visibility and the link secret live inside the document JSON so sharing
// needs no extra tables or migrations: the existing owner-only row access
// stays untouched, and link holders are served exclusively through the
// token-validated `/api/shared/*` endpoints (service role, secret checked
// server-side, owner columns never selected). The token itself is only ever
// returned to the owner.

export const ShareVisibilitySchema = z.enum(['private', 'link']);
export type ShareVisibility = z.infer<typeof ShareVisibilitySchema>;

export const ShareRoleSchema = z.enum(['view', 'comment', 'edit']);
export type ShareRole = z.infer<typeof ShareRoleSchema>;

export const SharingSchema = z.object({
  visibility: ShareVisibilitySchema.optional().default('private'),
  linkRole: ShareRoleSchema.optional().default('view'),
  /**
   * Unguessable link secret. Absent until the owner enables link sharing.
   *
   * LEGACY: decks shared before the hashed-token migration keep their
   * plaintext secret here. New shares NEVER store the plaintext: they store
   * `tokenHash` (the lookup key) plus the id of the `presentation_shares`
   * row that owns the encrypted secret.
   */
  token: z.string().trim().min(16).max(128).optional(),
  /** HMAC-SHA256 of the live public secret - the lookup key, never a secret. */
  tokenHash: z.string().trim().min(16).max(128).optional(),
  /** Id of the `presentation_shares` row that owns the live link. */
  shareId: z.string().trim().max(80).optional(),
  /** ISO timestamp of the last revocation (empty while the link is live). */
  revokedAt: z.string().max(40).optional(),
  updatedAt: z.string().optional().default(''),
});
export type Sharing = z.infer<typeof SharingSchema>;

export const DeckCommentSchema = z.object({
  id: z.string().trim().min(1).max(80),
  slideId: z.string().trim().max(80).optional(),
  author: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(2000),
  createdAt: z.string().optional().default(''),
});
export type DeckComment = z.infer<typeof DeckCommentSchema>;

/** Hard cap: comments stay a discussion margin, never document bloat. */
export const MAX_DECK_COMMENTS = 200;

// ─── Presentation ────────────────────────────────────────────────────────────

export const DeckStorySchema = z
  .object({
    topic: z.string().trim().max(300).optional(),
    audience: z.string().trim().max(300).optional(),
    goal: z.string().trim().max(500).optional(),
    tone: z.string().trim().max(120).optional(),
    narrativeArc: z.string().trim().max(500).optional(),
    visualLanguage: z.string().trim().max(500).optional(),
  })
  .optional();

export const PresentationSchema = z.object({
  schemaVersion: z.number().int().min(1).optional().default(PRESENTATION_SCHEMA_VERSION),
  id: stableId,
  title: z.string().trim().min(1).max(300),
  ownerId: z.string().trim().max(120).optional().default(''),
  metadata: z
    .object({
      createdAt: z.string().optional().default(''),
      updatedAt: z.string().optional().default(''),
      version: z.number().int().min(1).optional().default(1),
    })
    .optional()
    .default({}),
  theme: ThemeSchema,
  story: DeckStorySchema,
  settings: z
    .object({
      size: z
        .object({ w: z.number().default(SLIDE_WIDTH), h: z.number().default(SLIDE_HEIGHT) })
        .optional()
        .default({ w: SLIDE_WIDTH, h: SLIDE_HEIGHT }),
      snap: z
        .object({ grid: z.boolean().optional().default(true), guides: z.boolean().optional().default(true) })
        .optional()
        .default({}),
    })
    .optional()
    .default({}),
  slides: z.array(SlideSchema).max(200),
  sharing: SharingSchema.optional().default({ visibility: 'private', linkRole: 'view', updatedAt: '' }),
  comments: z.array(DeckCommentSchema).max(MAX_DECK_COMMENTS).optional().default([]),
});
export type Presentation = z.infer<typeof PresentationSchema>;

// ─── Forbidden-markup guard (AI must emit ops/data, never markup) ────────────
// Mirrors the lessons visual-objects boundary: any payload carrying raw
// markup / coordinates keys is rejected before schema validation.

// Note: `transform` is intentionally allowed — ElementGroup.transform is part
// of the schema (group origin + rotation). Raw CSS/DOM transforms from AI are
// still blocked because AI payloads never contain group objects directly;
// they go through validated operation schemas.
const FORBIDDEN_KEY_RE =
  /^(svg|html|css|dom|canvas|markup|code|script|styleAttr|pixels?|coordinates?|absolutePosition|cx|cy|top|left|right|bottom|viewBox|innerHTML|outerHTML|on\w+)$/i;

const MARKUP_SNIPPET_RE =
  /<\s*(svg|html|body|div|span|canvas|script|style|iframe|path|polygon|circle|rect|foreignObject)\b/i;

function containsForbiddenKeys(value: unknown, path = '$', inCustomCode = false): string | null {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const hit = containsForbiddenKeys(value[i], `${path}[${i}]`, inCustomCode);
      if (hit) return hit;
    }
    return null;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      // M10: the ONE sanctioned home for authored markup. A custom block is
      // allowlisted + block-scoped by custom-code.ts before it is stored, and
      // the element schema bounds its size — so the blanket markup ban does
      // not apply inside it, and only inside it.
      // Phase 2: `source` is the second sanctioned home — slide-level HTML is
      // allowlisted + slide-scoped by the same module before it is stored.
      if ((k === 'code' || k === 'source') && !inCustomCode) {
        const hit = containsForbiddenKeys(v, `${path}.${k}`, true);
        if (hit) return hit;
        continue;
      }
      if (inCustomCode) continue;
      if (FORBIDDEN_KEY_RE.test(k)) return `${path}.${k}`;
      if (MARKUP_SNIPPET_RE.test(k)) return `${path}.${k}`;
      const hit = containsForbiddenKeys(v, `${path}.${k}`);
      if (hit) return hit;
    }
  }
  return null;
}

function containsMarkupSnippet(value: unknown, inCustomCode = false): boolean {
  if (inCustomCode) return false;
  if (typeof value === 'string') return MARKUP_SNIPPET_RE.test(value);
  if (Array.isArray(value)) return value.some((v) => containsMarkupSnippet(v, inCustomCode));
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === 'code' || k === 'source') continue;
      if (containsMarkupSnippet(v, false)) return true;
    }
  }
  return false;
}

/** Rejects raw visual markup before schema validation. */
export function assertNoRawMarkup(payload: unknown): void {
  const badKey = containsForbiddenKeys(payload);
  if (badKey) {
    throw new Error(`Structured presentation data only — forbidden rendering key at ${badKey}`);
  }
  if (containsMarkupSnippet(payload)) {
    throw new Error('Structured presentation data only — markup snippets are not allowed');
  }
}

/**
 * Document format version as claimed by an untrusted payload.
 * Legacy documents written before the field existed are format v1.
 * Anything that is not a positive integer is rejected outright.
 */
export function readSchemaVersion(raw: unknown): number {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid presentation: not a document');
  }
  const claimed = (raw as Record<string, unknown>).schemaVersion;
  if (claimed === undefined || claimed === null) return 1;
  if (typeof claimed !== 'number' || !Number.isInteger(claimed) || claimed < 1) {
    throw new Error('Invalid presentation: schemaVersion must be a positive integer');
  }
  return claimed;
}

function assertSupportedVersion(version: number): void {
  if (version > PRESENTATION_SCHEMA_VERSION) {
    throw new Error(
      `This presentation uses format v${version}, which is newer than this R1 build supports (v${PRESENTATION_SCHEMA_VERSION}). Update R1 to open it.`,
    );
  }
}

function parseWithSchema(raw: unknown, schemaVersion: number): Presentation {
  const schema = VERSION_SCHEMAS[schemaVersion];
  if (!schema) throw new Error(`No parser registered for presentation format v${schemaVersion}.`);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(
      `Invalid presentation${first ? `: ${first.path.join('.')} — ${first.message}` : ''}`,
    );
  }
  return parsed.data;
}

/** Walk an untrusted document up to the current format. */
function migrateToCurrent(raw: unknown, version: number): Presentation {
  let doc = parseWithSchema(raw, version);
  let v = version;
  while (v < PRESENTATION_SCHEMA_VERSION) {
    const step = SCHEMA_MIGRATIONS[v];
    if (!step) {
      throw new Error(`No migration registered for presentation format v${v}.`);
    }
    doc = step(doc as unknown as PresentationV1);
    v += 1;
  }
  // Final parse through the current schema materialises defaults introduced by
  // newer formats (e.g. v2 `buildMode`) without inventing content.
  const current = parseWithSchema({ ...doc, schemaVersion: PRESENTATION_SCHEMA_VERSION }, PRESENTATION_SCHEMA_VERSION);
  return { ...current, schemaVersion: PRESENTATION_SCHEMA_VERSION };
}

/**
 * Strict document parse: throws on any violation. Always returns the CURRENT
 * format — older documents are migrated forward, newer ones are refused — so
 * exactly one document shape exists in memory.
 */
export function parsePresentation(raw: unknown): Presentation {
  assertNoRawMarkup(raw);
  const version = readSchemaVersion(raw);
  assertSupportedVersion(version);
  if (version < OLDEST_SUPPORTED_SCHEMA_VERSION) {
    throw new Error(
      `This presentation uses format v${version}, which is older than this R1 build supports (v${OLDEST_SUPPORTED_SCHEMA_VERSION}).`,
    );
  }
  return migrateToCurrent(raw, version);
}

/** Create a new empty presentation document. */
export function createPresentation(title: string, ownerId = ''): Presentation {
  const now = new Date().toISOString();
  return {
    schemaVersion: PRESENTATION_SCHEMA_VERSION,
    id: newId('pres'),
    title: title.trim().slice(0, 300) || 'Untitled presentation',
    ownerId,
    metadata: { createdAt: now, updatedAt: now, version: 1 },
    theme: { name: 'R1 Editorial', variant: 'editorial', tokens: {}, fontPair: {} },
    settings: {
      size: { w: SLIDE_WIDTH, h: SLIDE_HEIGHT },
      snap: { grid: true, guides: true },
    },
    slides: [],
    sharing: { visibility: 'private', linkRole: 'view', updatedAt: '' },
    comments: [],
  };
}

/** Create a new empty slide. */
export function createSlide(name = ''): Slide {
  return {
    id: newId('slide'),
    name,
    background: { fill: '#ffffff' },
    transition: 'fade',
    buildMode: 'auto',
    notes: '',
    hidden: false,
    elements: [],
    groups: [],
  };
}

/**
 * Format v2 document shape — frozen before the v3 bump (v3 adds optional
 * slide `source`/`narrative` and deck `story`; all defaulted/absent, so the
 * migration only carries the document across and the final parse materialises
 * defaults).
 */
export const SlideSchemaV2 = SlideSchema.omit({ source: true, narrative: true });
export const PresentationSchemaV2 = PresentationSchema.extend({
  slides: z.array(SlideSchemaV2).max(200),
}).omit({ story: true });
export type PresentationV2 = z.infer<typeof PresentationSchemaV2>;

/**
 * Format v1 document shape — kept so v1 documents keep parsing exactly as they
 * did before the v2 bump (v2 only added `buildMode`, which defaults to 'auto').
 */
export const SlideSchemaV1 = SlideSchemaV2.omit({ buildMode: true });
export const PresentationSchemaV1 = PresentationSchema.extend({
  slides: z.array(SlideSchemaV1).max(200),
});
export type PresentationV1 = z.infer<typeof PresentationSchemaV1>;

/** Parser for each format version this build understands. */
const VERSION_SCHEMAS: Record<number, typeof PresentationSchema> = {
  1: PresentationSchemaV1 as unknown as typeof PresentationSchema,
  2: PresentationSchemaV2 as unknown as typeof PresentationSchema,
  3: PresentationSchema,
};

/**
 * One entry per format version bump: upgrades a document FROM that version to
 * the next. Migrations are pure structural transforms — no ids are regenerated,
 * no content is dropped, no rendering happens here. PresentationState stays the
 * only representation; this only moves a document between format revisions.
 */
export const SCHEMA_MIGRATIONS: Record<number, (doc: PresentationV1) => Presentation> = {
  // M8 (v1 → v2): build steps. The field itself is a defaulted schema addition,
  // so the migration only has to carry the document across; the final parse in
  // migratePresentation materialises `buildMode: 'auto'` on every slide.
  1: (doc) => doc as unknown as Presentation,
  // Phase 2 (v2 → v3): slide-level source/narrative + deck story are all
  // optional, so the migration carries the document across; the final parse
  // leaves legacy slides sourceless (native-only rendering, unchanged).
  2: (doc) => doc as unknown as Presentation,
};

/** Oldest document format this build can still open. */
export const OLDEST_SUPPORTED_SCHEMA_VERSION = 1;

/**
 * Migrate an untrusted document to the current format, then parse it.
 * Older documents walk the migration chain forward one version at a time;
 * newer documents are refused rather than reinterpreted.
 */
export function migratePresentation(raw: unknown): Presentation {
  assertNoRawMarkup(raw);
  const version = readSchemaVersion(raw);
  assertSupportedVersion(version);
  if (version < OLDEST_SUPPORTED_SCHEMA_VERSION) {
    throw new Error(
      `This presentation uses format v${version}, which is older than this R1 build supports (v${OLDEST_SUPPORTED_SCHEMA_VERSION}).`,
    );
  }
  return migrateToCurrent(raw, version);
}
