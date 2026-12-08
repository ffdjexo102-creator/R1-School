// ─── R1 Presentation Studio 4.0: WCAG 2.2 AA Contrast Validation & Suggestions ─
// Reuses contrast math from `../contrast-guard` to audit ThemeSpecV4 pairs
// across normal text, large text, UI components, and surface distinction.
// NEVER mutates user theme colors; emits optional suggested accessible fixes.

import {
  compositeOver,
  contrastRatio,
  parseCssColorValue,
  type RgbColor,
} from '../contrast-guard';
import type {
  ContrastCheckCategory,
  ContrastCheckResult,
  ContrastColorSuggestion,
  DetailedThemeContrastReport,
  ThemeSpecV4,
} from './theme-stage';

export const WCAG_AA_NORMAL_TEXT_RATIO = 4.5;
export const WCAG_AA_LARGE_TEXT_RATIO = 3.0;
export const WCAG_AA_UI_COMPONENT_RATIO = 3.0;
export const SURFACE_DISTINCTION_MIN_RATIO = 1.08;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function rgbToHex(rgb: Pick<RgbColor, 'r' | 'g' | 'b'>): string {
  const hex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${hex(rgb.r)}${hex(rgb.g)}${hex(rgb.b)}`;
}

function mixRgb(a: RgbColor, b: RgbColor, t: number): RgbColor {
  return {
    r: Math.round(a.r + (b.r - a.r) * t),
    g: Math.round(a.g + (b.g - a.g) * t),
    b: Math.round(a.b + (b.b - a.b) * t),
    a: 1,
  };
}

/**
 * Choose crisp accessible ink (`#FFFFFF` vs `#0F172A`) on an accent/button fill.
 */
export function pickHighestContrastInk(bgColor: string): '#FFFFFF' | '#0F172A' {
  const bg = parseCssColorValue(bgColor);
  if (!bg) return '#FFFFFF';
  const opaqueBg: RgbColor = bg.a < 0.999 ? compositeOver(bg, { r: 255, g: 255, b: 255, a: 1 }) : bg;
  const whiteRatio = contrastRatio({ r: 255, g: 255, b: 255, a: 1 }, opaqueBg);
  const slateRatio = contrastRatio({ r: 15, g: 23, b: 42, a: 1 }, opaqueBg);
  return whiteRatio >= slateRatio ? '#FFFFFF' : '#0F172A';
}

/**
 * Find the closest lighter or darker color satisfying `targetRatio` over `bgColor`,
 * preserving hue balance without ever mutating caller state.
 */
export function suggestAccessibleColor(
  fgColor: string,
  bgColor: string,
  targetRatio: number,
): { suggestedColor: string; projectedRatio: number; direction: 'lighter' | 'darker' } | null {
  const rawFg = parseCssColorValue(fgColor);
  const rawBg = parseCssColorValue(bgColor);
  if (!rawFg || !rawBg) return null;

  const bg: RgbColor =
    rawBg.a < 0.999 ? compositeOver(rawBg, { r: 255, g: 255, b: 255, a: 1 }) : rawBg;
  const fg: RgbColor = rawFg.a < 0.999 ? compositeOver(rawFg, bg) : rawFg;

  const white: RgbColor = { r: 255, g: 255, b: 255, a: 1 };
  const black: RgbColor = { r: 0, g: 0, b: 0, a: 1 };

  const searchDirection = (targetEndpoint: RgbColor): { color: RgbColor; ratio: number; t: number } | null => {
    const endRatio = contrastRatio(targetEndpoint, bg);
    if (endRatio < targetRatio) return null;
    let lo = 0;
    let hi = 1;
    let bestColor = targetEndpoint;
    let bestRatio = endRatio;
    for (let i = 0; i < 16; i += 1) {
      const mid = (lo + hi) / 2;
      const candidate = mixRgb(fg, targetEndpoint, mid);
      const r = contrastRatio(candidate, bg);
      if (r >= targetRatio) {
        bestColor = candidate;
        bestRatio = r;
        hi = mid;
      } else {
        lo = mid;
      }
    }
    return { color: bestColor, ratio: bestRatio, t: hi };
  };

  const lighter = searchDirection(white);
  const darker = searchDirection(black);

  if (!lighter && !darker) return null;
  if (lighter && (!darker || lighter.t <= darker.t)) {
    return {
      suggestedColor: rgbToHex(lighter.color),
      projectedRatio: round2(lighter.ratio),
      direction: 'lighter',
    };
  }
  if (darker) {
    return {
      suggestedColor: rgbToHex(darker.color),
      projectedRatio: round2(darker.ratio),
      direction: 'darker',
    };
  }
  return null;
}

interface CheckSpec {
  id: string;
  category: ContrastCheckCategory;
  foregroundToken: string;
  backgroundToken: string;
  foregroundColor: string;
  backgroundColor: string;
  requiredRatio: number;
  severity: 'error' | 'warning';
  label: string;
}

/**
 * Audit a ThemeSpecV4 against WCAG 2.2 AA rules without altering original tokens.
 */
export function validateThemeContrast(spec: ThemeSpecV4): DetailedThemeContrastReport {
  const c = spec.colors;
  const onPrimaryColor = pickHighestContrastInk(c.accent);
  const bgFallback: RgbColor = parseCssColorValue(c.bg) ?? { r: 255, g: 255, b: 255, a: 1 };

  const pairSpecs: CheckSpec[] = [
    // Normal Text (>= 4.5:1)
    {
      id: 'text-on-bg',
      category: 'normal-text',
      foregroundToken: 'colors.text',
      backgroundToken: 'colors.bg',
      foregroundColor: c.text,
      backgroundColor: c.bg,
      requiredRatio: WCAG_AA_NORMAL_TEXT_RATIO,
      severity: 'error',
      label: 'Primary text on slide background',
    },
    {
      id: 'text-on-surface',
      category: 'normal-text',
      foregroundToken: 'colors.text',
      backgroundToken: 'colors.surface',
      foregroundColor: c.text,
      backgroundColor: c.surface,
      requiredRatio: WCAG_AA_NORMAL_TEXT_RATIO,
      severity: 'error',
      label: 'Primary text on card surface',
    },
    {
      id: 'text-on-surface-elevated',
      category: 'normal-text',
      foregroundToken: 'colors.text',
      backgroundToken: 'colors.surfaceElevated',
      foregroundColor: c.text,
      backgroundColor: c.surfaceElevated,
      requiredRatio: WCAG_AA_NORMAL_TEXT_RATIO,
      severity: 'error',
      label: 'Primary text on elevated surface',
    },
    {
      id: 'text-secondary-on-bg',
      category: 'normal-text',
      foregroundToken: 'colors.textSecondary',
      backgroundToken: 'colors.bg',
      foregroundColor: c.textSecondary,
      backgroundColor: c.bg,
      requiredRatio: WCAG_AA_NORMAL_TEXT_RATIO,
      severity: 'error',
      label: 'Secondary text on slide background',
    },
    {
      id: 'muted-on-bg',
      category: 'normal-text',
      foregroundToken: 'colors.muted',
      backgroundToken: 'colors.bg',
      foregroundColor: c.muted,
      backgroundColor: c.bg,
      requiredRatio: WCAG_AA_NORMAL_TEXT_RATIO,
      severity: 'error',
      label: 'Muted text on slide background',
    },
    {
      id: 'muted-on-surface',
      category: 'normal-text',
      foregroundToken: 'colors.muted',
      backgroundToken: 'colors.surface',
      foregroundColor: c.muted,
      backgroundColor: c.surface,
      requiredRatio: WCAG_AA_NORMAL_TEXT_RATIO,
      severity: 'error',
      label: 'Muted text on card surface',
    },

    // Large Text & Display Accent (>= 3.0:1)
    {
      id: 'text-on-bg-secondary',
      category: 'large-text',
      foregroundToken: 'colors.text',
      backgroundToken: 'colors.bgSecondary',
      foregroundColor: c.text,
      backgroundColor: c.bgSecondary,
      requiredRatio: WCAG_AA_LARGE_TEXT_RATIO,
      severity: 'error',
      label: 'Heading text on secondary background',
    },
    {
      id: 'accent-on-bg',
      category: 'large-text',
      foregroundToken: 'colors.accent',
      backgroundToken: 'colors.bg',
      foregroundColor: c.accent,
      backgroundColor: c.bg,
      requiredRatio: WCAG_AA_LARGE_TEXT_RATIO,
      severity: 'error',
      label: 'Accent display ink on slide background',
    },
    {
      id: 'accent-on-surface',
      category: 'large-text',
      foregroundToken: 'colors.accent',
      backgroundToken: 'colors.surface',
      foregroundColor: c.accent,
      backgroundColor: c.surface,
      requiredRatio: WCAG_AA_LARGE_TEXT_RATIO,
      severity: 'error',
      label: 'Accent display ink on card surface',
    },
    {
      id: 'accent-secondary-on-bg',
      category: 'large-text',
      foregroundToken: 'colors.accentSecondary',
      backgroundToken: 'colors.bg',
      foregroundColor: c.accentSecondary,
      backgroundColor: c.bg,
      requiredRatio: WCAG_AA_LARGE_TEXT_RATIO,
      severity: 'warning',
      label: 'Secondary accent on slide background',
    },

    // UI Components & Data Graphics (>= 3.0:1, WCAG 2.2 SC 1.4.11)
    {
      id: 'on-primary-on-accent',
      category: 'ui-component',
      foregroundToken: 'derived.onPrimary',
      backgroundToken: 'colors.accent',
      foregroundColor: onPrimaryColor,
      backgroundColor: c.accent,
      requiredRatio: WCAG_AA_NORMAL_TEXT_RATIO,
      severity: 'error',
      label: 'Button / badge ink on accent fill',
    },
    {
      id: 'line-strong-on-bg',
      category: 'ui-component',
      foregroundToken: 'colors.lineStrong',
      backgroundToken: 'colors.bg',
      foregroundColor: c.lineStrong,
      backgroundColor: c.bg,
      requiredRatio: WCAG_AA_UI_COMPONENT_RATIO,
      severity: 'error',
      label: 'Focus/input border contrast on background',
    },
    {
      id: 'line-strong-on-surface',
      category: 'ui-component',
      foregroundToken: 'colors.lineStrong',
      backgroundToken: 'colors.surface',
      foregroundColor: c.lineStrong,
      backgroundColor: c.surface,
      requiredRatio: WCAG_AA_UI_COMPONENT_RATIO,
      severity: 'warning',
      label: 'Strong border contrast on surface',
    },
    {
      id: 'positive-on-surface',
      category: 'ui-component',
      foregroundToken: 'colors.positive',
      backgroundToken: 'colors.surface',
      foregroundColor: c.positive,
      backgroundColor: c.surface,
      requiredRatio: WCAG_AA_UI_COMPONENT_RATIO,
      severity: 'warning',
      label: 'Success status contrast on surface',
    },
    {
      id: 'warning-on-surface',
      category: 'ui-component',
      foregroundToken: 'colors.warning',
      backgroundToken: 'colors.surface',
      foregroundColor: c.warning,
      backgroundColor: c.surface,
      requiredRatio: WCAG_AA_UI_COMPONENT_RATIO,
      severity: 'warning',
      label: 'Warning status contrast on surface',
    },
    {
      id: 'danger-on-surface',
      category: 'ui-component',
      foregroundToken: 'colors.danger',
      backgroundToken: 'colors.surface',
      foregroundColor: c.danger,
      backgroundColor: c.surface,
      requiredRatio: WCAG_AA_UI_COMPONENT_RATIO,
      severity: 'warning',
      label: 'Error status contrast on surface',
    },
    {
      id: 'surface-vs-bg-distinction',
      category: 'surface-distinction',
      foregroundToken: 'colors.surface',
      backgroundToken: 'colors.bg',
      foregroundColor: c.surface,
      backgroundColor: c.bg,
      requiredRatio: SURFACE_DISTINCTION_MIN_RATIO,
      severity: 'warning',
      label: 'Card surface separation from slide background',
    },
  ];

  const checks: ContrastCheckResult[] = [];
  const failures: ContrastCheckResult[] = [];
  const suggestions: ContrastColorSuggestion[] = [];
  const warnings: string[] = [];

  for (const item of pairSpecs) {
    const rawFg = parseCssColorValue(item.foregroundColor);
    const rawBg = parseCssColorValue(item.backgroundColor);
    if (!rawFg || !rawBg) {
      const result: ContrastCheckResult = {
        id: item.id,
        category: item.category,
        foregroundToken: item.foregroundToken,
        backgroundToken: item.backgroundToken,
        foregroundColor: item.foregroundColor,
        backgroundColor: item.backgroundColor,
        ratio: null,
        requiredRatio: item.requiredRatio,
        passed: false,
        severity: item.severity,
        message: `${item.label}: could not parse CSS color value.`,
      };
      checks.push(result);
      failures.push(result);
      warnings.push(result.message);
      continue;
    }

    const opaqueBg = rawBg.a < 0.999 ? compositeOver(rawBg, bgFallback) : rawBg;
    const ratio = round2(contrastRatio(rawFg, opaqueBg));
    const passed = ratio >= item.requiredRatio;

    const message = passed
      ? `${item.label}: ${ratio.toFixed(2)}:1 (meets ${item.requiredRatio.toFixed(1)}:1).`
      : `${item.label}: ${ratio.toFixed(2)}:1 is below WCAG 2.2 AA ${item.requiredRatio.toFixed(1)}:1 target.`;

    const result: ContrastCheckResult = {
      id: item.id,
      category: item.category,
      foregroundToken: item.foregroundToken,
      backgroundToken: item.backgroundToken,
      foregroundColor: item.foregroundColor,
      backgroundColor: item.backgroundColor,
      ratio,
      requiredRatio: item.requiredRatio,
      passed,
      severity: item.severity,
      message,
    };

    checks.push(result);
    if (!passed) {
      if (item.category === 'surface-distinction' && spec.identity.borderStyle !== 'none') {
        warnings.push(
          `${item.label}: ${ratio.toFixed(2)}:1 is low; rely on ${spec.identity.borderStyle} border (${c.line}) to separate cards from canvas.`,
        );
      } else {
        failures.push(result);
        warnings.push(message);
        const targetToken =
          item.foregroundToken === 'derived.onPrimary'
            ? item.backgroundToken
            : item.foregroundToken;
        const fix =
          item.foregroundToken === 'derived.onPrimary'
            ? suggestAccessibleColor(item.backgroundColor, item.foregroundColor, item.requiredRatio)
            : suggestAccessibleColor(item.foregroundColor, item.backgroundColor, item.requiredRatio);
        if (fix) {
          suggestions.push({
            checkId: item.id,
            token: targetToken,
            againstToken:
              item.foregroundToken === 'derived.onPrimary'
                ? item.foregroundToken
                : item.backgroundToken,
            originalColor:
              item.foregroundToken === 'derived.onPrimary'
                ? item.backgroundColor
                : item.foregroundColor,
            suggestedColor: fix.suggestedColor,
            originalRatio: ratio,
            projectedRatio: fix.projectedRatio,
            targetRatio: item.requiredRatio,
            rationale: `Shift ${targetToken} ${fix.direction} to ${fix.suggestedColor} for ${fix.projectedRatio.toFixed(2)}:1 contrast.`,
          });
        }
      }
    }
  }

  const textOnBgRatio = checks.find((x) => x.id === 'text-on-bg')?.ratio ?? null;
  const textOnSurfaceRatio = checks.find((x) => x.id === 'text-on-surface')?.ratio ?? null;
  const hardFailures = failures.filter((f) => f.severity === 'error');
  const passedCount = checks.filter((x) => x.passed).length;

  return {
    passed: hardFailures.length === 0,
    textOnBgRatio,
    textOnSurfaceRatio,
    warnings,
    standard: 'WCAG-2.2-AA',
    checks,
    failures,
    suggestions,
    summary: {
      total: checks.length,
      passed: passedCount,
      failed: hardFailures.length,
      warnings: warnings.length,
    },
  };
}
