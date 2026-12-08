// ─── R1 Presentation Studio 4.0: Theme & Stage Contracts ──────────────────────
// Defines StageConfigV4 (1280x720 primary with 1920x1080 support and responsive
// scaling rules), ThemeSpecV4 (color, typography, layout, background, motion,
// transition, and identity tokens), the v3-to-v4 theme bridge, and the
// interface for the Phase 2 Theme Compiler.

import { z } from 'zod';
import { isLightRgb, parseCssColorValue } from '../contrast-guard';
import { TRANSITION_KINDS, stableId, type PresentationTheme } from '../schema';
import { R1_THEMES, findTheme, getTheme, type ThemeDef } from '../themes';

// ─── Stage Constants & Presets (ADR-003) ───────────────────────────────────────

export const PRIMARY_STAGE_WIDTH = 1280;
export const PRIMARY_STAGE_HEIGHT = 720;

export const FHD_STAGE_WIDTH = 1920;
export const FHD_STAGE_HEIGHT = 1080;

export const STAGE_PRESETS = {
  'hd-720p': {
    width: PRIMARY_STAGE_WIDTH,
    height: PRIMARY_STAGE_HEIGHT,
    aspectRatio: '16:9' as const,
  },
  'fhd-1080p': {
    width: FHD_STAGE_WIDTH,
    height: FHD_STAGE_HEIGHT,
    aspectRatio: '16:9' as const,
  },
} as const;

export type StagePresetName = keyof typeof STAGE_PRESETS;

// Keys avoid forbidden markup-guard identifiers (`top`, `left`, `right`, `bottom`).
export const StageSafeAreaSchema = z
  .object({
    insetTop: z.number().finite().min(0).max(400).default(48),
    insetRight: z.number().finite().min(0).max(400).default(64),
    insetBottom: z.number().finite().min(0).max(400).default(48),
    insetLeft: z.number().finite().min(0).max(400).default(64),
  })
  .strict();
export type StageSafeArea = z.infer<typeof StageSafeAreaSchema>;

export const StageGridSchema = z
  .object({
    columns: z.number().int().min(1).max(24).default(12),
    gutterPx: z.number().finite().min(0).max(160).default(24),
  })
  .strict();
export type StageGrid = z.infer<typeof StageGridSchema>;

export const STAGE_SCALING_MODES = ['contain', 'cover', 'fit-width', 'integer-only'] as const;
export type StageScalingMode = (typeof STAGE_SCALING_MODES)[number];

export const StageConfigV4Schema = z
  .object({
    width: z.number().int().min(320).max(7680).default(PRIMARY_STAGE_WIDTH),
    height: z.number().int().min(180).max(4320).default(PRIMARY_STAGE_HEIGHT),
    aspectRatio: z.enum(['16:9', '4:3', '16:10', 'custom']).default('16:9'),
    scalingMode: z.enum(STAGE_SCALING_MODES).default('contain'),
    safeAreaPx: StageSafeAreaSchema.default({}),
    grid: StageGridSchema.default({}),
    sceneResolutionPolicy: z
      .enum(['auto-scale-to-stage', 'native-clip'])
      .default('auto-scale-to-stage'),
  })
  .strict();
export type StageConfigV4 = z.infer<typeof StageConfigV4Schema>;

export function createDefaultStageConfig(preset: StagePresetName = 'hd-720p'): StageConfigV4 {
  const dims = STAGE_PRESETS[preset];
  const scaleFactor = dims.width / PRIMARY_STAGE_WIDTH;
  return StageConfigV4Schema.parse({
    width: dims.width,
    height: dims.height,
    aspectRatio: dims.aspectRatio,
    scalingMode: 'contain',
    safeAreaPx: {
      insetTop: Math.round(48 * scaleFactor),
      insetRight: Math.round(64 * scaleFactor),
      insetBottom: Math.round(48 * scaleFactor),
      insetLeft: Math.round(64 * scaleFactor),
    },
    grid: {
      columns: 12,
      gutterPx: Math.round(24 * scaleFactor),
    },
    sceneResolutionPolicy: 'auto-scale-to-stage',
  });
}

