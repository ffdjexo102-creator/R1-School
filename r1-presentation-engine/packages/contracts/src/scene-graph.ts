import { z } from 'zod';
import { AssetIdSchema } from './assets';
import { SemVerSchema } from './manifest';

/**
 * 12×8 Spatial Grid placement with strict boundary invariants.
 */
export const GridAreaSchema = z
  .object({
    colStart: z.number().int().min(1).max(12),
    colSpan: z.number().int().min(1).max(12),
    rowStart: z.number().int().min(1).max(8),
    rowSpan: z.number().int().min(1).max(8),
  })
  .strict()
  .refine((g) => g.colStart + g.colSpan - 1 <= 12, {
    message: 'GridArea exceeds 12-column horizontal grid (colStart + colSpan - 1 > 12)',
  })
  .refine((g) => g.rowStart + g.rowSpan - 1 <= 8, {
    message: 'GridArea exceeds 8-row vertical grid (rowStart + rowSpan - 1 > 8)',
  });
export type GridArea = z.infer<typeof GridAreaSchema>;

/**
 * Structured plain text span (Zero HTML).
 * Always rendered via DOM text nodes in `@r1/player`.
 */
export const TextSpanSchema = z
  .object({
    text: z.string().min(1).max(2000),
    style: z.enum(['normal', 'bold', 'accent', 'muted']).optional(),
  })
  .strict();
export type TextSpan = z.infer<typeof TextSpanSchema>;

const ElementIdSchema = z.string().min(1).max(128);
const MorphIdSchema = z.string().min(1).max(128);

export const PrimitiveNameSchema = z.enum([
  'HeroHeadline',
  'BodyText',
  'BulletList',
  'BentoCard',
  'MediaFrame',
  'MetricSpotlight',
  'ChartBlock',
  'ProcessFlow',
  'ComparisonTable',
  'QuoteBlock',
  'SvgDiagram',
  'CalloutBanner',
]);
export type PrimitiveName = z.infer<typeof PrimitiveNameSchema>;

// ─── 12 Atomic Primitive Prop Schemas (all .strict()) ───────────────────────

export const HeroHeadlinePropsSchema = z
  .object({
    title: z.string().min(1).max(120),
    subtitle: z.string().max(240).optional(),
    align: z.enum(['start', 'center', 'end']).default('start'),
    emphasis: z.enum(['normal', 'strong', 'display']).default('display'),
  })
  .strict();

export const BodyTextPropsSchema = z
  .object({
    spans: z.array(TextSpanSchema).min(1).max(40),
    tone: z.enum(['default', 'muted', 'accent']).default('default'),
    size: z.enum(['sm', 'md', 'lg']).default('md'),
  })
  .strict();

export const BulletListPropsSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            spans: z.array(TextSpanSchema).min(1).max(12),
          })
          .strict(),
      )
      .min(1)
      .max(5),
    style: z.enum(['dot', 'number', 'check']).default('dot'),
  })
  .strict();

export const MediaFramePropsSchema = z
  .object({
    assetId: AssetIdSchema,
    fit: z.enum(['cover', 'contain']).default('cover'),
    maskShape: z.enum(['none', 'rounded', 'circle', 'arch', 'diagonal']).default('rounded'),
    tintOverlay: z.string().max(64).optional(),
    focalPoint: z
      .object({
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1),
      })
      .strict()
      .optional(),
  })
  .strict();

export const MetricSpotlightPropsSchema = z
  .object({
    value: z.string().min(1).max(32),
    unit: z.string().max(24).optional(),
    label: z.string().min(1).max(80),
    delta: z.string().max(32).optional(),
  })
  .strict();

export const ChartBlockPropsSchema = z
  .object({
    chartType: z.enum(['bar', 'line', 'pie', 'radar']),
    dataset: z
      .array(
        z
          .object({
            label: z.string().min(1).max(60),
            value: z.number().finite(),
            series: z.string().max(60).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(24),
    axisLabels: z
      .object({
        x: z.string().max(60).optional(),
        y: z.string().max(60).optional(),
      })
      .strict()
      .default({}),
  })
  .strict();

export const ProcessFlowPropsSchema = z
  .object({
    steps: z
      .array(
        z
          .object({
            label: z.string().min(1).max(60),
            detail: z.string().max(160).optional(),
          })
          .strict(),
      )
      .min(2)
      .max(5),
    orientation: z.enum(['horizontal', 'vertical']).default('horizontal'),
  })
  .strict();

export const ComparisonTablePropsSchema = z
  .object({
    columns: z.array(z.string().min(1).max(60)).min(2).max(4),
    rows: z.array(z.array(z.string().max(120)).min(2).max(4)).min(1).max(5),
    highlightCol: z.number().int().min(0).max(3).optional(),
  })
  .strict();

export const QuoteBlockPropsSchema = z
  .object({
    quote: z.string().min(1).max(300),
    author: z.string().min(1).max(120),
    role: z.string().max(120).optional(),
  })
  .strict();

export const SvgDiagramPropsSchema = z
  .object({
    diagramType: z.enum(['cycle', 'hierarchy', 'venn', 'timeline', 'hub-spoke']),
    nodes: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64),
            label: z.string().min(1).max(80),
            detail: z.string().max(140).optional(),
          })
          .strict(),
      )
      .min(2)
      .max(6),
  })
  .strict();

export const CalloutBannerPropsSchema = z
  .object({
    label: z.string().min(1).max(48),
    message: z.string().min(1).max(240),
    variant: z.enum(['info', 'accent', 'warning', 'success']).default('info'),
    icon: z.string().max(48).optional(),
  })
  .strict();

