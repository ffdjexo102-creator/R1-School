// ─── R1 Presentation Studio 4.0: Agent R Theme Brief Generator (theme/frame.md) ───
// Deterministically compiles a ThemeSpecV4 + token system + WCAG 2.2 AA audit
// into a structured `theme/frame.md` artifact and typed AgentR context payload.

import type {
  CompiledDesignTokens,
  CompiledLayoutSpec,
  CompiledMotionSpec,
  CompiledThemeMetadata,
  CompiledThemeSystem,
  CompiledTypographySpec,
  DetailedThemeContrastReport,
  ThemeSpecV4,
} from './theme-stage';

export interface GenerateFrameMarkdownInput {
  spec: ThemeSpecV4;
  metadata: CompiledThemeMetadata;
  tokens: CompiledDesignTokens;
  typography: CompiledTypographySpec;
  layout: CompiledLayoutSpec;
  motion: CompiledMotionSpec;
  contrast: DetailedThemeContrastReport;
}

const VARIANT_PHILOSOPHY: Record<ThemeSpecV4['variant'], string> = {
  editorial:
    'Magazine-grade editorial calm: generous negative space, crisp typographic contrast between serif display titles and geometric sans body copy, and restrained hairline dividers.',
  hero:
    'Keynote visual authority: bold focal anchors, dramatic scale separation between headline and supporting thesis, and disciplined luminescence against deep canvas surfaces.',
  minimal:
    'Architectural clarity: stripped-back grid alignment, flat clean surfaces, micro-bordered containers, and zero ornamental clutter so data and ideas carry all visual weight.',
  'two-column':
    'Dialectic balance: crisp asymmetric two-zone comparisons and thesis-evidence pairings separated by consistent gutters rather than heavy stacked boxes.',
  data:
    'Quantitative instrument precision: high-legibility tabular numbers, restrained neutral chrome behind vivid semantic chart series, and clear annotation hierarchy.',
  quote:
    'Rhetorical emphasis: oversized display statements framed with structural hairlines, deliberate vertical breathing room, and compact attribution rails.',
  divider:
    'Pacing punctuation: monumental section breaks combining large index numerals, tonal surface shifts, and concise chapter thesis statements.',
};

function renderColorUsageSection(spec: ThemeSpecV4, tokens: CompiledDesignTokens): string {
  const c = spec.colors;
  const onPrimary = tokens.colors['--r1-color-on-primary'] ?? '#FFFFFF';
  const rows = [
    ['Canvas Background', '`--r1-color-bg`', `\`${c.bg}\``, 'Default slide ground'],
    ['Secondary Background', '`--r1-color-bg-secondary`', `\`${c.bgSecondary}\``, 'Band highlights & alternate sections'],
    ['Card Surface', '`--r1-color-surface`', `\`${c.surface}\``, 'Cards, callouts, diagram containers'],
    ['Elevated Surface', '`--r1-color-surface-elevated`', `\`${c.surfaceElevated}\``, 'Highlighted comparison column or KPI anchor'],
    ['Primary Ink', '`--r1-color-text`', `\`${c.text}\``, 'Headlines & primary reading copy'],
    ['Secondary Ink', '`--r1-color-text-secondary`', `\`${c.textSecondary}\``, 'Subheadings & supporting lead paragraphs'],
    ['Muted Ink', '`--r1-color-muted`', `\`${c.muted}\``, 'Captions, axis labels, citations, footers'],
    ['Primary Accent', '`--r1-color-accent` / `--r1-color-primary`', `\`${c.accent}\``, 'Eyebrows, primary callouts, lead chart series'],
    ['Secondary Accent', '`--r1-color-accent-secondary` / `--r1-color-secondary`', `\`${c.accentSecondary}\``, 'Secondary emphasis & comparison series'],
    ['On-Primary Ink', '`--r1-color-on-primary`', `\`${onPrimary}\``, 'Text inside solid accent badges/pills'],
    ['Hairline Border', '`--r1-color-border`', `\`${c.line}\``, 'Dividers, subtle container rules'],
    ['Strong Border', '`--r1-color-border-strong`', `\`${c.lineStrong}\``, 'Focused rings, emphasized borders, axes'],
    ['Semantic Status', '`--r1-color-success` / `warning` / `error`', `\`${c.positive}\` / \`${c.warning}\` / \`${c.danger}\``, 'Positive deltas, cautions, risk callouts'],
  ];

  const lines = [
    '## Color Usage',
    '',
    'Always bind slide CSS to semantic `--r1-color-*` variables rather than hardcoding raw hex colors in HTML scenes.',
    '',
    '| Role | CSS Custom Property | Resolved Value | Approved Usage |',
    '|---|---|---|---|',
    ...rows.map((r) => `| ${r[0]} | ${r[1]} | ${r[2]} | ${r[3]} |`),
    '',
    `- **Data Series Palette (\`--r1-color-chart-1..${c.chartPalette.length}\`):** ${c.chartPalette.map((hex, i) => `\`chart-${i + 1}: ${hex}\``).join(', ')}.`,
    `- **Role Backgrounds:** default=\`${spec.backgrounds.defaultBg}\`, cover=\`${spec.backgrounds.coverBg ?? spec.backgrounds.defaultBg}\`, divider=\`${spec.backgrounds.dividerBg ?? spec.colors.surface}\`, closing=\`${spec.backgrounds.closingBg ?? spec.backgrounds.defaultBg}\`.`,
  ];
  return lines.join('\n');
}