export interface ResponsiveStageTransform {
  stageWidth: number;
  stageHeight: number;
  scale: number;
  renderedWidth: number;
  renderedHeight: number;
  offsetX: number;
  offsetY: number;
}

/**
 * Compute uniform responsive transform placing a fixed logical stage
 * (e.g. 1280x720 or 1920x1080) inside an arbitrary Desktop or Android viewport.
 */
export function computeResponsiveStageTransform(
  stage: Pick<StageConfigV4, 'width' | 'height' | 'scalingMode'>,
  viewportWidth: number,
  viewportHeight: number,
): ResponsiveStageTransform {
  if (
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    viewportWidth <= 0 ||
    viewportHeight <= 0
  ) {
    throw new Error('Viewport dimensions must be positive finite numbers.');
  }
  const rawContain = Math.min(viewportWidth / stage.width, viewportHeight / stage.height);
  let scale: number;
  switch (stage.scalingMode) {
    case 'cover':
      scale = Math.max(viewportWidth / stage.width, viewportHeight / stage.height);
      break;
    case 'fit-width':
      scale = viewportWidth / stage.width;
      break;
    case 'integer-only':
      scale = rawContain >= 1 ? Math.floor(rawContain) : rawContain;
      break;
    case 'contain':
    default:
      scale = rawContain;
      break;
  }
  const renderedWidth = stage.width * scale;
  const renderedHeight = stage.height * scale;
  const offsetX = (viewportWidth - renderedWidth) / 2;
  const offsetY = (viewportHeight - renderedHeight) / 2;
  return {
    stageWidth: stage.width,
    stageHeight: stage.height,
    scale,
    renderedWidth,
    renderedHeight,
    offsetX,
    offsetY,
  };
}

export interface SubCompositionScale {
  scaleX: number;
  scaleY: number;
  uniformScale: number;
  offsetX: number;
  offsetY: number;
}

/**
 * Compute aspect-preserving scale to mount a scene authored at (sceneWidth, sceneHeight)
 * such as 1920x1080 HyperFrames onto the primary stage (e.g. 1280x720).
 */
export function computeSubCompositionScale(
  stage: Pick<StageConfigV4, 'width' | 'height'>,
  sceneWidth: number,
  sceneHeight: number,
): SubCompositionScale {
  if (!Number.isFinite(sceneWidth) || !Number.isFinite(sceneHeight) || sceneWidth <= 0 || sceneHeight <= 0) {
    throw new Error('Scene dimensions must be positive finite numbers.');
  }
  const scaleX = stage.width / sceneWidth;
  const scaleY = stage.height / sceneHeight;
  const uniformScale = Math.min(scaleX, scaleY);
  const offsetX = (stage.width - sceneWidth * uniformScale) / 2;
  const offsetY = (stage.height - sceneHeight * uniformScale) / 2;
  return { scaleX, scaleY, uniformScale, offsetX, offsetY };
}

// ─── ThemeSpec v4 Contract ─────────────────────────────────────────────────────

export const THEME_SPEC_V4_VERSION = '4.0.0' as const;

const cssColorString = z.string().trim().min(1).max(160);
const cssBackgroundString = z.string().trim().min(1).max(400);

export const FontAssetDescriptorSchema = z
  .object({
    family: z.string().trim().min(1).max(120),
    weight: z.union([z.number().int().min(100).max(950), z.enum(['normal', 'bold'])]).default(400),
    style: z.enum(['normal', 'italic']).default('normal'),
    assetId: stableId.optional(),
    licenseSpdx: z.string().trim().min(1).max(80).optional(),
    embeddable: z.boolean().default(true),
    fallbackStack: z.string().trim().min(1).max(200),
  })
  .strict();
export type FontAssetDescriptor = z.infer<typeof FontAssetDescriptorSchema>;

export const ThemeColorsV4Schema = z
  .object({
    bg: cssColorString,
    bgSecondary: cssColorString,
    surface: cssColorString,
    surfaceElevated: cssColorString,
    text: cssColorString,
    textSecondary: cssColorString,
    muted: cssColorString,
    accent: cssColorString,
    accentSecondary: cssColorString,
    line: cssColorString,
    lineStrong: cssColorString,
    positive: cssColorString,
    warning: cssColorString,
    danger: cssColorString,
    chartPalette: z.array(cssColorString).min(1).max(12),
  })
  .strict();