/** Non-container primitives allowed inside BentoCard (max 2 children). */
export const LeafSlideElementSchema = z.discriminatedUnion('primitive', [
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('HeroHeadline'), gridArea: GridAreaSchema, props: HeroHeadlinePropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('BodyText'), gridArea: GridAreaSchema, props: BodyTextPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('BulletList'), gridArea: GridAreaSchema, props: BulletListPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('MediaFrame'), gridArea: GridAreaSchema, props: MediaFramePropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('MetricSpotlight'), gridArea: GridAreaSchema, props: MetricSpotlightPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('ChartBlock'), gridArea: GridAreaSchema, props: ChartBlockPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('ProcessFlow'), gridArea: GridAreaSchema, props: ProcessFlowPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('ComparisonTable'), gridArea: GridAreaSchema, props: ComparisonTablePropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('QuoteBlock'), gridArea: GridAreaSchema, props: QuoteBlockPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('SvgDiagram'), gridArea: GridAreaSchema, props: SvgDiagramPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('CalloutBanner'), gridArea: GridAreaSchema, props: CalloutBannerPropsSchema }).strict(),
]);

export const BentoCardPropsSchema = z
  .object({
    title: z.string().max(80).optional(),
    childrenPrimitives: z.array(LeafSlideElementSchema).max(2),
    surface: z.enum(['default', 'elevated', 'tinted', 'outline']).default('default'),
  })
  .strict();

export const SlideElementSchema = z.discriminatedUnion('primitive', [
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('HeroHeadline'), gridArea: GridAreaSchema, props: HeroHeadlinePropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('BodyText'), gridArea: GridAreaSchema, props: BodyTextPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('BulletList'), gridArea: GridAreaSchema, props: BulletListPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('BentoCard'), gridArea: GridAreaSchema, props: BentoCardPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('MediaFrame'), gridArea: GridAreaSchema, props: MediaFramePropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('MetricSpotlight'), gridArea: GridAreaSchema, props: MetricSpotlightPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('ChartBlock'), gridArea: GridAreaSchema, props: ChartBlockPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('ProcessFlow'), gridArea: GridAreaSchema, props: ProcessFlowPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('ComparisonTable'), gridArea: GridAreaSchema, props: ComparisonTablePropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('QuoteBlock'), gridArea: GridAreaSchema, props: QuoteBlockPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('SvgDiagram'), gridArea: GridAreaSchema, props: SvgDiagramPropsSchema }).strict(),
  z.object({ id: ElementIdSchema, morphId: MorphIdSchema.optional(), primitive: z.literal('CalloutBanner'), gridArea: GridAreaSchema, props: CalloutBannerPropsSchema }).strict(),
]);
export type SlideElement = z.infer<typeof SlideElementSchema>;

export const SlideSchema = z
  .object({
    id: z.string().min(1).max(128),
    dir: z.enum(['ltr', 'rtl', 'auto']).default('auto'),
    background: z.string().max(128).optional(),
    speakerNotes: z.string().max(2000).optional(),
    elements: z.array(SlideElementSchema).min(1).max(16),
  })
  .strict();
export type Slide = z.infer<typeof SlideSchema>;

const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color must be 6-digit hex (e.g. "#166549")');

/** 60-30-10 color palette + AR/EN font pairing. */
export const DesignTokensSchema = z
  .object({
    palette: z
      .object({
        primary: HexColorSchema,    // 60% dominant surface / background
        secondary: HexColorSchema,  // 30% structural / card / ink
        accent: HexColorSchema,     // 10% highlight / CTA
        text: HexColorSchema,
        mutedText: HexColorSchema,
        surface: HexColorSchema,
        border: HexColorSchema,
      })
      .strict(),
    fonts: z
      .object({
        latin: z.string().min(1).max(80).default('Inter'),
        arabic: z.string().min(1).max(80).default('IBM Plex Sans Arabic'),
      })
      .strict(),
    baseRadiusPx: z.number().int().min(0).max(32).default(12),
  })
  .strict();
export type DesignTokens = z.infer<typeof DesignTokensSchema>;

export const DeckBlueprintSchema = z
  .object({
    deckId: z.string().min(1).max(128),
    title: z.string().min(1).max(300),
    dir: z.enum(['ltr', 'rtl', 'auto']).default('auto'),
    tokens: DesignTokensSchema,
    slideCount: z.number().int().min(1).max(24),
    rhythm: z.array(z.string().min(1).max(80)).min(1).max(24),
    morphLinks: z.array(MorphIdSchema).max(32).default([]),
    assetQueries: z
      .array(
        z
          .object({
            assetId: AssetIdSchema,
            query: z.string().min(1).max(200),
          })
          .strict(),
      )
      .max(24)
      .default([]),
  })
  .strict();
export type DeckBlueprint = z.infer<typeof DeckBlueprintSchema>;

export const DeckDocumentSchema = z
  .object({
    schemaVersion: SemVerSchema.default('3.2.1'),
    deckId: z.string().min(1).max(128),
    title: z.string().min(1).max(300),
    dir: z.enum(['ltr', 'rtl', 'auto']).default('auto'),
    slides: z.array(SlideSchema).min(1).max(40),
  })
  .strict();
export type DeckDocument = z.infer<typeof DeckDocumentSchema>;

export const VisualCriticPatchOpSchema = z
  .object({
    op: z.enum(['replace', 'add', 'remove']),
    path: z.string().min(1).max(256),
    value: z.unknown().optional(),
  })
  .strict();

export const VisualCriticPatchSchema = z
  .object({
    flaggedSlides: z.array(z.string().min(1).max(128)).max(2),
    operations: z.array(VisualCriticPatchOpSchema).max(40),
  })
  .strict();
export type VisualCriticPatch = z.infer<typeof VisualCriticPatchSchema>;
