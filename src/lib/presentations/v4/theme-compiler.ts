// ─── R1 Presentation Studio 4.0: Theme Compiler & Design Token Engine ─────────
// Implements ThemeCompilerContract from Phase 1: validates ThemeSpecV4 &
// StageConfigV4, normalizes semantic `--r1-*` design tokens scaled to stage
// resolution, emits deterministic CSS + optional `@font-face` + reduced-motion
// rules, audits WCAG 2.2 AA contrast without mutating theme colors, compiles
// Agent R's `theme/frame.md` artifact, and adapts all legacy R1 themes cleanly.

import { parseCssColorValue } from '../contrast-guard';
import { sha256CanonicalJson } from './canonical-json';
import { pickHighestContrastInk, validateThemeContrast } from './theme-contrast';
import { generateThemeFrameMarkdown } from './theme-frame-generator';
import {
  FHD_STAGE_HEIGHT,
  FHD_STAGE_WIDTH,
  PRIMARY_STAGE_HEIGHT,
  PRIMARY_STAGE_WIDTH,
  StageConfigV4Schema,
  ThemeCompilationError,
  ThemeSpecV4Schema,
  adaptLegacyThemeV3,
  createDefaultStageConfig,
  listBuiltInThemeSpecsV4,
  type CompiledDesignTokens,
  type CompiledLayoutSpec,
  type CompiledMotionSpec,
  type CompiledThemeMetadata,
  type CompiledThemeSystem,
  type CompiledTypographyHierarchyEntry,
  type CompiledTypographySpec,
  type DetailedThemeContrastReport,
  type LegacyThemeAdaptationResult,
  type StageConfigV4,
  type StagePresetName,
  type ThemeCompilationErrorItem,
  type ThemeCompilationResult,
  type ThemeCompileOptions,
  type ThemeCompilerContract,
  type ThemeSpecV4,
} from './theme-stage';

export const THEME_COMPILER_VERSION = '4.0.0' as const;

const UNSAFE_CSS_VALUE_RE = /[;{}]|<\/style|javascript:|expression\s*\(|@import\b/i;

function scalePx(basePx: number, scaleFactor: number): number {
  return Math.round(basePx * scaleFactor * 100) / 100;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function inferStagePreset(stage: StageConfigV4): StagePresetName | 'custom' {
  if (stage.width === PRIMARY_STAGE_WIDTH && stage.height === PRIMARY_STAGE_HEIGHT) {
    return 'hd-720p';
  }
  if (stage.width === FHD_STAGE_WIDTH && stage.height === FHD_STAGE_HEIGHT) {
    return 'fhd-1080p';
  }
  return 'custom';
}

function sortRecordKeys<T extends Record<string, string>>(rec: T): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(rec).sort()) {
    out[key] = rec[key];
  }
  return out;
}