export type ThemeColorsV4 = z.infer<typeof ThemeColorsV4Schema>;

export const ThemeTypographyV4Schema = z
  .object({
    fontPair: z
      .object({
        display: z.string().trim().min(1).max(200),
        body: z.string().trim().min(1).max(200),
        mono: z.string().trim().min(1).max(200).default("'Cascadia Code', 'Consolas', ui-monospace, monospace"),
      })
      .strict(),
    scale: z
      .object({
        heroPx: z.number().finite().min(28).max(160).default(56),
        h1Px: z.number().finite().min(20).max(120).default(40),
        h2Px: z.number().finite().min(16).max(96).default(28),
        h3Px: z.number().finite().min(14).max(72).default(22),
        bodyPx: z.number().finite().min(12).max(48).default(18),
        captionPx: z.number().finite().min(10).max(32).default(13),
        eyebrowPx: z.number().finite().min(10).max(28).default(13),
        statPx: z.number().finite().min(24).max(160).default(52),
      })
      .strict(),
    lineHeights: z
      .object({
        display: z.number().finite().min(0.9).max(2).default(1.12),
        body: z.number().finite().min(1).max(2.4).default(1.42),
      })
      .strict(),
    tracking: z
      .object({
        display: z.string().trim().max(24).default('-0.02em'),
        eyebrow: z.string().trim().max(24).default('0.14em'),
      })
      .strict(),
    fontAssets: z.array(FontAssetDescriptorSchema).max(24).default([]),
  })
  .strict();
export type ThemeTypographyV4 = z.infer<typeof ThemeTypographyV4Schema>;

export const ThemeLayoutV4Schema = z
  .object({
    safeAreaPx: StageSafeAreaSchema,
    columns: z.number().int().min(1).max(24).default(12),
    gutterPx: z.number().finite().min(0).max(160).default(24),
    cardRadiusPx: z.number().finite().min(0).max(64).default(16),
    cardPaddingPx: z.number().finite().min(0).max(80).default(24),
    maxWordsPerSlide: z.number().int().min(20).max(500).default(110),
  })
  .strict();
export type ThemeLayoutV4 = z.infer<typeof ThemeLayoutV4Schema>;

export const ThemeBackgroundsV4Schema = z
  .object({
    defaultBg: cssBackgroundString,
    coverBg: cssBackgroundString.optional(),
    dividerBg: cssBackgroundString.optional(),
    closingBg: cssBackgroundString.optional(),
  })
  .strict();
export type ThemeBackgroundsV4 = z.infer<typeof ThemeBackgroundsV4Schema>;

export const MOTION_PROFILES_V4 = [
  'editorial-measured',
  'keynote-crisp',
  'kinetic-bold',
  'data-precision',
  'calm-academic',
] as const;

export const ThemeMotionV4Schema = z
  .object({
    runtime: z.literal('waapi-css').default('waapi-css'),
    profile: z.enum(MOTION_PROFILES_V4).default('editorial-measured'),
    defaultEntranceDurationMs: z.number().int().min(0).max(5000).default(500),
    defaultStaggerMs: z.number().int().min(0).max(1000).default(80),
    defaultEasing: z.string().trim().min(1).max(80).default('cubic-bezier(0.22, 1, 0.36, 1)'),
    reducedMotion: z.enum(['instant', 'fade-only', 'static']).default('fade-only'),
  })
  .strict();
export type ThemeMotionV4 = z.infer<typeof ThemeMotionV4Schema>;

export const ThemeTransitionsV4Schema = z
  .object({
    defaultKind: z.enum(TRANSITION_KINDS).default('fade'),
    coverToContentKind: z.enum(TRANSITION_KINDS).default('dissolve'),
    chapterBreakKind: z.enum(TRANSITION_KINDS).default('slide'),
    durationMs: z.number().int().min(0).max(5000).default(450),
    fallbackTransitionKind: z.enum(TRANSITION_KINDS).default('fade'),
  })
  .strict();