function renderTypographySection(typography: CompiledTypographySpec): string {
  const lines = [
    '## Typography Hierarchy',
    '',
    '- **Display Font Stack (`--r1-font-display`):** ' + `\`${typography.fontPair.display}\``,
    '- **Body Font Stack (`--r1-font-body`):** ' + `\`${typography.fontPair.body}\``,
    '- **Monospace Font Stack (`--r1-font-mono`):** ' + `\`${typography.fontPair.mono}\``,
    '',
    '| Role | CSS Size Token | Size (px) | Weight | Line Height | Tracking |',
    '|---|---|---|---|---|---|',
    ...typography.hierarchy.map(
      (entry) =>
        `| ${entry.role} | \`--r1-size-${entry.role}\` | ${entry.fontSizePx}px | ${entry.fontWeight} | ${entry.lineHeight} | \`${entry.letterSpacing}\` |`,
    ),
  ];
  return lines.join('\n');
}

function renderAccessibilitySection(contrast: DetailedThemeContrastReport): string {
  const lines = [
    '## Accessibility Restrictions',
    '',
    `- **Target Standard:** WCAG 2.2 AA (>= 4.5:1 normal text, >= 3.0:1 large text & UI components).`,
    `- **Overall Theme Gate:** ${contrast.passed ? 'PASSED' : 'FAILED — review required before publishing'}.`,
    `- **Measured Ratios:** primary text/bg=${contrast.textOnBgRatio !== null ? `${contrast.textOnBgRatio}:1` : 'n/a'}, primary text/surface=${contrast.textOnSurfaceRatio !== null ? `${contrast.textOnSurfaceRatio}:1` : 'n/a'} (${contrast.summary.passed}/${contrast.summary.total} checks passed).`,
  ];

  if (contrast.failures.length > 0) {
    lines.push('', '### Contrast Failures & Warnings');
    for (const f of contrast.failures) {
      lines.push(
        `- **[${f.severity.toUpperCase()}] \`${f.id}\`:** ${f.foregroundToken} (\`${f.foregroundColor}\`) on ${f.backgroundToken} (\`${f.backgroundColor}\`) -> ${f.ratio !== null ? `${f.ratio}:1` : 'unparseable'} (target ${f.requiredRatio}:1).`,
      );
    }
  }

  if (contrast.suggestions.length > 0) {
    lines.push('', '### Suggested Non-Destructive Corrections');
    for (const s of contrast.suggestions) {
      lines.push(`- ${s.rationale}`);
    }
  }

  lines.push(
    '',
    '- Never lower body text opacity below `1` or substitute `--r1-color-muted` on top of shaded image overlays without an opaque scrim.',
  );
  return lines.join('\n');
}

