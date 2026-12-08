// ─── R1 Presentation Studio 4.0: Presentation IR v4 Schema & Validation ──────
// Canonical Intermediate Representation v4 for Studio 4.0 local editable
// projects and `.r1pt` packages. Preserves all v1-v3 component semantics while
// adding layers, HyperFrames scene definitions, WAAPI+CSS keyframe metadata,
// fragment cues, local asset manifests, ThemeSpec v4 bindings, and StageConfig.

import { z } from 'zod';
import {
  ANIMATION_STARTS,
  AppearanceSchema,
  COMPONENT_KINDS,
  ChartDataSchema,
  ConstraintsSchema,
  CustomCodeSchema,
  DeckCommentSchema,
  DeckStorySchema,
  DiagramDataSchema,
  EASINGS,
  GroupSchema,
  ImageCropSchema,
  ImageSlotSchema,
  MAX_DECK_COMMENTS,
  MotionSchema,
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  SharingSchema,
  SlideBackgroundSchema,
  SlideNarrativeSchema,
  SlideSourceSchema,
  TRANSITION_KINDS,
  TRANSITION_SOUNDS,
  TableDataSchema,
  TextContentSchema,
  ThemeSchema,
  TimelineDataSchema,
  assertNoRawMarkup,
  newId,
  readSchemaVersion,
  stableId,
} from '../schema';
import { getComponentDef } from '../registry';
import {
  checkCustomJs,
  customCodeScope,
  isCanonicalCustomCode,
  sanitizeCustomCode,
  sanitizeSlideSource,
  slideSourceScope,
  stripDocTypes,
} from '../custom-code';
import { AssetRefSchema, LocalAssetManifestSchema } from './asset-registry';
import { canonicalizeJson } from './canonical-json';
import {
  StageConfigV4Schema,
  THEME_SPEC_V4_VERSION,
  ThemeSpecV4Schema,
  createDefaultStageConfig,
  themeV3ToSpecV4,
  type StagePresetName,
} from './theme-stage';

// ─── IR Constants & Compatibility ──────────────────────────────────────────────

export const IR_V4_FORMAT_ID = 'r1-presentation-ir' as const;
export const IR_V4_SCHEMA_VERSION = 4 as const;
export const IR_V4_MIN_PLAYER_VERSION = '4.0.0' as const;
export const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

const KINDS_SET = new Set<string>(COMPONENT_KINDS as readonly string[]);

// ─── Layers, Scenes, Keyframe Tracks & Fragments ───────────────────────────────

export const SLIDE_LAYER_KINDS = ['background', 'scene', 'elements', 'overlay', 'audio'] as const;
export const SlideLayerKindSchema = z.enum(SLIDE_LAYER_KINDS);
export type SlideLayerKind = (typeof SlideLayerKindSchema)['_output'];

export const SlideLayerSchema = z
  .object({
    id: stableId,
    name: z.string().trim().max(120).optional().default(''),
    kind: SlideLayerKindSchema,
    zIndex: z.number().int().min(-1000).max(10_000),
    visible: z.boolean().optional().default(true),
    locked: z.boolean().optional().default(false),
    opacity: z.number().finite().min(0).max(1).optional().default(1),
    blendMode: z.enum(['normal', 'multiply', 'screen', 'overlay']).optional().default('normal'),
  })
  .strict();
export type SlideLayer = z.infer<typeof SlideLayerSchema>;

const FORBIDDEN_WAAPI_PROPS = new Set([
  'html',
  'innerhtml',
  'outerhtml',
  'src',
  'href',
  'behavior',
  'mozbinding',
]);

export const KeyframePropertySchema = z
  .object({
    prop: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .regex(/^[a-zA-Z][a-zA-Z0-9-]*$/, 'invalid CSS/WAAPI property name')
      .refine((p) => !FORBIDDEN_WAAPI_PROPS.has(p.toLowerCase()), 'forbidden animated property'),
    value: z.union([z.string().max(400), z.number().finite()]),
  })
  .strict();