export type ThemeTransitionsV4 = z.infer<typeof ThemeTransitionsV4Schema>;

export const ThemeIdentityV4Schema = z
  .object({
    motif: z.string().trim().max(80).optional(),
    borderStyle: z.enum(['hairline', 'solid', 'none']).default('hairline'),
    shadowPreset: z.enum(['none', 'subtle', 'elevated']).default('subtle'),
  })
  .strict();
export type ThemeIdentityV4 = z.infer<typeof ThemeIdentityV4Schema>;

export const ThemeSpecV4Schema = z
  .object({
    specVersion: z.literal(THEME_SPEC_V4_VERSION).default(THEME_SPEC_V4_VERSION),
    id: stableId,
    name: z.string().trim().min(1).max(120),
    variant: z.enum(['hero', 'editorial', 'minimal', 'two-column', 'data', 'quote', 'divider']),
    colorMode: z.enum(['light', 'dark']),
    colors: ThemeColorsV4Schema,
    typography: ThemeTypographyV4Schema,
    layout: ThemeLayoutV4Schema,
    backgrounds: ThemeBackgroundsV4Schema,
    motion: ThemeMotionV4Schema,
    transitions: ThemeTransitionsV4Schema,
    identity: ThemeIdentityV4Schema,
  })
  .strict();
export type ThemeSpecV4 = z.infer<typeof ThemeSpecV4Schema>;

// ─── Compiler & Contrast Report Contracts (Phase 1 Interface -> Phase 2 System) ───

export interface ThemeCompilationErrorItem {
  code:
    | 'invalid_theme_spec'
    | 'invalid_stage_config'
    | 'invalid_color'
    | 'invalid_font_family'
    | 'unsafe_css_value';
  path: string;
  message: string;
}

export class ThemeCompilationError extends Error {
  readonly errors: ThemeCompilationErrorItem[];

  constructor(errors: ThemeCompilationErrorItem[]) {
    super(
      `Theme compilation failed (${errors.length} error${errors.length === 1 ? '' : 's'}): ${errors[0]?.message ?? 'unknown'}`,
    );
    this.name = 'ThemeCompilationError';
    this.errors = errors;
  }
}

export type ContrastCheckCategory =
  | 'normal-text'
  | 'large-text'
  | 'ui-component'
  | 'surface-distinction';

export interface ContrastCheckResult {
  id: string;
  category: ContrastCheckCategory;
  foregroundToken: string;
  backgroundToken: string;
  foregroundColor: string;
  backgroundColor: string;
  ratio: number | null;
  requiredRatio: number;
  passed: boolean;
  severity: 'error' | 'warning';
  message: string;
}

export interface ContrastColorSuggestion {
  checkId: string;
  token: string;
  againstToken: string;
  originalColor: string;
  suggestedColor: string;
  originalRatio: number;
  projectedRatio: number;
  targetRatio: number;
  rationale: string;
}

export interface ThemeContrastReport {
  passed: boolean;
  textOnBgRatio: number | null;
  textOnSurfaceRatio: number | null;
  warnings: string[];
  standard?: 'WCAG-2.2-AA';
  checks?: ContrastCheckResult[];
  failures?: ContrastCheckResult[];
  suggestions?: ContrastColorSuggestion[];
  summary?: {
    total: number;
    passed: number;
    failed: number;
    warnings: number;
  };
}

export interface DetailedThemeContrastReport extends ThemeContrastReport {
  standard: 'WCAG-2.2-AA';
  checks: ContrastCheckResult[];
  failures: ContrastCheckResult[];
  suggestions: ContrastColorSuggestion[];
  summary: {
    total: number;
    passed: number;
    failed: number;
    warnings: number;
  };
}

export interface CompiledThemeMetadata {
  id: string;
  name: string;
  variant: ThemeSpecV4['variant'];
  colorMode: ThemeSpecV4['colorMode'];
  specVersion: ThemeSpecV4['specVersion'];
  compilerVersion: string;
  stagePreset: StagePresetName | 'custom';
  stageWidth: number;
  stageHeight: number;
  contentHash: string;
}

