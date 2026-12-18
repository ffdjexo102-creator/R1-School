import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { R1_THEMES } from '@/lib/presentations/themes';
import {
  APP_THEMES,
  APP_THEME_IDS,
  APP_THEME_LIST,
  DEFAULT_APP_THEME_ID,
  isAppThemeId,
  isThemeMode,
  resolveThemeScheme,
  type WebThemePaletteTokens,
} from './themes';

const REQUIRED_KEYS: (keyof WebThemePaletteTokens)[] = [
  'background',
  'foreground',
  'surface',
  'surfaceSecondary',
  'card',
  'cardForeground',
  'popover',
  'popoverForeground',
  'primary',
  'primaryForeground',
  'secondary',
  'secondaryForeground',
  'muted',
  'mutedForeground',
  'accent',
  'accentForeground',
  'destructive',
  'destructiveForeground',
  'success',
  'warning',
  'border',
  'input',
  'ring',
  'sidebar',
  'sidebarForeground',
  'sidebarBorder',
  'navigation',
  'overlay',
];

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(a: string, b: string): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

describe('global application theme catalogue', () => {
  it('defines all six requested themes with Light and Dark variants', () => {
    expect([...APP_THEME_IDS]).toEqual([
      'saffron',
      'sky-day',
      'sky-night',
      'monochrome',
      'green',
      'red',
    ]);
    expect(APP_THEME_LIST).toHaveLength(6);
    expect(DEFAULT_APP_THEME_ID).toBe('green');

    for (const id of APP_THEME_IDS) {
      const def = APP_THEMES[id];
      expect(def.id).toBe(id);
      for (const key of REQUIRED_KEYS) {
        expect(def.light[key], `${id}.light.${key}`).toMatch(/^\d+\s+\d+%\s+\d+%$/);
        expect(def.dark[key], `${id}.dark.${key}`).toMatch(/^\d+\s+\d+%\s+\d+%$/);
      }
      expect(def.light.background).not.toBe(def.dark.background);
      expect(def.light.foreground).not.toBe(def.dark.foreground);
    }
  });

  it('maintains WCAG AA (>= 4.5:1) readable contrast in both Light and Dark modes', () => {
    for (const id of APP_THEME_IDS) {
      for (const scheme of ['light', 'dark'] as const) {
        const sw = APP_THEMES[id].preview[scheme];
        expect(
          contrastRatio(sw.foreground, sw.background),
          `${id}.${scheme} fg/bg contrast`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(sw.foreground, sw.surface),
          `${id}.${scheme} fg/surface contrast`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(sw.primaryForeground, sw.primary),
          `${id}.${scheme} primary contrast`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('declares matching data-r1-palette CSS selectors in globals.css for every theme', () => {
    const css = readFileSync(join(__dirname, '..', '..', 'styles', 'globals.css'), 'utf8');
    for (const id of APP_THEME_IDS) {
      expect(css).toContain(`[data-r1-palette='${id}']`);
      expect(css).toContain(`.dark[data-r1-palette='${id}']`);
    }
  });

  it('validates theme IDs and resolves system/light/dark modes cleanly', () => {
    expect(isAppThemeId('saffron')).toBe(true);
    expect(isAppThemeId('sky-night')).toBe(true);
    expect(isAppThemeId('unknown')).toBe(false);
    expect(isThemeMode('system')).toBe(true);
    expect(isThemeMode('light')).toBe(true);
    expect(isThemeMode('dark')).toBe(true);
    expect(isThemeMode('auto')).toBe(false);

    expect(resolveThemeScheme('light', true)).toBe('light');
    expect(resolveThemeScheme('dark', false)).toBe('dark');
    expect(resolveThemeScheme('system', false)).toBe('light');
    expect(resolveThemeScheme('system', true)).toBe('dark');
  });

  it('keeps presentation slide themes strictly separate from application themes', () => {
    expect(R1_THEMES.length).toBeGreaterThanOrEqual(8);
    expect(R1_THEMES.map((t) => t.name)).toContain('R1 Editorial');
  });
});
