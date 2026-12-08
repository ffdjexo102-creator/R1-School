import { describe, expect, it } from 'vitest';
import { R1_THEMES } from '../../themes';
import { validatePresentation } from '../../validator';
import { auditPresentationAssets } from '../asset-registry';
import { validatePresentationIRv4 } from '../ir';
import {
  THEME_COMPILER_VERSION,
  compileAllBuiltInThemes,
  compileLegacyThemeV3,
  compileThemeV4,
  compileThemeV4Safe,
  defaultThemeCompiler,
} from '../theme-compiler';
import { suggestAccessibleColor } from '../theme-contrast';
import { buildAgentThemeContext } from '../theme-frame-generator';
import {
  THEME_PREVIEW_SLIDE_KINDS,
  buildThemePreviewDeck,
  renderThemePreviewHtml,
} from '../theme-preview';
import {
  adaptLegacyThemeV3,
  createDefaultStageConfig,
  listBuiltInThemeSpecsV4,
  themeV3ToSpecV4,
} from '../theme-stage';

describe('R1 Theme Compiler & Design Token System (Phase 2)', () => {
  it('compiles deterministic CSS variables, metadata, typography, layout, and motion tokens across runs', () => {
    const specA = themeV3ToSpecV4({ name: 'R1 Editorial' });
    // Permute color key insertion order to verify deterministic compilation output
    const specB = {
      ...specA,
      colors: {
        chartPalette: [...specA.colors.chartPalette],
        danger: specA.colors.danger,
        warning: specA.colors.warning,
        positive: specA.colors.positive,
        lineStrong: specA.colors.lineStrong,
        line: specA.colors.line,
        accentSecondary: specA.colors.accentSecondary,
        accent: specA.colors.accent,
        muted: specA.colors.muted,
        textSecondary: specA.colors.textSecondary,
        text: specA.colors.text,
        surfaceElevated: specA.colors.surfaceElevated,
        surface: specA.colors.surface,
        bgSecondary: specA.colors.bgSecondary,
        bg: specA.colors.bg,
      },
    };

    const compiledA = compileThemeV4(specA);
    const compiledB = compileThemeV4(specB);

    expect(compiledA.metadata.compilerVersion).toBe(THEME_COMPILER_VERSION);
    expect(compiledA.metadata.stagePreset).toBe('hd-720p');
    expect(compiledA.contentHash).toBe(compiledB.contentHash);
    expect(compiledA.stylesheetText).toBe(compiledB.stylesheetText);
    expect(compiledA.cssCustomProperties).toEqual(compiledB.cssCustomProperties);
    expect(compiledA.frameMarkdown).toBe(compiledB.frameMarkdown);

    // Check required --r1-* token categories
    const vars = compiledA.cssCustomProperties;
    expect(vars['--r1-color-primary']).toBe('#047857');
    expect(vars['--r1-color-bg']).toBe('#FAF7F1');
    expect(vars['--r1-color-surface']).toBe('#FFFFFF');
    expect(vars['--r1-color-text']).toBe('#1C1917');
    expect(vars['--r1-color-muted']).toBe('#57534E');
    expect(vars['--r1-color-border']).toBe('#E7E0D3');
    expect(vars['--r1-color-success']).toBeDefined();
    expect(vars['--r1-color-warning']).toBeDefined();
    expect(vars['--r1-color-error']).toBeDefined();
    expect(vars['--r1-font-display']).toContain('Charter');
    expect(vars['--r1-font-body']).toContain('Inter');
    expect(vars['--r1-font-weight-bold']).toBe('700');
    expect(vars['--r1-size-hero']).toBe('56px');
    expect(vars['--r1-size-body']).toBe('18px');
    expect(vars['--r1-spacing-gutter']).toBe('24px');
    expect(vars['--r1-spacing-safe-left']).toBe('64px');
    expect(vars['--r1-radius-md']).toBe('16px');
    expect(vars['--r1-shadow-card']).toContain('rgba');
    expect(vars['--r1-motion-runtime']).toBe('waapi-css');
    expect(vars['--r1-motion-duration-normal']).toBe('500ms');
    // Legacy compatibility aliases remain intact
    expect(vars['--r1-bg']).toBe('#FAF7F1');
    expect(vars['--r1-diagram-accent']).toBe('#047857');
  });

  it('scales typography, spacing, radii, and safe-area margins accurately for 1920x1080 stages', () => {
    const spec = themeV3ToSpecV4({ name: 'R1 Midnight Executive' });
    const hd = compileThemeV4(spec, { stage: createDefaultStageConfig('hd-720p') });
    const fhd = compileThemeV4(spec, { stage: createDefaultStageConfig('fhd-1080p') });

    expect(hd.layout.stageWidth).toBe(1280);
    expect(hd.layout.scaleFactor).toBe(1);
    expect(fhd.metadata.stagePreset).toBe('fhd-1080p');
    expect(fhd.layout.stageWidth).toBe(1920);
    expect(fhd.layout.stageHeight).toBe(1080);
    expect(fhd.layout.scaleFactor).toBe(1.5);
    expect(fhd.typography.sizesPx.hero).toBe(84); // 56 * 1.5
    expect(fhd.typography.sizesPx.body).toBe(27); // 18 * 1.5
    expect(fhd.layout.gutterPx).toBe(36); // 24 * 1.5
    expect(fhd.cssCustomProperties['--r1-spacing-safe-top']).toBe('72px'); // 48 * 1.5
    expect(fhd.cssCustomProperties['--r1-radius-md']).toBe('24px'); // 16 * 1.5
  });

  it('returns structured compilation errors on invalid specs, bad colors, or CSS injection attempts', () => {
    const missing = compileThemeV4Safe({ id: 'bad' });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.errors[0].code).toBe('invalid_theme_spec');
    }

    const base = themeV3ToSpecV4({ name: 'R1 Minimal' });
    const badColor = { ...base, colors: { ...base.colors, accent: 'not-a-color' } };
    const colorErr = compileThemeV4Safe(badColor);
    expect(colorErr.ok).toBe(false);
    if (!colorErr.ok) {
      expect(colorErr.errors.some((e) => e.code === 'invalid_color' && e.path === 'colors.accent')).toBe(true);
    }

    const injectionAttempt = {
      ...base,
      typography: {
        ...base.typography,
        fontPair: {
          ...base.typography.fontPair,
          display: 'Inter; } body { display:none',
        },
      },
    };
    const injectErr = compileThemeV4Safe(injectionAttempt);
    expect(injectErr.ok).toBe(false);
    if (!injectErr.ok) {
      expect(injectErr.errors.some((e) => e.code === 'invalid_font_family')).toBe(true);
    }

    // Throwing compile() raises ThemeCompilationError
    expect(() => defaultThemeCompiler.compile(badColor, {
      stage: createDefaultStageConfig('hd-720p'),
      includeFontFaces: false,
    })).toThrow(/Theme compilation failed/);
  });

  it('audits WCAG 2.2 AA contrast without mutating original theme colors and supplies working corrections', () => {
    const base = themeV3ToSpecV4({ name: 'R1 Minimal' });
    const lowContrast = {
      ...base,
      colors: {
        ...base.colors,
        bg: '#FFFFFF',
        surface: '#F8FAFC',
        text: '#B8C0CC', // deliberately low contrast (~1.8:1) against white
        muted: '#CBD5E1',
        accent: '#E2E8F0',
      },
    };

    const compiled = compileThemeV4(lowContrast);
    expect(compiled.contrast.standard).toBe('WCAG-2.2-AA');
    expect(compiled.contrast.passed).toBe(false);
    expect(compiled.contrast.failures.length).toBeGreaterThanOrEqual(4);
    expect(compiled.contrast.textOnBgRatio).toBeLessThan(2.5);

    // Original colors MUST NOT be silently mutated
    expect(compiled.spec.colors.text).toBe('#B8C0CC');
    expect(compiled.cssCustomProperties['--r1-color-text']).toBe('#B8C0CC');
    expect(compiled.cssCustomProperties['--r1-bg']).toBe('#FFFFFF');

    // Suggestions achieve target ratio mathematically
    expect(compiled.contrast.suggestions.length).toBeGreaterThan(0);
    for (const s of compiled.contrast.suggestions) {
      expect(s.projectedRatio).toBeGreaterThanOrEqual(s.targetRatio);
    }
    const directFix = suggestAccessibleColor('#B8C0CC', '#FFFFFF', 4.5);
    expect(directFix).not.toBeNull();
    expect(directFix!.projectedRatio).toBeGreaterThanOrEqual(4.5);
  });

  it('compiles all 8 built-in R1_THEMES cleanly with zero missing themes or silent renames', () => {
    const specs = listBuiltInThemeSpecsV4();
    expect(specs).toHaveLength(R1_THEMES.length);
    const compiledAll = compileAllBuiltInThemes();
    expect(compiledAll).toHaveLength(R1_THEMES.length);

    R1_THEMES.forEach((legacy, idx) => {
      const compiled = compiledAll[idx];
      expect(compiled.metadata.name).toBe(legacy.name);
      expect(compiled.spec.variant).toBe(legacy.variant);
      expect(compiled.cssCustomProperties['--r1-color-bg']).toBe(legacy.tokens.bg);
      expect(compiled.cssCustomProperties['--r1-color-accent']).toBe(legacy.tokens.accent);
      // Verify primary reading text contrast is strong across all 8 built-in themes,
      // and verify WCAG 2.2 AA catches R1 Obsidian Keynote's borderline 4.47:1 button-ink ratio cleanly without mutating it
      expect(compiled.contrast.textOnBgRatio).toBeGreaterThanOrEqual(15);
      if (legacy.name === 'R1 Obsidian Keynote') {
        expect(compiled.contrast.passed).toBe(false);
        expect(compiled.contrast.failures.some((f) => f.id === 'on-primary-on-accent')).toBe(true);
        expect(compiled.contrast.suggestions.length).toBeGreaterThan(0);
      } else {
        expect(compiled.contrast.passed).toBe(true);
      }
    });

    // Custom legacy theme with invalid color & variant produces explicit warnings without renaming
    const customAdapted = adaptLegacyThemeV3({
      name: 'My University Custom Dark',
      variant: 'nonexistent-variant',
      tokens: {
        bg: '#0D1321',
        surface: '#1D2D44',
        text: '#F0EBD8',
        accent: 'rgb(not,valid)',
      },
      fontPair: { display: '' },
    });
    expect(customAdapted.preservedName).toBe('My University Custom Dark');
    expect(customAdapted.matchedBuiltInName).toBeNull();
    expect(customAdapted.warnings.map((w) => w.code)).toEqual(
      expect.arrayContaining([
        'unknown_theme_name',
        'invalid_variant',
        'invalid_color_token',
        'invalid_font',
      ]),
    );
    const compiledCustom = compileLegacyThemeV3({
      name: 'My University Custom Dark',
      tokens: { bg: '#0D1321', surface: '#1D2D44', text: '#F0EBD8', accent: '#38BDF8' },
    });
    expect(compiledCustom.compiled.metadata.name).toBe('My University Custom Dark');
  });

  it('emits optional @font-face rules for embeddable fonts and obeys reducedMotion policies', () => {
    const base = themeV3ToSpecV4({ name: 'R1 Obsidian Keynote' });
    const withFonts = {
      ...base,
      motion: { ...base.motion, reducedMotion: 'static' as const },
      typography: {
        ...base.typography,
        fontAssets: [
          {
            family: 'Inter R1',
            weight: 400 as const,
            style: 'normal' as const,
            assetId: 'asset_1234567890abcdef',
            licenseSpdx: 'OFL-1.1',
            embeddable: true,
            fallbackStack: 'sans-serif',
          },
          {
            family: 'Restricted Commercial',
            weight: 700 as const,
            style: 'normal' as const,
            assetId: 'asset_fedcba0987654321',
            licenseSpdx: 'PROPRIETARY',
            embeddable: false,
            fallbackStack: 'sans-serif',
          },
        ],
      },
    };

    const compiledWithFonts = compileThemeV4(withFonts, {
      includeFontFaces: true,
      assetPathPrefix: 'assets/fonts',
    });
    expect(compiledWithFonts.fontFaceRuleCount).toBe(1);
    expect(compiledWithFonts.stylesheetText).toContain('font-family: "Inter R1"');
    expect(compiledWithFonts.stylesheetText).toContain('assets/fonts/asset_1234567890abcdef.woff2');
    expect(compiledWithFonts.stylesheetText).not.toContain('Restricted Commercial');
    expect(compiledWithFonts.stylesheetText).toContain('animation: none !important;');

    const instant = compileThemeV4({
      ...base,
      motion: { ...base.motion, reducedMotion: 'instant' as const },
    });
    expect(instant.stylesheetText).toContain('animation-duration: 0.01ms !important;');
  });

  it('generates complete deterministic theme/frame.md brief and Agent R context payload', () => {
    const compiled = compileThemeV4(themeV3ToSpecV4({ name: 'R1 Swiss Neon' }));
    const md = compiled.frameMarkdown;
    expect(compiled.agentPromptBrief).toBe(md);

    const requiredSections = [
      '## Theme Identity',
      '## Design Philosophy',
      '## Color Usage',
      '## Typography Hierarchy',
      '## Spacing Rules',
      '## Composition Rules',
      '## Visual Hierarchy',
      '## Motion Principles',
      '## Accessibility Restrictions',
      '## Explicit Visual Anti-Patterns',
    ];
    for (const heading of requiredSections) {
      expect(md).toContain(heading);
    }
    expect(md).toContain('themeId: theme-r1-swiss-neon');
    expect(md).toContain('--r1-color-accent');
    expect(md).toContain('motionRuntime: waapi-css');

    const agentCtx = buildAgentThemeContext(compiled);
    expect(agentCtx.themeName).toBe('R1 Swiss Neon');
    expect(agentCtx.wcagPassed).toBe(true);
    expect(agentCtx.cssTokenNames).toContain('--r1-color-primary');
  });

  it('builds a valid offline 5-slide Theme Preview deck (IR v4, v3 compat, AssetRegistry, and HTML)', () => {
    const compiled = compileThemeV4(themeV3ToSpecV4({ name: 'R1 Parchment' }));
    const bundle = buildThemePreviewDeck(compiled);

    expect(bundle.presentation.slides).toHaveLength(5);
    expect(Object.values(bundle.slideKinds)).toEqual([...THEME_PREVIEW_SLIDE_KINDS]);

    // Valid IR v4 + passing offline asset audit (no remote URLs!)
    const irCheck = validatePresentationIRv4(bundle.presentation, { strictAssetRefs: true });
    expect(irCheck.valid).toBe(true);
    const assetAudit = auditPresentationAssets(bundle.presentation, bundle.registry);
    expect(assetAudit.readyForPackaging).toBe(true);

    // Valid v3 compatibility projection for existing Studio Stage components
    const v3Check = validatePresentation(bundle.v3PreviewDeck);
    expect(v3Check.valid).toBe(true);

    // HTML preview contains stage baseline, compiled CSS, and all 5 preview kinds
    const html = renderThemePreviewHtml(compiled);
    for (const kind of THEME_PREVIEW_SLIDE_KINDS) {
      expect(html).toContain(`data-preview-kind="${kind}"`);
    }
    expect(html).toContain('--r1-color-accent: #B45309;');
    expect(renderThemePreviewHtml(compiled)).toBe(html);
  });
});