export interface CompiledDesignTokens {
  colors: Record<string, string>;
  typography: Record<string, string>;
  sizes: Record<string, string>;
  spacing: Record<string, string>;
  layout: Record<string, string>;
  radii: Record<string, string>;
  shadows: Record<string, string>;
  motion: Record<string, string>;
  legacyAliases: Record<string, string>;
}

export interface CompiledTypographyHierarchyEntry {
  role: 'hero' | 'h1' | 'h2' | 'h3' | 'body' | 'caption' | 'eyebrow' | 'stat';
  fontFamily: string;
  fontSizePx: number;
  fontWeight: number;
  lineHeight: number;
  letterSpacing: string;
}

export interface CompiledTypographySpec {
  fontPair: ThemeTypographyV4['fontPair'];
  weights: {
    regular: number;
    medium: number;
    semibold: number;
    bold: number;
  };
  sizesPx: {
    hero: number;
    h1: number;
    h2: number;
    h3: number;
    body: number;
    caption: number;
    eyebrow: number;
    stat: number;
  };
  lineHeights: ThemeTypographyV4['lineHeights'];
  tracking: ThemeTypographyV4['tracking'];
  hierarchy: CompiledTypographyHierarchyEntry[];
}

export interface CompiledLayoutSpec {
  stageWidth: number;
  stageHeight: number;
  scaleFactor: number;
  columns: number;
  gutterPx: number;
  safeAreaPx: StageSafeArea;
  contentMaxWidthPx: number;
  measureMaxWidthPx: number;
  cardRadiusPx: number;
  cardPaddingPx: number;
  borderWidthPx: number;
  maxWordsPerSlide: number;
}

export interface CompiledMotionSpec {
  runtime: 'waapi-css';
  profile: ThemeMotionV4['profile'];
  durationsMs: {
    fast: number;
    normal: number;
    slow: number;
    transition: number;
  };
  staggerMs: number;
  easings: {
    standard: string;
    enter: string;
    exit: string;
  };
  transitions: ThemeTransitionsV4;
  reducedMotion: ThemeMotionV4['reducedMotion'];
}

export interface ThemeCompileOptions {
  stage: StageConfigV4;
  includeFontFaces: boolean;
  assetPathPrefix?: string;
  resolveFontUrl?: (assetId: string, descriptor: FontAssetDescriptor) => string | null;
}

export interface CompiledThemeArtifacts {
  cssCustomProperties: Record<string, string>;
  stylesheetText: string;
  fontFaceRuleCount: number;
  agentPromptBrief: string;
}

export interface CompiledThemeSystem extends CompiledThemeArtifacts {
  spec: ThemeSpecV4;
  metadata: CompiledThemeMetadata;
  tokens: CompiledDesignTokens;
  typography: CompiledTypographySpec;
  layout: CompiledLayoutSpec;
  motion: CompiledMotionSpec;
  contrast: DetailedThemeContrastReport;
  frameMarkdown: string;
  contentHash: string;
}

export type ThemeCompilationResult =
  | { ok: true; artifacts: CompiledThemeSystem }
  | { ok: false; errors: ThemeCompilationErrorItem[] };

export interface ThemeCompilerContract {
  readonly contractVersion: '4.0.0';
  compile(spec: ThemeSpecV4, options: ThemeCompileOptions): CompiledThemeArtifacts;
  compileSafe?(
    rawSpec: unknown,
    options?: Partial<ThemeCompileOptions>,
  ): ThemeCompilationResult;
  validateContrast(spec: ThemeSpecV4): ThemeContrastReport;
}

// ─── Legacy Theme Compatibility Adapter (v3 R1_THEMES -> ThemeSpecV4) ──────────

export interface LegacyThemeWarning {
  code:
    | 'unknown_theme_name'
    | 'invalid_color_token'
    | 'invalid_variant'
    | 'invalid_font'
    | 'invalid_token_value';
  field: string;
  originalValue: unknown;
  fallbackValue: string;
  message: string;
}

export interface LegacyThemeAdaptationResult {
  spec: ThemeSpecV4;
  matchedBuiltInName: string | null;
  preservedName: string;
  warnings: LegacyThemeWarning[];
}