export type KeyframeProperty = z.infer<typeof KeyframePropertySchema>;

export const KeyframeStopSchema = z
  .object({
    offset: z.number().finite().min(0).max(1),
    properties: z.array(KeyframePropertySchema).min(1).max(32),
    easing: z.string().trim().max(80).optional(),
  })
  .strict();
export type KeyframeStop = z.infer<typeof KeyframeStopSchema>;

export const KeyframeTrackSchema = z
  .object({
    id: stableId,
    targetId: stableId,
    runtime: z.enum(['waapi', 'css']).optional().default('waapi'),
    startMs: z.number().finite().min(0).max(3_600_000).optional().default(0),
    durationMs: z.number().finite().min(0).max(300_000),
    delayMs: z.number().finite().min(0).max(300_000).optional().default(0),
    iterations: z.number().finite().min(1).max(100).optional().default(1),
    fillMode: z.enum(['none', 'forwards', 'backwards', 'both']).optional().default('forwards'),
    easing: z.string().trim().max(80).optional().default('cubic-bezier(0.22, 1, 0.36, 1)'),
    stops: z.array(KeyframeStopSchema).min(1).max(32),
  })
  .strict();
export type KeyframeTrack = z.infer<typeof KeyframeTrackSchema>;

export const FragmentCueSchema = z
  .object({
    id: stableId,
    index: z.number().int().min(0).max(200),
    label: z.string().trim().max(160).optional(),
    timeMs: z.number().finite().min(0).max(3_600_000),
    trigger: z.enum([...ANIMATION_STARTS, 'auto']).optional().default('onClick'),
    targetElementIds: z.array(stableId).max(100).optional().default([]),
  })
  .strict();
export type FragmentCue = z.infer<typeof FragmentCueSchema>;

export const SceneDefinitionSchema = z
  .object({
    sceneId: stableId,
    engine: z.enum(['hyperframes', 'r1-html', 'native-only']).optional().default('native-only'),
    compositionId: stableId.optional(),
    stageWidth: z.number().int().min(320).max(7680).optional().default(SLIDE_WIDTH),
    stageHeight: z.number().int().min(180).max(4320).optional().default(SLIDE_HEIGHT),
    fps: z.number().int().min(1).max(120).optional().default(30),
    durationMs: z.number().finite().min(0).max(3_600_000).optional().default(5000),
    entrypointPath: z
      .string()
      .trim()
      .max(240)
      .regex(/^scenes\/[a-z0-9][a-z0-9._-]{0,160}\.html$/, 'invalid scene entrypoint path')
      .optional(),
    source: SlideSourceSchema,
    variables: z
      .record(
        z.string().trim().min(1).max(80),
        z.union([z.string().max(1000), z.number().finite(), z.boolean()]),
      )
      .optional(),
    requiredCapabilities: z.array(z.string().trim().min(1).max(80)).max(32).optional().default([]),
  })
  .strict();
export type SceneDefinition = z.infer<typeof SceneDefinitionSchema>;

export const TransitionSpecV4Schema = z
  .object({
    kind: z.enum(TRANSITION_KINDS).optional().default('fade'),
    runtime: z.enum(['css', 'waapi', 'shader']).optional().default('css'),
    durationMs: z.number().int().min(0).max(10_000).optional().default(450),
    easing: z.enum(EASINGS).optional().default('ease-out'),
    transitionOption: z.string().trim().max(40).optional(),
    sound: z.enum(TRANSITION_SOUNDS).optional(),
    soundLoop: z.boolean().optional(),
    fallbackTransitionKind: z.enum(TRANSITION_KINDS).optional().default('fade'),
  })
  .strict();
export type TransitionSpecV4 = z.infer<typeof TransitionSpecV4Schema>;

export const SlideAnimationMetadataSchema = z
  .object({
    runtime: z.enum(['waapi-css', 'css-only', 'hyperframes-seekable']).optional().default('waapi-css'),
    durationMs: z.number().finite().min(0).max(3_600_000).optional().default(0),
    reducedMotion: z.enum(['instant', 'fade-only', 'static']).optional().default('fade-only'),
    fragments: z.array(FragmentCueSchema).max(200).optional().default([]),
    tracks: z.array(KeyframeTrackSchema).max(300).optional().default([]),
  })
  .strict();
