// ─── R1 Presentation Studio 4.0: Agent R Theme & Motion Context Bridge ────────
// Single source of truth connecting Agent R (`planPresentationBlueprint`,
// `buildAgentUserPrompt`, `buildShardUserPrompt`, and post-generation IR v4
// enrichment) with Phase 2's Theme Compiler, `generateThemeFrameMarkdown()`, and
// `buildAgentThemeContext()`. Zero duplicated design tokens or theme tables.

import { parseCssColorValue } from '../contrast-guard';
import type { Presentation } from '../schema';
import { findTheme } from '../themes';
import type { PresentationBlueprint } from '../agent/architect';
import { compileThemeV4 } from './theme-compiler';
import {
  buildAgentThemeContext,
  type AgentThemeContextPayload,
} from './theme-frame-generator';
import {
  adaptLegacyThemeV3,
  createDefaultStageConfig,
  FHD_STAGE_HEIGHT,
  FHD_STAGE_WIDTH,
  type CompiledLayoutSpec,
  type CompiledMotionSpec,
  type CompiledThemeSystem,
  type CompiledTypographySpec,
  type DetailedThemeContrastReport,
  type StageConfigV4,
} from './theme-stage';
import type { PresentationIRv4 } from './ir';
import {
  PROFESSIONAL_TRANSITION_IDS,
  type ProfessionalTransitionId,
} from './transition-registry';

// ─── Types ────────────────────────────────────────────────────────────────────

export type ThemeResolutionSource =
  | 'requested'
  | 'ir-v4-inline'
  | 'blueprint-art-direction'
  | 'doc-legacy'
  | 'fallback-default';

export interface ResolveAgentThemeInput {
  requestedThemeName?: string;
  doc?: Presentation | PresentationIRv4 | null;
  blueprint?: PresentationBlueprint;
  stage?: StageConfigV4;
  fallbackThemeName?: string;
}

export interface Studio4AgentContext {
  readonly themeContext: AgentThemeContextPayload;
  readonly compiledTheme: CompiledThemeSystem;
  readonly resolutionSource: ThemeResolutionSource;
  readonly warnings: readonly string[];
  readonly identity: {
    readonly themeId: string;
    readonly themeName: string;
    readonly variant: CompiledThemeSystem['metadata']['variant'];
    readonly colorMode: CompiledThemeSystem['metadata']['colorMode'];
    readonly motif: string;
    readonly borderStyle: CompiledThemeSystem['spec']['identity']['borderStyle'];
    readonly shadowPreset: CompiledThemeSystem['spec']['identity']['shadowPreset'];
    readonly stage: {
      readonly width: number;
      readonly height: number;
      readonly scaleFactor: number;
    };
  };
  readonly designPhilosophy: string;
  readonly colorRestrictions: {
    readonly paletteTokens: Readonly<Record<string, string>>;
    readonly chartPalette: readonly string[];
    readonly rules: readonly string[];
  };
  readonly typographyHierarchy: {
    readonly fontPair: CompiledTypographySpec['fontPair'];
    readonly hierarchy: CompiledTypographySpec['hierarchy'];
  };
  readonly layoutRules: CompiledLayoutSpec;
  readonly motionConstraints: {
    readonly runtime: 'waapi-css';
    readonly profile: CompiledMotionSpec['profile'];
    readonly durationsMs: CompiledMotionSpec['durationsMs'];
    readonly staggerMs: number;
    readonly easings: CompiledMotionSpec['easings'];
    readonly reducedMotion: CompiledMotionSpec['reducedMotion'];
    readonly allowedTransitions: readonly ProfessionalTransitionId[];
    readonly maxIterations: 3;
    readonly maxRotationDeg: 15;
  };
  readonly accessibilityRestrictions: {
    readonly standard: 'WCAG-2.2-AA';
    readonly passed: boolean;
    readonly summary: DetailedThemeContrastReport['summary'];
    readonly failures: readonly string[];
    readonly suggestions: readonly string[];
  };
  readonly antiPatterns: readonly string[];
  readonly frameMarkdown: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isIRv4(doc: Presentation | PresentationIRv4 | null | undefined): doc is PresentationIRv4 {
  return Boolean(doc && (doc as PresentationIRv4).schemaVersion === 4);
}

function resolveStageConfig(
  explicitStage: StageConfigV4 | undefined,
  doc: Presentation | PresentationIRv4 | null | undefined,
): StageConfigV4 {
  if (explicitStage) return explicitStage;
  if (isIRv4(doc) && doc.stage) return doc.stage;
  const w = doc?.settings?.size?.w;
  const h = doc?.settings?.size?.h;
  if (w === FHD_STAGE_WIDTH && h === FHD_STAGE_HEIGHT) {
    return createDefaultStageConfig('fhd-1080p');
  }
  return createDefaultStageConfig('hd-720p');
}

function extractMarkdownSection(markdown: string, heading: string): string {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\n)## ${escaped}\\r?\\n+([\\s\\S]*?)(?=\\r?\\n## |$)`);
  const m = re.exec(markdown);
  return m ? m[1].trim() : '';
}