const VALID_THEME_VARIANTS = new Set<ThemeSpecV4['variant']>([
  'hero',
  'editorial',
  'minimal',
  'two-column',
  'data',
  'quote',
  'divider',
]);

const CSS_INJECTION_RE = /[;{}]|<\/style|javascript:|expression\s*\(|@import\b/i;

function slugifyThemeId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `theme-${slug || 'custom'}`;
}

function detectColorMode(bgColor: string, themeName: string): 'light' | 'dark' {
  const rgb = parseCssColorValue(bgColor);
  if (rgb) return isLightRgb(rgb) ? 'light' : 'dark';
  return /ink|midnight|obsidian|swiss neon|dark/i.test(themeName) ? 'dark' : 'light';
}

function defaultMotionForVariant(
  variant: ThemeSpecV4['variant'],
): ThemeMotionV4['profile'] {
  switch (variant) {
    case 'hero':
      return 'keynote-crisp';
    case 'data':
      return 'data-precision';
    case 'quote':
    case 'divider':
      return 'calm-academic';
    case 'minimal':
    case 'two-column':
    case 'editorial':
    default:
      return 'editorial-measured';
  }
}

function safeColorWithWarning(
  rawValue: unknown,
  fallback: string,
  field: string,
  warnings: LegacyThemeWarning[],
): string {
  if (rawValue === undefined || rawValue === null) return fallback;
  if (typeof rawValue !== 'string' || !rawValue.trim()) {
    warnings.push({
      code: 'invalid_token_value',
      field,
      originalValue: rawValue,
      fallbackValue: fallback,
      message: `Legacy token "${field}" was empty or non-string; using fallback "${fallback}".`,
    });
    return fallback;
  }
  const trimmed = rawValue.trim();
  if (CSS_INJECTION_RE.test(trimmed) || !parseCssColorValue(trimmed)) {
    warnings.push({
      code: 'invalid_color_token',
      field,
      originalValue: rawValue,
      fallbackValue: fallback,
      message: `Legacy color token "${field}" ("${trimmed}") could not be parsed; using fallback "${fallback}".`,
    });
    return fallback;
  }
  return trimmed;
}

function safeFontWithWarning(
  rawValue: unknown,
  fallback: string,
  field: string,
  warnings: LegacyThemeWarning[],
): string {
  if (rawValue === undefined || rawValue === null) return fallback;
  if (typeof rawValue !== 'string' || !rawValue.trim() || CSS_INJECTION_RE.test(rawValue)) {
    warnings.push({
      code: 'invalid_font',
      field,
      originalValue: rawValue,
      fallbackValue: fallback,
      message: `Legacy font token "${field}" is invalid or unsafe; using fallback "${fallback}".`,
    });
    return fallback;
  }
  return rawValue.trim().slice(0, 200);
}

/**
 * Adapt any v3 / legacy theme reference or object into `ThemeSpecV4` with
 * structured warnings, preserving existing saved names and built-in R1 themes.
 */