export type SlideAnimationMetadata = z.infer<typeof SlideAnimationMetadataSchema>;

// ─── Element & Slide v4 ────────────────────────────────────────────────────────

export const ElementV4Schema = z.object({
  id: stableId,
  kind: z.enum(COMPONENT_KINDS),
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().finite().positive('width must be positive'),
  h: z.number().finite().positive('height must be positive'),
  rotation: z.number().finite().min(-180).max(180).optional().default(0),
  scale: z.number().finite().positive().optional(),
  layerIndex: z.number().int(),
  layerId: stableId.optional(),
  locked: z.boolean().optional().default(false),
  hidden: z.boolean().optional().default(false),
  groupId: z.string().trim().max(80).optional(),
  constraints: ConstraintsSchema,
  appearance: AppearanceSchema,
  text: TextContentSchema.optional(),
  imageSlot: ImageSlotSchema.optional(),
  imageUrl: z.string().trim().max(2000).optional(),
  assetRef: AssetRefSchema.optional(),
  fit: z.enum(['fit', 'fill']).optional(),
  focalX: z.number().finite().min(0).max(1).optional(),
  focalY: z.number().finite().min(0).max(1).optional(),
  crop: ImageCropSchema,
  animation: MotionSchema,
  waapiTracks: z.array(KeyframeTrackSchema).max(12).optional(),
  tableData: TableDataSchema.optional(),
  chartData: ChartDataSchema.optional(),
  timelineData: TimelineDataSchema.optional(),
  diagramData: DiagramDataSchema.optional(),
  code: CustomCodeSchema.optional(),
  metadata: z.record(z.unknown()).optional().default({}),
});
export type ElementV4 = z.infer<typeof ElementV4Schema>;

export const SlideV4Schema = z.object({
  id: stableId,
  name: z.string().trim().max(200).optional().default(''),
  background: SlideBackgroundSchema,
  backgroundAssetRef: AssetRefSchema.optional(),
  layers: z.array(SlideLayerSchema).max(64).optional().default([]),
  scene: SceneDefinitionSchema.optional(),
  narrative: SlideNarrativeSchema,
  transition: z.enum(TRANSITION_KINDS).optional().default('fade'),
  transitionDuration: z.number().finite().min(0).max(10).optional(),
  transitionEasing: z.enum(EASINGS).optional(),
  transitionOption: z.string().trim().max(40).optional(),
  transitionSound: z.enum(TRANSITION_SOUNDS).optional(),
  transitionSoundLoop: z.boolean().optional(),
  transitionSpec: TransitionSpecV4Schema.optional(),
  buildMode: z.enum(['auto', 'manual']).optional().default('auto'),
  animation: SlideAnimationMetadataSchema.optional(),
  notes: z.string().max(5000).optional().default(''),
  hidden: z.boolean().optional().default(false),
  elements: z.array(ElementV4Schema).max(300),
  groups: z.array(GroupSchema).max(100).optional().default([]),
});
export type SlideV4 = z.infer<typeof SlideV4Schema>;

// ─── Theme Ref, Runtime Requirements & Presentation IR v4 Root ──────────────────

export const ThemeRefV4Schema = z
  .object({
    themeId: stableId,
    specVersion: z.literal(THEME_SPEC_V4_VERSION).default(THEME_SPEC_V4_VERSION),
    inlineSpec: ThemeSpecV4Schema.optional(),
    legacyTheme: ThemeSchema.optional(),
  })
  .strict();
export type ThemeRefV4 = z.infer<typeof ThemeRefV4Schema>;

