import { describe, expect, it } from 'vitest';
import { R1_THEMES } from '../../themes';
import {
  FHD_STAGE_HEIGHT,
  FHD_STAGE_WIDTH,
  PRIMARY_STAGE_HEIGHT,
  PRIMARY_STAGE_WIDTH,
  STAGE_PRESETS,
  StageConfigV4Schema,
  ThemeSpecV4Schema,
  computeResponsiveStageTransform,
  computeSubCompositionScale,
  createDefaultStageConfig,
  themeV3ToSpecV4,
  type ThemeCompilerContract,
} from '../theme-stage';

describe('Theme & Stage Contracts (Phase 1)', () => {
  it('preserves 1280x720 as primary stage and supports 1920x1080 Full-HD', () => {
    const hd = createDefaultStageConfig('hd-720p');
    expect(hd.width).toBe(PRIMARY_STAGE_WIDTH);
    expect(hd.height).toBe(PRIMARY_STAGE_HEIGHT);
    expect(STAGE_PRESETS['hd-720p'].width).toBe(1280);
    expect(STAGE_PRESETS['hd-720p'].height).toBe(720);
    expect(hd.safeAreaPx).toEqual({
      insetTop: 48,
      insetRight: 64,
      insetBottom: 48,
      insetLeft: 64,
    });

    const fhd = createDefaultStageConfig('fhd-1080p');
    expect(fhd.width).toBe(FHD_STAGE_WIDTH);
    expect(fhd.height).toBe(FHD_STAGE_HEIGHT);
    expect(fhd.safeAreaPx.insetLeft).toBe(96);
  });

  it('computes accurate responsive scaling across contain, cover, fit-width, and integer-only modes', () => {
    const base = createDefaultStageConfig('hd-720p');

    // Contain inside portrait phone screen (360x640)
    const contain = computeResponsiveStageTransform(base, 360, 640);
    expect(contain.scale).toBeCloseTo(360 / 1280, 6);
    expect(contain.renderedWidth).toBeCloseTo(360, 6);
    expect(contain.renderedHeight).toBeCloseTo(202.5, 6);
    expect(contain.offsetX).toBeCloseTo(0, 6);
    expect(contain.offsetY).toBeCloseTo((640 - 202.5) / 2, 6);

    // Contain inside 1920x1080 desktop window
    const desktopContain = computeResponsiveStageTransform(base, 1920, 1080);
    expect(desktopContain.scale).toBeCloseTo(1.5, 6);
    expect(desktopContain.offsetX).toBeCloseTo(0, 6);
    expect(desktopContain.offsetY).toBeCloseTo(0, 6);

    // Cover inside ultrawide monitor (2560x1080)
    const coverStage = StageConfigV4Schema.parse({ ...base, scalingMode: 'cover' });
    const cover = computeResponsiveStageTransform(coverStage, 2560, 1080);
    expect(cover.scale).toBeCloseTo(2560 / 1280, 6);

    // Integer-only mode floors >= 1x factors cleanly
    const intStage = StageConfigV4Schema.parse({ ...base, scalingMode: 'integer-only' });
    const intTransform = computeResponsiveStageTransform(intStage, 3000, 1800);
    expect(intTransform.scale).toBe(2);

    // Invalid viewport throws explicitly
    expect(() => computeResponsiveStageTransform(base, 0, 720)).toThrow(/positive finite/);
    expect(() => computeResponsiveStageTransform(base, Number.NaN, 720)).toThrow(/positive finite/);
  });

  it('scales 1920x1080 HyperFrames sub-compositions cleanly into 1280x720 primary stage', () => {
    const hd = createDefaultStageConfig('hd-720p');
    const sub = computeSubCompositionScale(hd, 1920, 1080);
    expect(sub.uniformScale).toBeCloseTo(1280 / 1920, 6);
    expect(sub.offsetX).toBeCloseTo(0, 6);
    expect(sub.offsetY).toBeCloseTo(0, 6);

    // 4:3 composition centers horizontally on 16:9 stage
    const fourThree = computeSubCompositionScale(hd, 1024, 768);
    expect(fourThree.uniformScale).toBeCloseTo(720 / 768, 6);
    expect(fourThree.offsetX).toBeGreaterThan(0);
    expect(fourThree.offsetY).toBeCloseTo(0, 6);
  });

  it('converts every built-in v3 theme in R1_THEMES to a valid ThemeSpecV4 preserving WAAPI+CSS runtime', () => {
    for (const def of R1_THEMES) {
      const spec = themeV3ToSpecV4({
        name: def.name,
        variant: def.variant,
        tokens: def.tokens,
        fontPair: def.fontPair,
      });
      const parsed = ThemeSpecV4Schema.parse(spec);
      expect(parsed.specVersion).toBe('4.0.0');
      expect(parsed.motion.runtime).toBe('waapi-css');
      expect(parsed.colors.bg).toBe(def.tokens.bg);
      expect(parsed.colors.accent).toBe(def.tokens.accent);
      expect(parsed.typography.fontPair.display).toBe(def.fontPair.display);
      expect(parsed.typography.fontPair.body).toBe(def.fontPair.body);
    }

    // Light vs dark mode classification
    const light = themeV3ToSpecV4({ name: 'R1 Editorial' });
    const dark = themeV3ToSpecV4({ name: 'R1 Midnight Executive' });
    expect(light.colorMode).toBe('light');
    expect(dark.colorMode).toBe('dark');
  });

  it('defines a clean ThemeCompilerContract interface for Phase 2 without implementing compiler body', () => {
    // Type-level + structural mock check ensuring interface is ergonomic for Phase 2
    const stubCompiler: ThemeCompilerContract = {
      contractVersion: '4.0.0',
      compile(spec, options) {
        return {
          cssCustomProperties: { '--r1-bg': spec.colors.bg },
          stylesheetText: `:root { --r1-bg: ${spec.colors.bg}; }`,
          fontFaceRuleCount: options.includeFontFaces ? spec.typography.fontAssets.length : 0,
          agentPromptBrief: `${spec.name} (${spec.colorMode})`,
        };
      },
      validateContrast() {
        return { passed: true, textOnBgRatio: 12.5, textOnSurfaceRatio: 14.0, warnings: [] };
      },
    };

    const spec = themeV3ToSpecV4({ name: 'R1 Editorial' });
    const compiled = stubCompiler.compile(spec, {
      stage: createDefaultStageConfig('hd-720p'),
      includeFontFaces: true,
    });
    expect(compiled.cssCustomProperties['--r1-bg']).toBe('#FAF7F1');
    expect(stubCompiler.validateContrast(spec).passed).toBe(true);
  });
});