export function adaptLegacyThemeV3(
  rawTheme: unknown,
  options: { fallbackThemeName?: string } = {},
): LegacyThemeAdaptationResult {
  const warnings: LegacyThemeWarning[] = [];
  const defaultBuiltIn = getTheme(options.fallbackThemeName ?? 'R1 Editorial') ?? R1_THEMES[0];

  let obj: Record<string, unknown> = {};
  if (typeof rawTheme === 'string') {
    obj = { name: rawTheme };
  } else if (rawTheme !== undefined && rawTheme !== null) {
    if (typeof rawTheme === 'object' && !Array.isArray(rawTheme)) {
      obj = rawTheme as Record<string, unknown>;
    } else {
      warnings.push({
        code: 'invalid_token_value',
        field: '$',
        originalValue: rawTheme,
        fallbackValue: defaultBuiltIn.name,
        message: 'Legacy theme value is not an object or name string; fell back to default theme.',
      });
    }
  }

  const rawName = typeof obj.name === 'string' ? obj.name.trim() : '';
  const matched = rawName ? findTheme(rawName) : null;
  const base: ThemeDef = matched ?? defaultBuiltIn;

  if (obj.name !== undefined && obj.name !== null && typeof obj.name !== 'string') {
    warnings.push({
      code: 'invalid_token_value',
      field: 'name',
      originalValue: obj.name,
      fallbackValue: base.name,
      message: 'Legacy theme name must be a string; fell back cleanly.',
    });
  } else if (rawName && !matched) {
    warnings.push({
      code: 'unknown_theme_name',
      field: 'name',
      originalValue: rawName,
      fallbackValue: base.name,
      message: `Theme "${rawName}" is not a built-in R1 theme; preserved name with "${base.name}" baseline defaults.`,
    });
  }

  const preservedName = rawName || base.name;

  let variant: ThemeSpecV4['variant'] = base.variant;
  if (obj.variant !== undefined && obj.variant !== null) {
    if (
      typeof obj.variant === 'string' &&
      VALID_THEME_VARIANTS.has(obj.variant as ThemeSpecV4['variant'])
    ) {
      variant = obj.variant as ThemeSpecV4['variant'];
    } else {
      warnings.push({
        code: 'invalid_variant',
        field: 'variant',
        originalValue: obj.variant,
        fallbackValue: base.variant,
        message: `Unknown legacy theme variant "${String(obj.variant)}"; using "${base.variant}".`,
      });
    }
  }

  let rawTokens: Record<string, unknown> = {};
  if (obj.tokens !== undefined && obj.tokens !== null) {
    if (typeof obj.tokens === 'object' && !Array.isArray(obj.tokens)) {
      rawTokens = obj.tokens as Record<string, unknown>;
    } else {
      warnings.push({
        code: 'invalid_token_value',
        field: 'tokens',
        originalValue: obj.tokens,
        fallbackValue: '{}',
        message: 'Legacy theme.tokens must be a plain record; fell back to base palette.',
      });
    }
  }

  const bg = safeColorWithWarning(
    rawTokens.bg,
    base.tokens.bg || base.slideBackground,
    'tokens.bg',
    warnings,
  );
  const surface = safeColorWithWarning(
    rawTokens.surface,
    base.tokens.surface || base.surfaceColor,
    'tokens.surface',
    warnings,
  );
  const bgSecondary = safeColorWithWarning(
    rawTokens.bgSecondary ?? rawTokens.surfaceAlt,
    surface,
    'tokens.bgSecondary',
    warnings,
  );
  const surfaceElevated = safeColorWithWarning(
    rawTokens.surfaceElevated,
    surface,
    'tokens.surfaceElevated',
    warnings,
  );
  const text = safeColorWithWarning(
    rawTokens.text,
    base.tokens.text || base.textColor,
    'tokens.text',
    warnings,
  );
  const muted = safeColorWithWarning(
    rawTokens.muted,
    base.tokens.muted || base.mutedColor,
    'tokens.muted',
    warnings,
  );
  const textSecondary = safeColorWithWarning(
    rawTokens.textSecondary,
    muted,
    'tokens.textSecondary',
    warnings,
  );
  const accent = safeColorWithWarning(
    rawTokens.accent,
    base.tokens.accent || base.accentColor,
    'tokens.accent',
    warnings,
  );
  const accentSecondary = safeColorWithWarning(
    rawTokens.accentSecondary,
    accent,
    'tokens.accentSecondary',
    warnings,
  );
  const line = safeColorWithWarning(
    rawTokens.line,
    base.tokens.line || '#E2E8F0',
    'tokens.line',
    warnings,
  );
  const lineStrong = safeColorWithWarning(
    rawTokens.lineStrong,
    muted,
    'tokens.lineStrong',
    warnings,
  );
  const positive = safeColorWithWarning(rawTokens.positive, '#10B981', 'tokens.positive', warnings);
  const warningColor = safeColorWithWarning(
    rawTokens.warning,
    '#F59E0B',
    'tokens.warning',
    warnings,
  );
  const danger = safeColorWithWarning(rawTokens.danger, '#EF4444', 'tokens.danger', warnings);

  const colorMode = detectColorMode(bg, preservedName);
  const coverBg = safeColorWithWarning(rawTokens.coverBg, bg, 'tokens.coverBg', warnings);
  const dividerBg = safeColorWithWarning(
    rawTokens.dividerBg,
    surface,
    'tokens.dividerBg',
    warnings,
  );
  const closingBg = safeColorWithWarning(rawTokens.closingBg, bg, 'tokens.closingBg', warnings);

  let rawFontPair: Record<string, unknown> = {};
  if (obj.fontPair !== undefined && obj.fontPair !== null) {
    if (typeof obj.fontPair === 'object' && !Array.isArray(obj.fontPair)) {
      rawFontPair = obj.fontPair as Record<string, unknown>;
    } else {
      warnings.push({
        code: 'invalid_font',
        field: 'fontPair',
        originalValue: obj.fontPair,
        fallbackValue: base.fontPair.body,
        message: 'Legacy fontPair must be an object; fell back to base font stack.',
      });
    }
  }

  const displayFont = safeFontWithWarning(
    rawFontPair.display,
    base.fontPair.display,
    'fontPair.display',
    warnings,
  );
  const bodyFont = safeFontWithWarning(
    rawFontPair.body,
    base.fontPair.body,
    'fontPair.body',
    warnings,
  );
  const monoFont = safeFontWithWarning(
    rawFontPair.mono,
    "'Cascadia Code', 'Consolas', ui-monospace, monospace",
    'fontPair.mono',
    warnings,
  );

  const spec = ThemeSpecV4Schema.parse({
    specVersion: THEME_SPEC_V4_VERSION,
    id: slugifyThemeId(preservedName),
    name: preservedName,
    variant,
    colorMode,
    colors: {
      bg,
      bgSecondary,
      surface,
      surfaceElevated,
      text,
      textSecondary,
      muted,
      accent,
      accentSecondary,
      line,
      lineStrong,
      positive,
      warning: warningColor,
      danger,
      chartPalette: [accent, muted, text, '#0E7490', '#B45309', '#6366F1'],
    },
    typography: {
      fontPair: {
        display: displayFont,
        body: bodyFont,
        mono: monoFont,
      },
      scale: {},
      lineHeights: {},
      tracking: {},
      fontAssets: [],
    },
    layout: {
      safeAreaPx: { insetTop: 48, insetRight: 64, insetBottom: 48, insetLeft: 64 },
      columns: 12,
      gutterPx: 24,
      cardRadiusPx: variant === 'minimal' ? 10 : 16,
      cardPaddingPx: 24,
      maxWordsPerSlide: 110,
    },
    backgrounds: {
      defaultBg: bg,
      coverBg,
      dividerBg,
      closingBg,
    },
    motion: {
      runtime: 'waapi-css',
      profile: defaultMotionForVariant(variant),
      defaultEntranceDurationMs: 500,
      defaultStaggerMs: 80,
      defaultEasing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      reducedMotion: 'fade-only',
    },
    transitions: {
      defaultKind: 'fade',
      coverToContentKind: 'dissolve',
      chapterBreakKind: 'slide',
      durationMs: 450,
      fallbackTransitionKind: 'fade',
    },
    identity: {
      motif: variant,
      borderStyle: variant === 'editorial' || variant === 'minimal' ? 'hairline' : 'solid',
      shadowPreset: colorMode === 'dark' ? 'none' : 'subtle',
    },
  });

  return {
    spec,
    matchedBuiltInName: matched ? matched.name : null,
    preservedName,
    warnings,
  };
}

/**
 * Convert a v3 `PresentationTheme` (and optional base theme name) into a valid,
 * normalized `ThemeSpecV4` without losing user token or font overrides.
 */
export function themeV3ToSpecV4(
  v3Theme?: PresentationTheme | null,
  fallbackThemeName = 'R1 Editorial',
): ThemeSpecV4 {
  return adaptLegacyThemeV3(v3Theme, { fallbackThemeName }).spec;
}

/** Return normalized ThemeSpecV4 definitions for all built-in R1 themes in canonical order. */
export function listBuiltInThemeSpecsV4(): ThemeSpecV4[] {
  return R1_THEMES.map((def) =>
    adaptLegacyThemeV3({
      name: def.name,
      variant: def.variant,
      tokens: def.tokens,
      fontPair: def.fontPair,
    }).spec,
  );
}
