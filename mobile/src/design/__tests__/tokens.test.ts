/**
 * Design-token invariants.
 *
 * The theme is the app's visual contract, so the tests assert the things a
 * screen relies on: both schemes define the same keys, no value is empty, and
 * the scales stay ordered. These catch the classic drift bugs (a colour added to
 * light but forgotten in dark, a spacing step inserted out of order).
 */

import { describe, expect, it } from '@jest/globals';

import {
  darkTheme,
  familyForVariant,
  fontFamily,
  hitTarget,
  lightTheme,
  layout,
  radius,
  spacing,
  themes,
  type,
} from '../tokens';

describe('theme completeness', () => {
  it('defines the same keys in light and dark', () => {
    expect(Object.keys(lightTheme).sort()).toEqual(Object.keys(darkTheme).sort());
  });

  it('has no empty colour values in either scheme', () => {
    for (const theme of [lightTheme, darkTheme]) {
      for (const [key, value] of Object.entries(theme)) {
        if (key === 'scheme') continue;
        expect(typeof value).toBe('string');
        expect(String(value).trim()).not.toBe('');
      }
    }
  });

  it('reports its own scheme', () => {
    expect(lightTheme.scheme).toBe('light');
    expect(darkTheme.scheme).toBe('dark');
    expect(themes.light).toBe(lightTheme);
    expect(themes.dark).toBe(darkTheme);
  });

  it('keeps text and background distinct in both schemes', () => {
    for (const theme of [lightTheme, darkTheme]) {
      expect(theme.text).not.toBe(theme.background);
      expect(theme.surface).not.toBe(theme.background);
    }
  });
});

describe('scales', () => {
  it('keeps the spacing scale strictly increasing', () => {
    const steps = Object.values(spacing);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]).toBeGreaterThan(steps[i - 1]);
    }
  });

  it('keeps the radius scale strictly increasing', () => {
    const steps = Object.values(radius);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]).toBeGreaterThan(steps[i - 1]);
    }
  });

  it('never offers a touch target below the 44pt minimum', () => {
    expect(hitTarget.min).toBeGreaterThanOrEqual(44);
    expect(hitTarget.comfortable).toBeGreaterThanOrEqual(hitTarget.min);
  });

  it('gives every type variant a font size and a line height >= its size', () => {
    for (const [name, style] of Object.entries(type)) {
      expect(style.fontSize).toBeGreaterThan(0);
      expect(style.lineHeight).toBeGreaterThanOrEqual(style.fontSize);
      expect(['400', '500', '600', '700']).toContain(style.fontWeight);
      expect(familyForVariant(name as keyof typeof type)).toBeTruthy();
    }
  });

  it('reserves the serif face for display-tier styles only', () => {
    expect(familyForVariant('display')).toBe(fontFamily.serif);
    expect(familyForVariant('title')).toBe(fontFamily.serif);
    expect(familyForVariant('metric')).toBe(fontFamily.serif);
    expect(familyForVariant('body')).toBe(fontFamily.sans);
    expect(familyForVariant('kicker')).toBe(fontFamily.sans);
  });

  it('caps tablet content width so line length stays readable', () => {
    expect(layout.maxContentWidth).toBeGreaterThan(0);
    expect(layout.maxContentWidth).toBeLessThanOrEqual(760);
  });
});