function extractBullets(sectionText: string): string[] {
  return sectionText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- '))
    .map((l) => l.slice(2).trim())
    .filter(Boolean);
}

function hasExplicitThemeCustomization(doc: Presentation | null | undefined): boolean {
  if (!doc?.theme) return false;
  const tokenCount = Object.keys(doc.theme.tokens ?? {}).length;
  const fontCount = Object.keys(doc.theme.fontPair ?? {}).filter((k) => {
    const val = (doc.theme.fontPair as Record<string, unknown> | undefined)?.[k];
    return typeof val === 'string' && val.trim().length > 0;
  }).length;
  if (tokenCount > 0 || fontCount > 0) return true;
  if (doc.theme.name && doc.theme.name !== 'R1 Editorial') return true;
  return false;
}

// ─── Core Theme Resolution & Context Builder ──────────────────────────────────

/**
 * Resolve the authoritative Studio 4.0 theme for an Agent R request or generated
 * deck, compile it once through `R1ThemeCompiler`, and expose all structured design,
 * typography, layout, motion, contrast, and anti-pattern rules alongside
 * `generateThemeFrameMarkdown()` and `buildAgentThemeContext()`.
 */
export function resolveAndCompileAgentTheme(
  input: ResolveAgentThemeInput = {},
): Studio4AgentContext {
  const fallbackName = findTheme(input.fallbackThemeName)?.name ?? 'R1 Editorial';
  const warnings: string[] = [];
  const stage = resolveStageConfig(input.stage, input.doc);

  let resolutionSource: ThemeResolutionSource = 'fallback-default';
  let spec;

  const rawRequested = input.requestedThemeName?.trim() ?? '';
  const requestedTrimmed = rawRequested.toLowerCase() === 'auto' ? '' : rawRequested;

  if (requestedTrimmed) {
    const adapt = adaptLegacyThemeV3({ name: requestedTrimmed }, { fallbackThemeName: fallbackName });
    for (const w of adapt.warnings) warnings.push(w.message);
    spec = adapt.spec;
    resolutionSource = adapt.matchedBuiltInName ? 'requested' : 'fallback-default';
  } else if (isIRv4(input.doc) && input.doc.theme.inlineSpec) {
    spec = input.doc.theme.inlineSpec;
    resolutionSource = 'ir-v4-inline';
  } else if (
    !hasExplicitThemeCustomization(input.doc as Presentation | null | undefined) &&
    input.blueprint &&
    (input.blueprint.designSystem?.tokens || input.blueprint.themeName)
  ) {
    const adapt = adaptLegacyThemeV3(
      {
        name: input.blueprint.themeName || fallbackName,
        tokens: input.blueprint.designSystem.tokens ?? {},
        fontPair: input.blueprint.designSystem.fontPair ?? {},
      },
      { fallbackThemeName: fallbackName },
    );
    for (const w of adapt.warnings) warnings.push(w.message);
    spec = adapt.spec;

    if (
      Array.isArray(input.blueprint.designSystem.chartPalette) &&
      input.blueprint.designSystem.chartPalette.length > 0
    ) {
      const validPalette = input.blueprint.designSystem.chartPalette.filter(
        (c) => typeof c === 'string' && Boolean(parseCssColorValue(c)),
      );
      if (validPalette.length > 0) {
        spec = {
          ...spec,
          colors: {
            ...spec.colors,
            chartPalette: validPalette.slice(0, 12),
          },
        };
      }
    }
    resolutionSource = 'blueprint-art-direction';
  } else if (
    input.doc &&
    !isIRv4(input.doc) &&
    (input.doc.theme?.name || Object.keys(input.doc.theme?.tokens ?? {}).length > 0)
  ) {
    const adapt = adaptLegacyThemeV3(input.doc.theme, { fallbackThemeName: fallbackName });
    for (const w of adapt.warnings) warnings.push(w.message);
    spec = adapt.spec;
    resolutionSource = adapt.warnings.some((w) => w.code === 'unknown_theme_name')
      ? 'fallback-default'
      : 'doc-legacy';
  } else {
    warnings.push(`No active theme specified; fell back safely to "${fallbackName}".`);
    spec = adaptLegacyThemeV3({ name: fallbackName }, { fallbackThemeName: fallbackName }).spec;
    resolutionSource = 'fallback-default';
  }

  const compiledTheme = compileThemeV4(spec, { stage, includeFontFaces: true });
  const themeContext = buildAgentThemeContext(compiledTheme);

  const philosophy =
    extractMarkdownSection(compiledTheme.frameMarkdown, 'Design Philosophy') ||
    `${compiledTheme.spec.name}: disciplined visual hierarchy and legible surfaces.`;

  const antiPatterns = [
    ...extractBullets(
      extractMarkdownSection(compiledTheme.frameMarkdown, 'Explicit Visual Anti-Patterns'),
    ),
    'Never emit arbitrary AI transition names outside: fade | dissolve | slide | reveal | wipe | zoom.',
    'Never rotate elements beyond +/-15 degrees, emit neon drop-shadows, or emit infinite keyframe loops.',
  ];

  const failures = compiledTheme.contrast.failures.map(
    (f) => `${f.foregroundToken} on ${f.backgroundToken}: ${f.ratio ?? 'n/a'}:1 (< ${f.requiredRatio}:1)`,
  );
  const suggestions = compiledTheme.contrast.suggestions.map((s) => s.rationale);

  const colorRules = [
    'Use CSS variables (`--r1-color-bg`, `--r1-color-surface`, `--r1-color-text`, `--r1-color-muted`, `--r1-color-accent`, `--r1-color-line`) inside scenes and custom components.',
    `Keep normal text >= 4.5:1 and large headings >= 3.0:1 against "${compiledTheme.spec.colors.bg}" and "${compiledTheme.spec.colors.surface}".`,
    `Restrict data series accents to the theme chartPalette (${compiledTheme.spec.colors.chartPalette.slice(0, 6).join(', ')}).`,
  ];

  return {
    themeContext,
    compiledTheme,
    resolutionSource,
    warnings,
    identity: {
      themeId: compiledTheme.metadata.id,
      themeName: compiledTheme.metadata.name,
      variant: compiledTheme.metadata.variant,
      colorMode: compiledTheme.metadata.colorMode,
      motif: compiledTheme.spec.identity.motif ?? compiledTheme.metadata.variant,
      borderStyle: compiledTheme.spec.identity.borderStyle,
      shadowPreset: compiledTheme.spec.identity.shadowPreset,
      stage: { ...themeContext.stage },
    },
    designPhilosophy: philosophy,
    colorRestrictions: {
      paletteTokens: compiledTheme.tokens.colors,
      chartPalette: compiledTheme.spec.colors.chartPalette,
      rules: colorRules,
    },
    typographyHierarchy: {
      fontPair: compiledTheme.typography.fontPair,
      hierarchy: compiledTheme.typography.hierarchy,
    },
    layoutRules: compiledTheme.layout,
    motionConstraints: {
      runtime: 'waapi-css',
      profile: compiledTheme.motion.profile,
      durationsMs: compiledTheme.motion.durationsMs,
      staggerMs: compiledTheme.motion.staggerMs,
      easings: compiledTheme.motion.easings,
      reducedMotion: compiledTheme.motion.reducedMotion,
      allowedTransitions: [...PROFESSIONAL_TRANSITION_IDS],
      maxIterations: 3,
      maxRotationDeg: 15,
    },
    accessibilityRestrictions: {
      standard: 'WCAG-2.2-AA',
      passed: compiledTheme.contrast.passed,
      summary: compiledTheme.contrast.summary,
      failures,
      suggestions,
    },
    antiPatterns,
    frameMarkdown: compiledTheme.frameMarkdown,
    };
}