function renderAntiPatterns(spec: ThemeSpecV4, layout: CompiledLayoutSpec): string {
  const items = [
    `Never embed unparameterized hex colors in authored slide scenes when a semantic \`--r1-color-*\` variable exists.`,
    `Never exceed ${layout.maxWordsPerSlide} words on standard content slides or place multi-paragraph prose walls inside cards.`,
    `Never repeat the exact same spatial blueprint or focal weight across adjacent slides.`,
    `Never animate with infinite loops (\`repeat: -1\` / \`animation-iteration-count: infinite\`) or bounce/elastic gimmicks.`,
  ];

  if (spec.identity.shadowPreset === 'none') {
    items.push(
      `Do NOT add heavy drop shadows: this ${spec.colorMode} theme relies on \`borderStyle: ${spec.identity.borderStyle}\` and luminance step separation instead of blur shadows.`,
    );
  }
  if (spec.colorMode === 'dark') {
    items.push(
      `Do NOT place dark \`#000\`/\`#111\` ink or harsh \`#FFFFFF\` full-bleed white boxes onto \`${spec.colors.bg}\` canvases; respect the tonal dark surface ramp.`,
    );
  } else {
    items.push(
      `Do NOT use neon-saturated rainbow gradients behind body prose on light \`${spec.colors.bg}\` surfaces.`,
    );
  }
  if (spec.motion.reducedMotion === 'static') {
    items.push(
      `Do NOT rely solely on animation end-states to hide essential text; all content must be legible with motion disabled.`,
    );
  }

  return ['## Explicit Visual Anti-Patterns', '', ...items.map((x) => `- ${x}`)].join('\n');
}

/**
 * Deterministically generate Agent R's `theme/frame.md` specification markdown.
 */
export function generateThemeFrameMarkdown(input: GenerateFrameMarkdownInput): string {
  const { spec, metadata, tokens, typography, layout, motion, contrast } = input;
  const philosophy = VARIANT_PHILOSOPHY[spec.variant];

  const frontmatter = [
    '---',
    `themeId: ${metadata.id}`,
    `name: ${JSON.stringify(metadata.name)}`,
    `specVersion: ${metadata.specVersion}`,
    `compilerVersion: ${metadata.compilerVersion}`,
    `variant: ${metadata.variant}`,
    `colorMode: ${metadata.colorMode}`,
    `stage: "${layout.stageWidth}x${layout.stageHeight}"`,
    `motionRuntime: ${motion.runtime}`,
    `motionProfile: ${motion.profile}`,
    `wcagAaPassed: ${String(contrast.passed)}`,
    `contentHash: ${metadata.contentHash}`,
    '---',
  ].join('\n');

  const identitySection = [
    '## Theme Identity',
    '',
    `- **Theme Name:** ${spec.name} (\`${spec.id}\`)`,
    `- **Archetype / Variant:** \`${spec.variant}\` (${spec.colorMode} polarity)`,
    `- **Ornament Motif:** \`${spec.identity.motif ?? spec.variant}\``,
    `- **Surface Framing:** border \`${spec.identity.borderStyle}\`, elevation shadow \`${spec.identity.shadowPreset}\``,
    `- **Target Stage:** ${layout.stageWidth}×${layout.stageHeight} (scale factor ${layout.scaleFactor}x relative to 1280×720 primary baseline)`,
  ].join('\n');

  const philosophySection = [
    '## Design Philosophy',
    '',
    philosophy,
    'Every slide must foreground one clear focal thesis supported by structured visual evidence rather than homogeneous bullet lists or repetitive boxed cards.',
  ].join('\n');

  const spacingSection = [
    '## Spacing Rules',
    '',
    `- **Grid Structure:** ${layout.columns}-column layout with \`${layout.gutterPx}px\` gutter (\`--r1-spacing-gutter\`).`,
    `- **Stage Safe Area Margins:** top \`${layout.safeAreaPx.insetTop}px\`, right \`${layout.safeAreaPx.insetRight}px\`, bottom \`${layout.safeAreaPx.insetBottom}px\`, left \`${layout.safeAreaPx.insetLeft}px\`.`,
    `- **Content Boundaries:** max container width \`${layout.contentMaxWidthPx}px\`, optimal prose measure \`${layout.measureMaxWidthPx}px\`, max density **${layout.maxWordsPerSlide} words/slide**.`,
    `- **Card & Container Tokens:** padding \`${layout.cardPaddingPx}px\` (\`--r1-spacing-card-padding\`), radius \`${layout.cardRadiusPx}px\` (\`--r1-radius-md\`), border \`${layout.borderWidthPx}px\`.`,
  ].join('\n');

  const compositionSection = [
    '## Composition Rules',
    '',
    `- Anchor at least 35% of the ${layout.stageWidth}×${layout.stageHeight} stage as intentional breathing room or structured visual geometry.`,
    '- Alternate focal balance across consecutive slides (`left-heavy` -> `right-heavy` -> `full-span` -> `mosaic`).',
    '- Pair 1920×1080 HyperFrames sub-compositions via aspect-preserving stage transforms without clipping edge safe margins.',
    '- Limit multi-column card grids to a single clear row of 2–4 distinct visual units; never nest card-inside-card chrome.',
  ].join('\n');

  const hierarchySection = [
    '## Visual Hierarchy',
    '',
    `- **Level 1 (Focal Hook):** \`--r1-size-hero\` (${typography.sizesPx.hero}px) or \`--r1-size-h1\` (${typography.sizesPx.h1}px) in \`--r1-font-display\` + \`--r1-color-text\`.`,
    `- **Level 2 (Category / Kicker):** \`--r1-size-eyebrow\` (${typography.sizesPx.eyebrow}px) uppercase tracked \`${typography.tracking.eyebrow}\` in \`--r1-color-accent\`.`,
    `- **Level 3 (Evidence / Body):** \`--r1-size-body\` (${typography.sizesPx.body}px) in \`--r1-font-body\` with line-height \`${typography.lineHeights.body}\`.`,
    `- **Level 4 (Provenance / Meta):** \`--r1-size-caption\` (${typography.sizesPx.caption}px) in \`--r1-color-muted\`.`,
  ].join('\n');

  const motionSection = [
    '## Motion Principles',
    '',
    `- **Execution Runtime:** \`${motion.runtime}\` orchestrated cleanly by HyperFrames time cues (never loop indefinitely).`,
    `- **Choreography Profile:** \`${motion.profile}\` — base entrance \`${motion.durationsMs.normal}ms\` (\`--r1-motion-duration-normal\`), stagger cadence \`${motion.staggerMs}ms\` (\`--r1-motion-stagger\`).`,
    '- **Easing Curve (`--r1-motion-easing-standard`):** ' + `\`${motion.easings.standard}\`.`,
    `- **Scene Transitions:** default \`${motion.transitions.defaultKind}\` (${motion.durationsMs.transition}ms), cover-to-content \`${motion.transitions.coverToContentKind}\`, chapter divider \`${motion.transitions.chapterBreakKind}\`, deterministic fallback \`${motion.transitions.fallbackTransitionKind}\`.`,
    `- **Reduced Motion Policy:** \`${motion.reducedMotion}\` (honored automatically via \`prefers-reduced-motion: reduce\`).`,
  ].join('\n');

  return [
    frontmatter,
    '',
    `# R1 Design Specification — ${spec.name}`,
    '',
    identitySection,
    '',
    philosophySection,
    '',
    renderColorUsageSection(spec, tokens),
    '',
    renderTypographySection(typography),
    '',
    spacingSection,
    '',
    compositionSection,
    '',
    hierarchySection,
    '',
    motionSection,
    '',
    renderAccessibilitySection(contrast),
    '',
    renderAntiPatterns(spec, layout),
    '',
  ].join('\n');
}