export const RuntimeRequirementsV4Schema = z
  .object({
    primary: z.literal('waapi-css').optional().default('waapi-css'),
    orchestrator: z.enum(['hyperframes', 'none']).optional().default('hyperframes'),
    embeddedFallback: z.enum(['css-static', 'waapi-lite']).optional().default('css-static'),
    requiredCapabilities: z
      .array(z.string().trim().min(1).max(80))
      .max(32)
      .optional()
      .default(['r1-ir-v4', 'waapi-css']),
    optionalCapabilities: z
      .array(z.string().trim().min(1).max(80))
      .max(32)
      .optional()
      .default(['hyperframes-timing']),
  })
  .strict();
export type RuntimeRequirementsV4 = z.infer<typeof RuntimeRequirementsV4Schema>;

export const PresentationIRv4Schema = z.object({
  format: z.literal(IR_V4_FORMAT_ID).optional().default(IR_V4_FORMAT_ID),
  schemaVersion: z.literal(IR_V4_SCHEMA_VERSION),
  minCompatiblePlayerVersion: z
    .string()
    .regex(SEMVER_RE, 'minCompatiblePlayerVersion must be SemVer')
    .optional()
    .default(IR_V4_MIN_PLAYER_VERSION),
  id: stableId,
  title: z.string().trim().min(1).max(300),
  ownerId: z.string().trim().max(120).optional().default(''),
  metadata: z
    .object({
      createdAt: z.string().optional().default(''),
      updatedAt: z.string().optional().default(''),
      version: z.number().int().min(1).optional().default(1),
      migratedFromSchemaVersion: z.number().int().min(1).max(3).optional(),
    })
    .optional()
    .default({}),
  stage: StageConfigV4Schema.optional().default(() => createDefaultStageConfig('hd-720p')),
  theme: ThemeRefV4Schema,
  assets: LocalAssetManifestSchema.optional().default({ manifestVersion: '1.0.0', assets: {} }),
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
  runtime: RuntimeRequirementsV4Schema.optional().default({}),
  slides: z.array(SlideV4Schema).max(200),
  sharing: SharingSchema.optional().default({ visibility: 'private', linkRole: 'view', updatedAt: '' }),
  comments: z.array(DeckCommentSchema).max(MAX_DECK_COMMENTS).optional().default([]),
  extensions: z.record(z.string().trim().min(1).max(80), z.unknown()).optional().default({}),
});
export type PresentationIRv4 = z.infer<typeof PresentationIRv4Schema>;

// ─── Constructors ──────────────────────────────────────────────────────────────

export function defaultSlideLayers(slideId: string): SlideLayer[] {
  return [
    { id: `${slideId}-layer-bg`, name: 'Background', kind: 'background', zIndex: 0, visible: true, locked: false, opacity: 1, blendMode: 'normal' },
    { id: `${slideId}-layer-scene`, name: 'Scene', kind: 'scene', zIndex: 10, visible: true, locked: false, opacity: 1, blendMode: 'normal' },
    { id: `${slideId}-layer-elements`, name: 'Elements', kind: 'elements', zIndex: 20, visible: true, locked: false, opacity: 1, blendMode: 'normal' },
  ];
}

export function createSlideV4(name = '', options: { stageWidth?: number; stageHeight?: number } = {}): SlideV4 {
  const id = newId('slide');
  const stageWidth = options.stageWidth ?? SLIDE_WIDTH;
  const stageHeight = options.stageHeight ?? SLIDE_HEIGHT;
  return SlideV4Schema.parse({
    id,
    name,
    background: { fill: '#ffffff' },
    layers: defaultSlideLayers(id),
    transition: 'fade',
    transitionSpec: {
      kind: 'fade',
      runtime: 'css',
      durationMs: 450,
      easing: 'ease-out',
      fallbackTransitionKind: 'fade',
    },
    buildMode: 'auto',
    animation: {
      runtime: 'waapi-css',
      durationMs: 0,
      reducedMotion: 'fade-only',
      fragments: [],
      tracks: [],
    },
    notes: '',
    hidden: false,
    elements: [],
    groups: [],
  });
  void stageWidth;
  void stageHeight;
}