// ─── Prompt Injection Formatter ───────────────────────────────────────────────

/**
 * Format `Studio4AgentContext` into a bounded prompt section for Agent R.
 * Uses `compact: true` for shard workers to protect tight prompt budgets.
 */
export function renderStudio4PromptContext(
  ctx: Studio4AgentContext,
  options: { compact?: boolean } = {},
): string {
  const m = ctx.motionConstraints;
  const c = ctx.compiledTheme.spec.colors;
  const l = ctx.layoutRules;

  if (options.compact) {
    return [
      `STUDIO 4.0 THEME & MOTION CONTRACT:`,
      `- Identity: ${ctx.identity.themeName} (${ctx.identity.themeId} · ${ctx.identity.variant}/${ctx.identity.colorMode} · ${ctx.identity.stage.width}x${ctx.identity.stage.height})`,
      `- Colors (--r1-color-*): bg=${c.bg}, surface=${c.surface}, text=${c.text}, muted=${c.muted}, accent=${c.accent}, accentSecondary=${c.accentSecondary}, line=${c.line} | chart=${c.chartPalette.slice(0, 5).join(',')}`,
      `- Type & Layout: display=${ctx.typographyHierarchy.fontPair.display} (hero ${ctx.compiledTheme.typography.sizesPx.hero}px / h1 ${ctx.compiledTheme.typography.sizesPx.h1}px), body=${ctx.typographyHierarchy.fontPair.body} (${ctx.compiledTheme.typography.sizesPx.body}px), margins=${l.safeAreaPx.insetLeft}px, maxWords=${l.maxWordsPerSlide}`,
      `- Motion (${m.profile}, runtime=${m.runtime}): entrance=${m.durationsMs.normal}ms, stagger=${m.staggerMs}ms, transition=${m.durationsMs.transition}ms, easing=${m.easings.standard}, reduced=${m.reducedMotion}; transitions=${m.allowedTransitions.join('|')}`,
      `- WCAG 2.2 AA (${ctx.accessibilityRestrictions.passed ? 'PASSED' : 'REVIEW'}): ${ctx.accessibilityRestrictions.failures[0] ?? 'all core text/surface pairs compliant'}. Anti-patterns: no unparameterized neon colors, no rotation >15deg, no infinite loops.`,
    ].join('\n');
  }

  return [
    `STUDIO 4.0 THEME & MOTION CONTRACT (from Theme Compiler & theme/frame.md):`,
    `THEME IDENTITY: ${ctx.identity.themeName} (${ctx.identity.themeId}) | variant=${ctx.identity.variant} | colorMode=${ctx.identity.colorMode} | stage=${ctx.identity.stage.width}x${ctx.identity.stage.height} | border=${ctx.identity.borderStyle} | shadow=${ctx.identity.shadowPreset}`,
    `DESIGN PHILOSOPHY: ${ctx.designPhilosophy}`,
    `COLOR RESTRICTIONS: bg=${c.bg}, surface=${c.surface}, elevated=${c.surfaceElevated}, text=${c.text}, muted=${c.muted}, accent=${c.accent}, secondary=${c.accentSecondary}, line=${c.line}`,
    ...ctx.colorRestrictions.rules.map((r) => `  - ${r}`),
    `TYPOGRAPHY & LAYOUT: display=${ctx.typographyHierarchy.fontPair.display} (${ctx.compiledTheme.typography.sizesPx.hero}px hero, ${ctx.compiledTheme.typography.sizesPx.h1}px h1), body=${ctx.typographyHierarchy.fontPair.body} (${ctx.compiledTheme.typography.sizesPx.body}px), columns=${l.columns}, gutter=${l.gutterPx}px, cardRadius=${l.cardRadiusPx}px, maxWords=${l.maxWordsPerSlide}`,
    `MOTION CONSTRAINTS: runtime=${m.runtime}, profile=${m.profile}, fast=${m.durationsMs.fast}ms, normal=${m.durationsMs.normal}ms, slow=${m.durationsMs.slow}ms, stagger=${m.staggerMs}ms, transition=${m.durationsMs.transition}ms, easing=${m.easings.standard}, reducedMotion=${m.reducedMotion}, allowedTransitions=[${m.allowedTransitions.join(', ')}], maxIterations=${m.maxIterations}, maxRotationDeg=${m.maxRotationDeg}`,
    `ACCESSIBILITY (${ctx.accessibilityRestrictions.standard}): ${ctx.accessibilityRestrictions.passed ? 'PASSED' : `WARNINGS (${ctx.accessibilityRestrictions.failures.join('; ')})`}`,
    `EXPLICIT ANTI-PATTERNS:`,
    ...ctx.antiPatterns.slice(0, 6).map((a) => `  - ${a}`),
  ].join('\n');
}
