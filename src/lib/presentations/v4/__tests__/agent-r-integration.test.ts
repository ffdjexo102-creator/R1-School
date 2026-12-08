import { describe, expect, it } from 'vitest';
import { applyCommand } from '../../ops';
import { createPresentation, textFromString } from '../../schema';
import { getTheme, applyTheme } from '../../themes';
import { buildDeterministicBlueprint } from '../../agent/architect';
import { buildAgentContext } from '../../agent/context';
import { buildShardUserPrompt } from '../../agent/parallel-deck';
import { buildAgentSystemPrompt, buildAgentUserPrompt, buildShardSystemPrompt } from '../../agent/prompts';
import { createGoldenV3NativeDeck } from '../__fixtures__/golden-v3';
import { createGoldenV4HdBundle } from '../__fixtures__/golden-v4';
import {
  buildStudio4AgentPromptAugmentation,
  renderStudio4PromptContext,
  resolveAndCompileAgentTheme,
} from '../index';

describe('Phase 4 — Agent R Theme & Context Integration', () => {
  it('injects active theme identity, philosophy, colors, typography, layout, motion, contrast, and anti-patterns from compiled theme/frame.md', () => {
    const aug = buildStudio4AgentPromptAugmentation({
      requestedThemeName: 'R1 Midnight Executive',
    });

    expect(aug.context.resolutionSource).toBe('requested');
    expect(aug.context.identity.themeId).toBe('theme-r1-midnight-executive');
    expect(aug.context.identity.themeName).toBe('R1 Midnight Executive');
    expect(aug.context.designPhilosophy.length).toBeGreaterThan(20);
    expect(aug.context.colorRestrictions.paletteTokens['--r1-color-bg']).toBe('#0B1120');
    expect(aug.context.typographyHierarchy.hierarchy.length).toBeGreaterThanOrEqual(6);
    expect(aug.context.layoutRules.columns).toBe(12);
    expect(aug.context.motionConstraints.allowedTransitions).toEqual([
      'fade',
      'dissolve',
      'slide',
      'reveal',
      'wipe',
      'zoom',
    ]);
    expect(aug.context.accessibilityRestrictions.standard).toBe('WCAG-2.2-AA');
    expect(aug.context.antiPatterns.length).toBeGreaterThanOrEqual(4);
    expect(aug.context.frameMarkdown).toContain('# R1 Design Specification — R1 Midnight Executive');

    expect(aug.promptSection).toContain('STUDIO 4.0 THEME & MOTION CONTRACT');
    expect(aug.promptSection).toContain('THEME IDENTITY: R1 Midnight Executive');
    expect(aug.promptSection).toContain('DESIGN PHILOSOPHY:');
    expect(aug.promptSection).toContain('COLOR RESTRICTIONS:');
    expect(aug.promptSection).toContain('TYPOGRAPHY & LAYOUT:');
    expect(aug.promptSection).toContain('MOTION CONSTRAINTS:');
    expect(aug.promptSection).toContain('ACCESSIBILITY (WCAG-2.2-AA):');
    expect(aug.promptSection).toContain('EXPLICIT ANTI-PATTERNS:');
  });

  it('preserves existing v3 customized theme, IR v4 inlineSpec, and blueprint Art Direction', () => {
    // 1. Existing v3 document theme preserved
    let v3Doc = createPresentation('Custom Theme Preservation');
    v3Doc = applyTheme(v3Doc, getTheme('R1 Ink'));
    const fromV3 = resolveAndCompileAgentTheme({ doc: v3Doc });
    expect(fromV3.resolutionSource).toBe('doc-legacy');
    expect(fromV3.identity.themeName).toBe('R1 Ink');
    expect(fromV3.identity.colorMode).toBe('dark');

    // 2. IR v4 inlineSpec preserved directly
    const { presentation } = createGoldenV4HdBundle();
    const fromV4 = resolveAndCompileAgentTheme({ doc: presentation });
    expect(fromV4.resolutionSource).toBe('ir-v4-inline');
    expect(fromV4.identity.themeId).toBe(presentation.theme.themeId);

    // 3. Blueprint Art Direction preserved for fresh deck creation
    const freshDoc = createPresentation('Quantum Computing');
    const bp = buildDeterministicBlueprint({
      intent: 'Create a 6-slide presentation on quantum computing',
      doc: freshDoc,
    });
    const fromBp = resolveAndCompileAgentTheme({ doc: freshDoc, blueprint: bp });
    expect(fromBp.resolutionSource).toBe('blueprint-art-direction');
    expect(fromBp.identity.themeName).toBe(bp.themeName);
  });

  it('falls back safely to R1 Editorial when theme is missing or unknown with warnings', () => {
    const missingCtx = resolveAndCompileAgentTheme({});
    expect(missingCtx.resolutionSource).toBe('fallback-default');
    expect(missingCtx.identity.themeName).toBe('R1 Editorial');
    expect(missingCtx.warnings.length).toBeGreaterThan(0);

    const unknownCtx = resolveAndCompileAgentTheme({
      requestedThemeName: 'Nonexistent Fantasy Theme',
    });
    expect(unknownCtx.resolutionSource).toBe('fallback-default');
    expect(unknownCtx.warnings.some((w) => w.includes('not a built-in R1 theme'))).toBe(true);
    expect(unknownCtx.compiledTheme.cssCustomProperties['--r1-color-bg']).toBeDefined();
  });

  it('preserves byte-identical legacy prompts when omitted and supports compact shard prompt budget', () => {
    let doc = createGoldenV3NativeDeck();
    doc = applyCommand(doc, {
      type: 'update_text',
      label: 'title',
      payload: {
        slideId: doc.slides[0].id,
        elementId: doc.slides[0].elements[0].id,
        text: textFromString('Legacy Compatibility'),
      },
    });
    const ctx = buildAgentContext(doc, { slideId: doc.slides[0].id, elementIds: [] });

    const baselineUser = buildAgentUserPrompt('Refine headline wording', ctx, 'SPEC', 'REF');
    const withoutAug = buildAgentUserPrompt('Refine headline wording', ctx, 'SPEC', 'REF', undefined);
    expect(withoutAug).toBe(baselineUser);

    const compact = renderStudio4PromptContext(
      resolveAndCompileAgentTheme({ doc }),
      { compact: true },
    );
    expect(compact.length).toBeLessThan(1800);

    const withAug = buildAgentUserPrompt('Refine headline wording', ctx, 'SPEC', 'REF', compact);
    expect(withAug).toContain('STUDIO 4.0 THEME & MOTION CONTRACT');
    expect(withAug).toContain('Refine headline wording');

    const shardBaseline = buildShardUserPrompt({
      intent: 'Create a 6-slide presentation on physics',
      ctx,
      executionSpec: 'SPEC',
      shard: { shardIndex: 0, startSlide: 1, endSlide: 3 },
      totalSlides: 6,
      hasExistingSlide: true,
      defaultSlideId: doc.slides[0].id,
    });
    const shardWithStudio4 = buildShardUserPrompt({
      intent: 'Create a 6-slide presentation on physics',
      ctx,
      executionSpec: 'SPEC',
      studio4ThemeSection: compact,
      shard: { shardIndex: 0, startSlide: 1, endSlide: 3 },
      totalSlides: 6,
      hasExistingSlide: true,
      defaultSlideId: doc.slides[0].id,
    });
    expect(shardWithStudio4).toContain('STUDIO 4.0 THEME & MOTION CONTRACT');
    expect(shardWithStudio4.length).toBeGreaterThan(shardBaseline.length);

    // Ensure parallel-deck invariant on shard prompt remains intact
    expect(buildShardSystemPrompt().length).toBeLessThan(buildAgentSystemPrompt().length * 0.65);
  });
});