export function createPresentationV4(
  title: string,
  options: { ownerId?: string; stagePreset?: StagePresetName; themeName?: string } = {},
): PresentationIRv4 {
  const now = new Date().toISOString();
  const stage = createDefaultStageConfig(options.stagePreset ?? 'hd-720p');
  const themeSpec = themeV3ToSpecV4(undefined, options.themeName ?? 'R1 Editorial');
  return PresentationIRv4Schema.parse({
    format: IR_V4_FORMAT_ID,
    schemaVersion: IR_V4_SCHEMA_VERSION,
    minCompatiblePlayerVersion: IR_V4_MIN_PLAYER_VERSION,
    id: newId('pres'),
    title: title.trim().slice(0, 300) || 'Untitled presentation',
    ownerId: options.ownerId ?? '',
    metadata: { createdAt: now, updatedAt: now, version: 1 },
    stage,
    theme: {
      themeId: themeSpec.id,
      specVersion: THEME_SPEC_V4_VERSION,
      inlineSpec: themeSpec,
      legacyTheme: {
        name: themeSpec.name,
        variant: themeSpec.variant,
        tokens: {
          bg: themeSpec.colors.bg,
          surface: themeSpec.colors.surface,
          text: themeSpec.colors.text,
          muted: themeSpec.colors.muted,
          accent: themeSpec.colors.accent,
          line: themeSpec.colors.line,
        },
        fontPair: { ...themeSpec.typography.fontPair },
      },
    },
    assets: { manifestVersion: '1.0.0', assets: {} },
    settings: {
      size: { w: stage.width, h: stage.height },
      snap: { grid: true, guides: true },
    },
    runtime: {},
    slides: [],
    sharing: { visibility: 'private', linkRole: 'view', updatedAt: '' },
    comments: [],
    extensions: {},
  });
}

// ─── Scene Boundary Validation (v4 HyperFrames + r1-html) ──────────────────────