function validateSpecValues(spec: ThemeSpecV4): ThemeCompilationErrorItem[] {
  const errors: ThemeCompilationErrorItem[] = [];

  const colorEntries: Array<[string, string]> = [
    ['colors.bg', spec.colors.bg],
    ['colors.bgSecondary', spec.colors.bgSecondary],
    ['colors.surface', spec.colors.surface],
    ['colors.surfaceElevated', spec.colors.surfaceElevated],
    ['colors.text', spec.colors.text],
    ['colors.textSecondary', spec.colors.textSecondary],
    ['colors.muted', spec.colors.muted],
    ['colors.accent', spec.colors.accent],
    ['colors.accentSecondary', spec.colors.accentSecondary],
    ['colors.line', spec.colors.line],
    ['colors.lineStrong', spec.colors.lineStrong],
    ['colors.positive', spec.colors.positive],
    ['colors.warning', spec.colors.warning],
    ['colors.danger', spec.colors.danger],
  ];
  spec.colors.chartPalette.forEach((col, i) => {
    colorEntries.push([`colors.chartPalette[${i}]`, col]);
  });

  for (const [path, val] of colorEntries) {
    if (UNSAFE_CSS_VALUE_RE.test(val)) {
      errors.push({
        code: 'unsafe_css_value',
        path,
        message: `Color value at ${path} contains unsafe CSS syntax.`,
      });
    } else if (!parseCssColorValue(val)) {
      errors.push({
        code: 'invalid_color',
        path,
        message: `Color value "${val}" at ${path} is not a valid CSS color.`,
      });
    }
  }

  const fontEntries: Array<[string, string]> = [
    ['typography.fontPair.display', spec.typography.fontPair.display],
    ['typography.fontPair.body', spec.typography.fontPair.body],
    ['typography.fontPair.mono', spec.typography.fontPair.mono],
  ];
  for (const [path, val] of fontEntries) {
    if (UNSAFE_CSS_VALUE_RE.test(val) || !val.trim()) {
      errors.push({
        code: 'invalid_font_family',
        path,
        message: `Font family stack at ${path} is invalid or unsafe.`,
      });
    }
  }

  const bgEntries: Array<[string, string | undefined]> = [
    ['backgrounds.defaultBg', spec.backgrounds.defaultBg],
    ['backgrounds.coverBg', spec.backgrounds.coverBg],
    ['backgrounds.dividerBg', spec.backgrounds.dividerBg],
    ['backgrounds.closingBg', spec.backgrounds.closingBg],
  ];
  for (const [path, val] of bgEntries) {
    if (val !== undefined && UNSAFE_CSS_VALUE_RE.test(val)) {
      errors.push({
        code: 'unsafe_css_value',
        path,
        message: `Background value at ${path} contains unsafe CSS syntax.`,
      });
    }
  }

  if (UNSAFE_CSS_VALUE_RE.test(spec.motion.defaultEasing)) {
    errors.push({
      code: 'unsafe_css_value',
      path: 'motion.defaultEasing',
      message: 'Easing function contains unsafe CSS syntax.',
    });
  }

  return errors;
}

function buildShadows(
  preset: ThemeSpecV4['identity']['shadowPreset'],
  colorMode: ThemeSpecV4['colorMode'],
): Record<string, string> {
  if (preset === 'none') {
    return {
      '--r1-shadow-none': 'none',
      '--r1-shadow-sm': 'none',
      '--r1-shadow-md': 'none',
      '--r1-shadow-lg': 'none',
      '--r1-shadow-card': 'none',
    };
  }
  const inkAlpha = colorMode === 'dark' ? '0.45' : '0.12';
  const deepAlpha = colorMode === 'dark' ? '0.60' : '0.20';
  if (preset === 'elevated') {
    return {
      '--r1-shadow-none': 'none',
      '--r1-shadow-sm': `0 4px 12px -2px rgba(15, 23, 42, ${inkAlpha})`,
      '--r1-shadow-md': `0 14px 32px -10px rgba(15, 23, 42, ${deepAlpha})`,
      '--r1-shadow-lg': `0 24px 48px -14px rgba(15, 23, 42, ${deepAlpha})`,
      '--r1-shadow-card': `0 14px 32px -10px rgba(15, 23, 42, ${deepAlpha})`,
    };
  }
  return {
    '--r1-shadow-none': 'none',
    '--r1-shadow-sm': `0 2px 6px -1px rgba(15, 23, 42, ${inkAlpha})`,
    '--r1-shadow-md': `0 10px 24px -10px rgba(15, 23, 42, ${inkAlpha})`,
    '--r1-shadow-lg': `0 18px 36px -14px rgba(15, 23, 42, ${deepAlpha})`,
    '--r1-shadow-card': `0 10px 24px -10px rgba(15, 23, 42, ${inkAlpha})`,
  };
}

