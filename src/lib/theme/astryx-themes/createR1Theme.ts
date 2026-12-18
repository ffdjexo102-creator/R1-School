import { defineTheme, type TokenValue } from '@astryxdesign/core/theme';

type DefineThemeInput = Parameters<typeof defineTheme>[0];

export interface R1ThemeSpec {
  body: [string, string];
  surface: [string, string];
  card: [string, string];
  popover: [string, string];
  muted: [string, string];
  accent: [string, string];
  accentMuted: [string, string];
  onAccent: [string, string];
  textPrimary: [string, string];
  textSecondary: [string, string];
  textDisabled: [string, string];
  textAccent: [string, string];
  iconAccent: [string, string];
  border: [string, string];
  borderEmphasized: [string, string];
  borderControl: [string, string];
}

export const R1_TYPOGRAPHY: NonNullable<DefineThemeInput['typography']> = {
  scale: { base: 14, ratio: 1.2 },
  body: {
    family: 'var(--font-inter)',
    fallbacks: 'Inter, var(--font-arabic), "Noto Kufi Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  heading: {
    family: 'var(--font-inter)',
    fallbacks: 'Inter, var(--font-arabic), "Noto Kufi Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    weights: { 1: 'semibold', 2: 'semibold', 3: 'semibold', 4: 'semibold' },
  },
  code: {
    family: 'ui-monospace',
    fallbacks: '"SF Mono", Monaco, Consolas, monospace',
  },
};

export const R1_RADIUS: NonNullable<DefineThemeInput['radius']> = { base: 4, multiplier: 1 };

export const R1_MOTION: NonNullable<DefineThemeInput['motion']> = {
  fast: 140,
  medium: 280,
  slow: 600,
  ratio: 0.75,
};

export function r1ThemeTokens(spec: R1ThemeSpec): Record<string, TokenValue> {
  return {
    '--color-background-body': spec.body,
    '--color-background-surface': spec.surface,
    '--color-background-card': spec.card,
    '--color-background-popover': spec.popover,
    '--color-background-muted': spec.muted,
    '--color-background-inverted': [spec.textPrimary[0], spec.textPrimary[1]],
    '--color-accent': spec.accent,
    '--color-accent-muted': spec.accentMuted,
    '--color-on-accent': spec.onAccent,
    '--color-text-primary': spec.textPrimary,
    '--color-text-secondary': spec.textSecondary,
    '--color-text-disabled': spec.textDisabled,
    '--color-text-accent': spec.textAccent,
    '--color-icon-primary': spec.textPrimary,
    '--color-icon-secondary': spec.textSecondary,
    '--color-icon-disabled': spec.textDisabled,
    '--color-icon-accent': spec.iconAccent,
    '--color-border': spec.border,
    '--color-border-emphasized': spec.borderEmphasized,
    '--color-border-control': spec.borderControl,
    '--focus-outline-color': 'var(--color-accent)',
    '--focus-outline-width': '2px',
    '--focus-outline-offset': '2px',
    '--radius-inner': '4px',
    '--radius-element': '8px',
    '--radius-container': '12px',
  };
}