// ─── Clean Phase 4 Agent R Consumption Adapter ─────────────────────────────────

export interface AgentThemeContextPayload {
  themeId: string;
  themeName: string;
  variant: ThemeSpecV4['variant'];
  colorMode: ThemeSpecV4['colorMode'];
  stage: { width: number; height: number; scaleFactor: number };
  cssTokenNames: string[];
  wcagPassed: boolean;
  contrastWarnings: string[];
  frameMarkdown: string;
}

/**
 * Expose a narrow, read-only design context payload for future Agent R prompt
 * injection without rewriting Agent R in Phase 2.
 */
export function buildAgentThemeContext(compiled: CompiledThemeSystem): AgentThemeContextPayload {
  return {
    themeId: compiled.metadata.id,
    themeName: compiled.metadata.name,
    variant: compiled.metadata.variant,
    colorMode: compiled.metadata.colorMode,
    stage: {
      width: compiled.layout.stageWidth,
      height: compiled.layout.stageHeight,
      scaleFactor: compiled.layout.scaleFactor,
    },
    cssTokenNames: Object.keys(compiled.cssCustomProperties),
    wcagPassed: compiled.contrast.passed,
    contrastWarnings: [...compiled.contrast.warnings],
    frameMarkdown: compiled.frameMarkdown,
  };
}