function buildFontFaceRules(
  spec: ThemeSpecV4,
  options: ThemeCompileOptions,
): { css: string; count: number } {
  if (!options.includeFontFaces || spec.typography.fontAssets.length === 0) {
    return { css: '', count: 0 };
  }
  const prefix = (options.assetPathPrefix ?? 'assets/fonts').replace(/\/+$/, '');
  const rules: string[] = [];
  for (const fa of spec.typography.fontAssets) {
    if (!fa.embeddable || UNSAFE_CSS_VALUE_RE.test(fa.family)) continue;
    const resolvedUrl = fa.assetId
      ? options.resolveFontUrl?.(fa.assetId, fa) ?? `${prefix}/${fa.assetId}.woff2`
      : null;
    if (!resolvedUrl || UNSAFE_CSS_VALUE_RE.test(resolvedUrl)) continue;
    const safeFamily = fa.family.replace(/"/g, '\\"');
    const safeUrl = resolvedUrl.replace(/"/g, '\\"');
    rules.push(
      `@font-face {\n  font-family: "${safeFamily}";\n  src: url("${safeUrl}") format("woff2");\n  font-weight: ${String(fa.weight)};\n  font-style: ${fa.style};\n  font-display: swap;\n}`,
    );
  }
  return { css: rules.join('\n'), count: rules.length };
}

function buildReducedMotionBlock(spec: ThemeSpecV4): string {
  const mode = spec.motion.reducedMotion;
  if (mode === 'static') {
    return `@media (prefers-reduced-motion: reduce) {\n  :root, .r1-stage {\n    --r1-motion-duration-fast: 0ms;\n    --r1-motion-duration-normal: 0ms;\n    --r1-motion-duration-slow: 0ms;\n    --r1-motion-stagger: 0ms;\n    --r1-motion-transition-duration: 0ms;\n  }\n  .r1-stage * {\n    animation: none !important;\n    transition: none !important;\n  }\n}`;
  }
  if (mode === 'instant') {
    return `@media (prefers-reduced-motion: reduce) {\n  :root, .r1-stage {\n    --r1-motion-duration-fast: 0ms;\n    --r1-motion-duration-normal: 0ms;\n    --r1-motion-duration-slow: 0ms;\n    --r1-motion-stagger: 0ms;\n    --r1-motion-transition-duration: 0ms;\n  }\n  .r1-stage [data-r1-animated] {\n    animation-duration: 0.01ms !important;\n    transition-duration: 0.01ms !important;\n  }\n}`;
  }
  return `@media (prefers-reduced-motion: reduce) {\n  :root, .r1-stage {\n    --r1-motion-duration-fast: 120ms;\n    --r1-motion-duration-normal: 160ms;\n    --r1-motion-duration-slow: 180ms;\n    --r1-motion-stagger: 0ms;\n    --r1-motion-transition-duration: 150ms;\n  }\n  .r1-stage [data-r1-animated] {\n    transform: none !important;\n    clip-path: none !important;\n  }\n}`;
}

export class R1ThemeCompiler implements ThemeCompilerContract {
  readonly contractVersion = THEME_COMPILER_VERSION;

  validateContrast(spec: ThemeSpecV4): DetailedThemeContrastReport {
    const parsed = ThemeSpecV4Schema.parse(spec);
    return validateThemeContrast(parsed);
  }

  compileSafe(
    rawSpec: unknown,
    options: Partial<ThemeCompileOptions> = {},
  ): ThemeCompilationResult {
    const errors: ThemeCompilationErrorItem[] = [];

    const specParsed = ThemeSpecV4Schema.safeParse(rawSpec);
    if (!specParsed.success) {
      for (const issue of specParsed.error.issues) {
        errors.push({
          code: 'invalid_theme_spec',
          path: issue.path.join('.') || '$',
          message: issue.message,
        });
      }
      return { ok: false, errors };
    }

    const stageInput = options.stage ?? createDefaultStageConfig('hd-720p');
    const stageParsed = StageConfigV4Schema.safeParse(stageInput);
    if (!stageParsed.success) {
      for (const issue of stageParsed.error.issues) {
        errors.push({
          code: 'invalid_stage_config',
          path: `stage.${issue.path.join('.')}`,
          message: issue.message,
        });
      }
      return { ok: false, errors };
    }

    const spec = specParsed.data;
    const stage = stageParsed.data;
    const valueErrors = validateSpecValues(spec);
    if (valueErrors.length > 0) {
      return { ok: false, errors: valueErrors };
    }

    const scaleFactor = round2(stage.width / PRIMARY_STAGE_WIDTH);
    const resolvedOptions: ThemeCompileOptions = {
      stage,
      includeFontFaces: options.includeFontFaces ?? true,
      assetPathPrefix: options.assetPathPrefix,
      resolveFontUrl: options.resolveFontUrl,
    };

    const contrast = validateThemeContrast(spec);
    const onPrimary = pickHighestContrastInk(spec.colors.accent);

    // Build Token Categories
    const colorTokens: Record<string, string> = {
      '--r1-color-primary': spec.colors.accent,
      '--r1-color-secondary': spec.colors.accentSecondary,
      '--r1-color-on-primary': onPrimary,
      '--r1-color-bg': spec.colors.bg,
      '--r1-color-bg-secondary': spec.colors.bgSecondary,
      '--r1-color-bg-cover': spec.backgrounds.coverBg ?? spec.backgrounds.defaultBg,
      '--r1-color-bg-divider': spec.backgrounds.dividerBg ?? spec.colors.surface,
      '--r1-color-bg-closing': spec.backgrounds.closingBg ?? spec.backgrounds.defaultBg,
      '--r1-color-surface': spec.colors.surface,
      '--r1-color-surface-elevated': spec.colors.surfaceElevated,
      '--r1-color-text': spec.colors.text,
      '--r1-color-text-secondary': spec.colors.textSecondary,
      '--r1-color-muted': spec.colors.muted,
      '--r1-color-border': spec.colors.line,
      '--r1-color-border-strong': spec.colors.lineStrong,
      '--r1-color-accent': spec.colors.accent,
      '--r1-color-accent-secondary': spec.colors.accentSecondary,
      '--r1-color-success': spec.colors.positive,
      '--r1-color-warning': spec.colors.warning,
      '--r1-color-error': spec.colors.danger,
    };
    spec.colors.chartPalette.forEach((hex, idx) => {
      colorTokens[`--r1-color-chart-${idx + 1}`] = hex;
    });

    const typographyTokens: Record<string, string> = {
      '--r1-font-display': spec.typography.fontPair.display,
      '--r1-font-heading': spec.typography.fontPair.display,
      '--r1-font-body': spec.typography.fontPair.body,
      '--r1-font-mono': spec.typography.fontPair.mono,
      '--r1-font-weight-regular': '400',
      '--r1-font-weight-medium': '500',
      '--r1-font-weight-semibold': '600',
      '--r1-font-weight-bold': '700',
      '--r1-font-line-height-display': String(spec.typography.lineHeights.display),
      '--r1-font-line-height-heading': String(round2(spec.typography.lineHeights.display + 0.06)),
      '--r1-font-line-height-body': String(spec.typography.lineHeights.body),
      '--r1-font-tracking-display': spec.typography.tracking.display,
      '--r1-font-tracking-body': '0em',
      '--r1-font-tracking-eyebrow': spec.typography.tracking.eyebrow,
    };

    const sizesPx = {
      hero: scalePx(spec.typography.scale.heroPx, scaleFactor),
      h1: scalePx(spec.typography.scale.h1Px, scaleFactor),
      h2: scalePx(spec.typography.scale.h2Px, scaleFactor),
      h3: scalePx(spec.typography.scale.h3Px, scaleFactor),
      body: scalePx(spec.typography.scale.bodyPx, scaleFactor),
      caption: scalePx(spec.typography.scale.captionPx, scaleFactor),
      eyebrow: scalePx(spec.typography.scale.eyebrowPx, scaleFactor),
      stat: scalePx(spec.typography.scale.statPx, scaleFactor),
    };

    const sizeTokens: Record<string, string> = {
      '--r1-size-hero': `${sizesPx.hero}px`,
      '--r1-size-h1': `${sizesPx.h1}px`,
      '--r1-size-h2': `${sizesPx.h2}px`,
      '--r1-size-h3': `${sizesPx.h3}px`,
      '--r1-size-body': `${sizesPx.body}px`,
      '--r1-size-caption': `${sizesPx.caption}px`,
      '--r1-size-eyebrow': `${sizesPx.eyebrow}px`,
      '--r1-size-stat': `${sizesPx.stat}px`,
    };

    const safeAreaScaled = {
      insetTop: scalePx(spec.layout.safeAreaPx.insetTop, scaleFactor),
      insetRight: scalePx(spec.layout.safeAreaPx.insetRight, scaleFactor),
      insetBottom: scalePx(spec.layout.safeAreaPx.insetBottom, scaleFactor),
      insetLeft: scalePx(spec.layout.safeAreaPx.insetLeft, scaleFactor),
    };
    const gutterScaled = scalePx(spec.layout.gutterPx, scaleFactor);
    const cardPaddingScaled = scalePx(spec.layout.cardPaddingPx, scaleFactor);
    const contentMaxWidthPx = round2(
      stage.width - safeAreaScaled.insetLeft - safeAreaScaled.insetRight,
    );
    const measureMaxWidthPx = Math.min(contentMaxWidthPx, scalePx(760, scaleFactor));

    const spacingTokens: Record<string, string> = {
      '--r1-spacing-xs': `${scalePx(4, scaleFactor)}px`,
      '--r1-spacing-sm': `${scalePx(8, scaleFactor)}px`,
      '--r1-spacing-md': `${scalePx(16, scaleFactor)}px`,
      '--r1-spacing-lg': `${scalePx(24, scaleFactor)}px`,
      '--r1-spacing-xl': `${scalePx(32, scaleFactor)}px`,
      '--r1-spacing-2xl': `${scalePx(48, scaleFactor)}px`,
      '--r1-spacing-3xl': `${scalePx(64, scaleFactor)}px`,
      '--r1-spacing-gutter': `${gutterScaled}px`,
      '--r1-spacing-card-padding': `${cardPaddingScaled}px`,
      '--r1-spacing-safe-top': `${safeAreaScaled.insetTop}px`,
      '--r1-spacing-safe-right': `${safeAreaScaled.insetRight}px`,
      '--r1-spacing-safe-bottom': `${safeAreaScaled.insetBottom}px`,
      '--r1-spacing-safe-left': `${safeAreaScaled.insetLeft}px`,
    };

    const borderWidthPx =
      spec.identity.borderStyle === 'none'
        ? 0
        : spec.identity.borderStyle === 'solid'
          ? 2
          : 1;

    const layoutTokens: Record<string, string> = {
      '--r1-stage-width': `${stage.width}px`,
      '--r1-stage-height': `${stage.height}px`,
      '--r1-stage-scale-factor': String(scaleFactor),
      '--r1-layout-columns': String(spec.layout.columns),
      '--r1-layout-content-max-width': `${contentMaxWidthPx}px`,
      '--r1-layout-measure-max-width': `${measureMaxWidthPx}px`,
      '--r1-layout-border-width': `${borderWidthPx}px`,
      '--r1-layout-max-words-per-slide': String(spec.layout.maxWordsPerSlide),
    };

    const cardRadiusScaled = scalePx(spec.layout.cardRadiusPx, scaleFactor);
    const radiusTokens: Record<string, string> = {
      '--r1-radius-none': '0px',
      '--r1-radius-sm': `${scalePx(6, scaleFactor)}px`,
      '--r1-radius-md': `${cardRadiusScaled}px`,
      '--r1-radius-lg': `${scalePx(Math.round(spec.layout.cardRadiusPx * 1.4), scaleFactor)}px`,
      '--r1-radius-xl': `${scalePx(Math.round(spec.layout.cardRadiusPx * 1.8), scaleFactor)}px`,
      '--r1-radius-pill': '999px',
    };

    const shadowTokens = buildShadows(spec.identity.shadowPreset, spec.colorMode);

    const fastMs = Math.max(120, Math.round(spec.motion.defaultEntranceDurationMs * 0.5));
    const normalMs = spec.motion.defaultEntranceDurationMs;
    const slowMs = Math.min(2000, Math.round(spec.motion.defaultEntranceDurationMs * 1.5));

    const motionTokens: Record<string, string> = {
      '--r1-motion-runtime': spec.motion.runtime,
      '--r1-motion-profile': spec.motion.profile,
      '--r1-motion-duration-fast': `${fastMs}ms`,
      '--r1-motion-duration-normal': `${normalMs}ms`,
      '--r1-motion-duration-slow': `${slowMs}ms`,
      '--r1-motion-stagger': `${spec.motion.defaultStaggerMs}ms`,
      '--r1-motion-easing-standard': spec.motion.defaultEasing,
      '--r1-motion-easing-enter': spec.motion.defaultEasing,
      '--r1-motion-easing-exit': 'cubic-bezier(0.4, 0, 1, 1)',
      '--r1-motion-transition-default': spec.transitions.defaultKind,
      '--r1-motion-transition-cover': spec.transitions.coverToContentKind,
      '--r1-motion-transition-chapter': spec.transitions.chapterBreakKind,
      '--r1-motion-transition-fallback': spec.transitions.fallbackTransitionKind,
      '--r1-motion-transition-duration': `${spec.transitions.durationMs}ms`,
      '--r1-motion-reduced-strategy': spec.motion.reducedMotion,
    };

    // Preserve 100% compatibility with existing R1 Stage & Diagram CSS consumers
    const legacyAliasTokens: Record<string, string> = {
      '--r1-bg': spec.colors.bg,
      '--r1-surface': spec.colors.surface,
      '--r1-text': spec.colors.text,
      '--r1-muted': spec.colors.muted,
      '--r1-accent': spec.colors.accent,
      '--r1-line': spec.colors.line,
      '--r1-stage-ink': spec.colors.text,
      '--r1-diagram-accent': spec.colors.accent,
      '--r1-diagram-muted': spec.colors.muted,
      '--r1-diagram-surface': spec.colors.surface,
      '--r1-diagram-text': spec.colors.text,
      '--r1-diagram-line': spec.colors.line,
    };

    const tokens: CompiledDesignTokens = {
      colors: sortRecordKeys(colorTokens),
      typography: sortRecordKeys(typographyTokens),
      sizes: sortRecordKeys(sizeTokens),
      spacing: sortRecordKeys(spacingTokens),
      layout: sortRecordKeys(layoutTokens),
      radii: sortRecordKeys(radiusTokens),
      shadows: sortRecordKeys(shadowTokens),
      motion: sortRecordKeys(motionTokens),
      legacyAliases: sortRecordKeys(legacyAliasTokens),
    };

    const cssCustomProperties = sortRecordKeys({
      ...tokens.colors,
      ...tokens.typography,
      ...tokens.sizes,
      ...tokens.spacing,
      ...tokens.layout,
      ...tokens.radii,
      ...tokens.shadows,
      ...tokens.motion,
      ...tokens.legacyAliases,
    });

    const hierarchy: CompiledTypographyHierarchyEntry[] = [
      {
        role: 'hero',
        fontFamily: spec.typography.fontPair.display,
        fontSizePx: sizesPx.hero,
        fontWeight: 700,
        lineHeight: spec.typography.lineHeights.display,
        letterSpacing: spec.typography.tracking.display,
      },
      {
        role: 'h1',
        fontFamily: spec.typography.fontPair.display,
        fontSizePx: sizesPx.h1,
        fontWeight: 700,
        lineHeight: round2(spec.typography.lineHeights.display + 0.04),
        letterSpacing: spec.typography.tracking.display,
      },
      {
        role: 'h2',
        fontFamily: spec.typography.fontPair.display,
        fontSizePx: sizesPx.h2,
        fontWeight: 600,
        lineHeight: round2(spec.typography.lineHeights.display + 0.08),
        letterSpacing: '-0.01em',
      },
      {
        role: 'h3',
        fontFamily: spec.typography.fontPair.display,
        fontSizePx: sizesPx.h3,
        fontWeight: 600,
        lineHeight: 1.25,
        letterSpacing: '0em',
      },
      {
        role: 'body',
        fontFamily: spec.typography.fontPair.body,
        fontSizePx: sizesPx.body,
        fontWeight: 400,
        lineHeight: spec.typography.lineHeights.body,
        letterSpacing: '0em',
      },
      {
        role: 'caption',
        fontFamily: spec.typography.fontPair.body,
        fontSizePx: sizesPx.caption,
        fontWeight: 500,
        lineHeight: 1.35,
        letterSpacing: '0.01em',
      },
      {
        role: 'eyebrow',
        fontFamily: spec.typography.fontPair.body,
        fontSizePx: sizesPx.eyebrow,
        fontWeight: 700,
        lineHeight: 1.2,
        letterSpacing: spec.typography.tracking.eyebrow,
      },
      {
        role: 'stat',
        fontFamily: spec.typography.fontPair.display,
        fontSizePx: sizesPx.stat,
        fontWeight: 700,
        lineHeight: 1.1,
        letterSpacing: spec.typography.tracking.display,
      },
    ];

    const compiledTypography: CompiledTypographySpec = {
      fontPair: { ...spec.typography.fontPair },
      weights: { regular: 400, medium: 500, semibold: 600, bold: 700 },
      sizesPx,
      lineHeights: { ...spec.typography.lineHeights },
      tracking: { ...spec.typography.tracking },
      hierarchy,
    };

    const compiledLayout: CompiledLayoutSpec = {
      stageWidth: stage.width,
      stageHeight: stage.height,
      scaleFactor,
      columns: spec.layout.columns,
      gutterPx: gutterScaled,
      safeAreaPx: safeAreaScaled,
      contentMaxWidthPx,
      measureMaxWidthPx,
      cardRadiusPx: cardRadiusScaled,
      cardPaddingPx: cardPaddingScaled,
      borderWidthPx,
      maxWordsPerSlide: spec.layout.maxWordsPerSlide,
    };

    const compiledMotion: CompiledMotionSpec = {
      runtime: 'waapi-css',
      profile: spec.motion.profile,
      durationsMs: {
        fast: fastMs,
        normal: normalMs,
        slow: slowMs,
        transition: spec.transitions.durationMs,
      },
      staggerMs: spec.motion.defaultStaggerMs,
      easings: {
        standard: spec.motion.defaultEasing,
        enter: spec.motion.defaultEasing,
        exit: 'cubic-bezier(0.4, 0, 1, 1)',
      },
      transitions: { ...spec.transitions },
      reducedMotion: spec.motion.reducedMotion,
    };

    const fontFaces = buildFontFaceRules(spec, resolvedOptions);
    const varLines = Object.entries(cssCustomProperties)
      .map(([k, v]) => `  ${k}: ${v};`)
      .join('\n');

    const rootCssBlock = `:root, .r1-stage {\n${varLines}\n}`;
    const utilityCssBlock = [
      `.r1-stage {`,
      `  background: var(--r1-color-bg);`,
      `  color: var(--r1-color-text);`,
      `  font-family: var(--r1-font-body);`,
      `  font-size: var(--r1-size-body);`,
      `  line-height: var(--r1-font-line-height-body);`,
      `}`,
      `.r1-stage .r1-card, .r1-stage .r1-bento-card, .r1-stage .r1-kpi-card {`,
      `  background: var(--r1-color-surface);`,
      `  border: var(--r1-layout-border-width) solid var(--r1-color-border);`,
      `  border-radius: var(--r1-radius-md);`,
      `  padding: var(--r1-spacing-card-padding);`,
      `  box-shadow: var(--r1-shadow-card);`,
      `}`,
    ].join('\n');
    const reducedBlock = buildReducedMotionBlock(spec);

    const stylesheetText = [fontFaces.css, rootCssBlock, utilityCssBlock, reducedBlock]
      .filter((s) => s.length > 0)
      .join('\n\n');

    const contentHash = sha256CanonicalJson({
      spec,
      stage,
      cssCustomProperties,
      stylesheetText,
      compilerVersion: THEME_COMPILER_VERSION,
    });

    const metadata: CompiledThemeMetadata = {
      id: spec.id,
      name: spec.name,
      variant: spec.variant,
      colorMode: spec.colorMode,
      specVersion: spec.specVersion,
      compilerVersion: THEME_COMPILER_VERSION,
      stagePreset: inferStagePreset(stage),
      stageWidth: stage.width,
      stageHeight: stage.height,
      contentHash,
    };

    const frameMarkdown = generateThemeFrameMarkdown({
      spec,
      metadata,
      tokens,
      typography: compiledTypography,
      layout: compiledLayout,
      motion: compiledMotion,
      contrast,
    });

    const artifacts: CompiledThemeSystem = {
      spec,
      metadata,
      tokens,
      typography: compiledTypography,
      layout: compiledLayout,
      motion: compiledMotion,
      contrast,
      cssCustomProperties,
      stylesheetText,
      fontFaceRuleCount: fontFaces.count,
      frameMarkdown,
      agentPromptBrief: frameMarkdown,
      contentHash,
    };

    return { ok: true, artifacts };
  }

  compile(spec: ThemeSpecV4, options: ThemeCompileOptions): CompiledThemeSystem {
    const result = this.compileSafe(spec, options);
    if (!result.ok) {
      throw new ThemeCompilationError(result.errors);
    }
    return result.artifacts;
  }
}

export const defaultThemeCompiler = new R1ThemeCompiler();

export function compileThemeV4(
  spec: ThemeSpecV4,
  options: Partial<ThemeCompileOptions> = {},
): CompiledThemeSystem {
  const merged: ThemeCompileOptions = {
    stage: options.stage ?? createDefaultStageConfig('hd-720p'),
    includeFontFaces: options.includeFontFaces ?? true,
    assetPathPrefix: options.assetPathPrefix,
    resolveFontUrl: options.resolveFontUrl,
  };
  return defaultThemeCompiler.compile(spec, merged);
}

export function compileThemeV4Safe(
  rawSpec: unknown,
  options: Partial<ThemeCompileOptions> = {},
): ThemeCompilationResult {
  return defaultThemeCompiler.compileSafe(rawSpec, options);
}

export interface LegacyThemeCompileResult {
  adaptation: LegacyThemeAdaptationResult;
  compiled: CompiledThemeSystem;
}

export function compileLegacyThemeV3(
  rawTheme: unknown,
  options: Partial<ThemeCompileOptions> & { fallbackThemeName?: string } = {},
): LegacyThemeCompileResult {
  const adaptation = adaptLegacyThemeV3(rawTheme, {
    fallbackThemeName: options.fallbackThemeName,
  });
  const compiled = compileThemeV4(adaptation.spec, options);
  return { adaptation, compiled };
}

export function compileAllBuiltInThemes(
  options: Partial<ThemeCompileOptions> = {},
): CompiledThemeSystem[] {
  return listBuiltInThemeSpecsV4().map((spec) => compileThemeV4(spec, options));
}