const HYPERFRAMES_FORBIDDEN_MARKUP_RE =
  /<\s*(script|iframe|object|embed|applet|base|meta|link|form|portal|frame|frameset)\b|\son[a-z0-9_-]+\s*=|(?:javascript|vbscript):|data:text\/html|(?:src|href|xlink:href|poster)\s*=\s*["']\s*(?:https?:|\/\/)/i;

const HYPERFRAMES_FORBIDDEN_CSS_RE =
  /@import\b|expression\s*\(|javascript:|url\s*\(\s*["']?\s*(?:https?:|\/\/)/i;

function checkHyperFramesSceneSourceSafety(
  source: { html: string; css: string; js: string },
): string[] {
  const errors: string[] = [];
  if (HYPERFRAMES_FORBIDDEN_MARKUP_RE.test(source.html)) {
    errors.push('HyperFrames scene HTML contains forbidden executable, frame, event handler, or external URL constructs.');
  }
  if (HYPERFRAMES_FORBIDDEN_CSS_RE.test(source.css)) {
    errors.push('HyperFrames scene CSS contains forbidden @import, expression(), or external url() constructs.');
  }
  if (source.js.trim().length > 0) {
    const jsCheck = checkCustomJs(source.js);
    if (!jsCheck.ok) {
      errors.push(...jsCheck.errors);
    }
  }
  return errors;
}

// ─── Parse, Semantic Validation & Deterministic Serialization ──────────────────

export interface ValidationIssueV4 {
  path: string;
  message: string;
}

export interface ValidationResultV4 {
  valid: boolean;
  issues: ValidationIssueV4[];
}

export interface ValidateIRv4Options {
  strictAssetRefs?: boolean;
}

export function readIrVersion(raw: unknown): number {
  return readSchemaVersion(raw);
}

/**
 * Strict schema + forbidden-markup parser for IR v4 documents.
 * Refuses future formats (> 4) and invalid fields cleanly.
 */
export function parsePresentationIRv4(raw: unknown): PresentationIRv4 {
  assertNoRawMarkup(raw);
  const version = readIrVersion(raw);
  if (version > IR_V4_SCHEMA_VERSION) {
    throw new Error(
      `This presentation uses format v${version}, which is newer than this R1 Studio build supports (v${IR_V4_SCHEMA_VERSION}). Update R1 to open it.`,
    );
  }
  if (version !== IR_V4_SCHEMA_VERSION) {
    throw new Error(
      `Expected Presentation IR v4 (got schemaVersion=${version}). Use adaptV3ToV4 or readPresentationAsV4 for older formats.`,
    );
  }
  const parsed = PresentationIRv4Schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(
      `Invalid Presentation IR v4${first ? `: ${first.path.join('.')} — ${first.message}` : ''}`,
    );
  }
  return parsed.data;
}

/**
 * Full semantic + structural + scene boundary validation for Presentation IR v4.
 */
export function validatePresentationIRv4(
  raw: unknown,
  options: ValidateIRv4Options = {},
): ValidationResultV4 {
  const issues: ValidationIssueV4[] = [];
  let doc: PresentationIRv4;
  try {
    doc = parsePresentationIRv4(raw);
  } catch (err) {
    return {
      valid: false,
      issues: [{ path: '$', message: err instanceof Error ? err.message : 'invalid IR v4 document' }],
    };
  }

  const stageW = doc.stage.width;
  const stageH = doc.stage.height;
  const slideIds = new Set<string>();

  if (doc.theme.inlineSpec && doc.theme.inlineSpec.id !== doc.theme.themeId) {
    issues.push({
      path: 'theme.themeId',
      message: `themeId "${doc.theme.themeId}" mismatches inlineSpec.id "${doc.theme.inlineSpec.id}"`,
    });
  }

  doc.slides.forEach((slide, si) => {
    const spath = `slides[${si}]`;
    if (slideIds.has(slide.id)) {
      issues.push({ path: spath, message: `duplicate slide id ${slide.id}` });
    }
    slideIds.add(slide.id);

    // Layer uniqueness
    const layerIds = new Set<string>();
    const layerZ = new Set<number>();
    slide.layers.forEach((layer, li) => {
      const lpath = `${spath}.layers[${li}]`;
      if (layerIds.has(layer.id)) {
        issues.push({ path: lpath, message: `duplicate layer id ${layer.id}` });
      }
      layerIds.add(layer.id);
      if (layerZ.has(layer.zIndex)) {
        issues.push({ path: lpath, message: `duplicate layer zIndex ${layer.zIndex}` });
      }
      layerZ.add(layer.zIndex);
    });

    // Scene boundary checks
    if (slide.scene?.source) {
      if (slide.scene.engine === 'r1-html') {
        const res = sanitizeSlideSource(slide.scene.source, slideSourceScope(slide.id));
        if (!res.ok) {
          issues.push({ path: `${spath}.scene.source`, message: `slide source rejected: ${res.errors[0]}` });
        } else if (
          res.value.html !== stripDocTypes(slide.scene.source.html) ||
          res.value.css !== slide.scene.source.css ||
          res.value.js !== slide.scene.source.js ||
          (!slide.scene.source.html.trim() && !slide.scene.source.js.trim())
        ) {
          issues.push({ path: `${spath}.scene.source`, message: 'r1-html scene source is not in sanitized form' });
        }
      } else if (slide.scene.engine === 'hyperframes') {
        for (const msg of checkHyperFramesSceneSourceSafety(slide.scene.source)) {
          issues.push({ path: `${spath}.scene.source`, message: msg });
        }
      }
    }

    if (options.strictAssetRefs && slide.backgroundAssetRef) {
      if (!doc.assets.assets[slide.backgroundAssetRef.assetId]) {
        issues.push({
          path: `${spath}.backgroundAssetRef`,
          message: `missing asset ${slide.backgroundAssetRef.assetId} in document manifest`,
        });
      }
    }

    const elIds = new Set<string>();
    const layerIndexes = new Set<number>();
    slide.elements.forEach((el, ei) => {
      const epath = `${spath}.elements[${ei}]`;
      if (elIds.has(el.id)) issues.push({ path: epath, message: `duplicate element id ${el.id}` });
      elIds.add(el.id);

      if (!KINDS_SET.has(el.kind)) issues.push({ path: epath, message: `unknown component kind ${el.kind}` });
      if (!(el.w > 0) || !(el.h > 0) || !Number.isFinite(el.w) || !Number.isFinite(el.h)) {
        issues.push({ path: epath, message: 'non-positive or non-finite dimensions' });
      }
      if (!Number.isFinite(el.x) || !Number.isFinite(el.y)) {
        issues.push({ path: epath, message: 'non-finite position' });
      }
      if (el.x < -stageW || el.y < -stageH || el.x > stageW * 2 || el.y > stageH * 2) {
        issues.push({ path: epath, message: 'element far outside slide bounds' });
      }
      if (layerIndexes.has(el.layerIndex)) {
        issues.push({ path: epath, message: `duplicate layerIndex ${el.layerIndex}` });
      }
      layerIndexes.add(el.layerIndex);

      if (el.layerId && layerIds.size > 0 && !layerIds.has(el.layerId)) {
        issues.push({ path: `${epath}.layerId`, message: `unknown layerId ${el.layerId}` });
      }
      if (options.strictAssetRefs && el.assetRef && !doc.assets.assets[el.assetRef.assetId]) {
        issues.push({
          path: `${epath}.assetRef`,
          message: `missing asset ${el.assetRef.assetId} in document manifest`,
        });
      }

      try {
        const def = getComponentDef(el.kind);
        if (def.constraints.minWidth && el.w < def.constraints.minWidth) {
          issues.push({ path: epath, message: `width below minimum ${def.constraints.minWidth}` });
        }
        if (def.constraints.minHeight && el.h < def.constraints.minHeight) {
          issues.push({ path: epath, message: `height below minimum ${def.constraints.minHeight}` });
        }
        if (def.constraints.fixedAspect && Math.abs(el.w - el.h) > 1) {
          issues.push({ path: epath, message: 'fixed-aspect element is not square' });
        }
      } catch {
        issues.push({ path: epath, message: 'registry lookup failed' });
      }

      if (el.chartData) {
        for (const s of el.chartData.series) {
          if (s.values.length !== el.chartData.labels.length) {
            issues.push({ path: epath, message: `chart series "${s.name}" length != labels length` });
          }
        }
      }
      if (el.diagramData) {
        const nodeIds = new Set(el.diagramData.nodes.map((n) => n.id));
        for (const edge of el.diagramData.edges) {
          if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
            issues.push({ path: epath, message: `diagram edge "${edge.id}" references unknown node` });
          }
        }
      }
      if (el.kind === 'image-slot' && !el.imageSlot?.subject) {
        issues.push({ path: epath, message: 'image slot missing subject' });
      }
      if (el.crop && (el.crop.x + el.crop.w > 1 + 1e-9 || el.crop.y + el.crop.h > 1 + 1e-9)) {
        issues.push({ path: epath, message: 'crop rectangle exceeds source bounds' });
      }
      if (el.groupId && !slide.groups.some((g) => g.id === el.groupId)) {
        issues.push({ path: epath, message: `broken group reference ${el.groupId}` });
      }

      if (el.code !== undefined) {
        if (el.kind !== 'html') {
          issues.push({ path: `${epath}.code`, message: `only html elements may carry custom code (this is ${el.kind})` });
        } else {
          const scope = customCodeScope(el.id);
          const clean = sanitizeCustomCode(el.code, scope);
          if (!clean.ok) {
            for (const err of clean.errors) issues.push({ path: `${epath}.code`, message: err });
          } else {
            const withoutDocTypes = { ...el.code, html: stripDocTypes(el.code.html) };
            if (!isCanonicalCustomCode(withoutDocTypes, scope)) {
              issues.push({ path: `${epath}.code`, message: 'custom code is not in sanitized form' });
            } else if (el.code.html.trim().length === 0 && el.code.js.trim().length === 0) {
              issues.push({ path: `${epath}.code`, message: 'custom block has no markup or script' });
            }
          }
        }
      } else if (el.kind === 'html') {
        issues.push({ path: epath, message: 'html element has no custom code' });
      }
    });

    // Groups
    for (const g of slide.groups) {
      const gpath = `${spath}.groups.${g.id}`;
      for (const childId of g.children) {
        const child = slide.elements.find((e) => e.id === childId);
        if (!child) {
          issues.push({ path: gpath, message: `group references missing element ${childId}` });
          continue;
        }
        if (child.groupId !== g.id) {
          issues.push({ path: gpath, message: `element ${childId} groupId mismatch` });
        }
        if (slide.groups.some((other) => other.id !== g.id && other.children.includes(childId))) {
          issues.push({ path: gpath, message: `element ${childId} in multiple groups` });
        }
      }
      if (!(g.bounds.w > 0) || !(g.bounds.h > 0)) {
        issues.push({ path: gpath, message: 'degenerate group bounds' });
      }
    }

    // Animation timeline & fragment invariants
    if (slide.animation) {
      let prevTime = -1;
      const fragIds = new Set<string>();
      for (let fi = 0; fi < slide.animation.fragments.length; fi += 1) {
        const frag = slide.animation.fragments[fi];
        const fpath = `${spath}.animation.fragments[${fi}]`;
        if (fragIds.has(frag.id)) {
          issues.push({ path: fpath, message: `duplicate fragment id ${frag.id}` });
        }
        fragIds.add(frag.id);
        if (frag.index !== fi) {
          issues.push({ path: fpath, message: `fragment index ${frag.index} must be sequential (${fi})` });
        }
        if (frag.timeMs < prevTime) {
          issues.push({ path: fpath, message: 'fragment timeMs must be monotonically non-decreasing' });
        }
        prevTime = frag.timeMs;
        for (const tid of frag.targetElementIds) {
          if (!elIds.has(tid)) {
            issues.push({ path: fpath, message: `fragment references unknown element ${tid}` });
          }
        }
      }

      const validTargets = new Set<string>([slide.id, ...elIds]);
      if (slide.scene) validTargets.add(slide.scene.sceneId);
      const trackIds = new Set<string>();
      for (let ti = 0; ti < slide.animation.tracks.length; ti += 1) {
        const tr = slide.animation.tracks[ti];
        const tpath = `${spath}.animation.tracks[${ti}]`;
        if (trackIds.has(tr.id)) {
          issues.push({ path: tpath, message: `duplicate animation track id ${tr.id}` });
        }
        trackIds.add(tr.id);
        if (!validTargets.has(tr.targetId)) {
          issues.push({ path: tpath, message: `track references unknown targetId ${tr.targetId}` });
        }
      }
    }
  });

  return { valid: issues.length === 0, issues };
}

/** Deterministically serialize a validated Presentation IR v4 document. */
export function serializePresentationIRv4(doc: PresentationIRv4): string {
  const check = validatePresentationIRv4(doc);
  if (!check.valid) {
    throw new Error(`Cannot serialize invalid Presentation IR v4: ${check.issues[0]?.message ?? 'unknown'}`);
  }
  return canonicalizeJson(doc);
}

/** Deserialize and validate a Presentation IR v4 JSON string. */
export function deserializePresentationIRv4(jsonText: string): PresentationIRv4 {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new Error('Presentation IR v4 text is not valid JSON.');
  }
  const check = validatePresentationIRv4(raw);
  if (!check.valid) {
    throw new Error(`Invalid Presentation IR v4: ${check.issues[0]?.message ?? 'unknown'}`);
  }
  return parsePresentationIRv4(raw);
}

/**
 * Strip sensitive sharing capability secrets before writing `.r1pt` packages
 * or exporting portable copies (never leak share tokens into packages).
 */
export function stripSharingSecretsV4(doc: PresentationIRv4): PresentationIRv4 {
  return {
    ...doc,
    sharing: {
      visibility: 'private',
      linkRole: doc.sharing?.linkRole ?? 'view',
      updatedAt: doc.sharing?.updatedAt ?? '',
    },
  };
}
