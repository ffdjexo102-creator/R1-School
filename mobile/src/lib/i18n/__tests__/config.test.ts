/**
 * Locale resolution and direction.
 *
 * These pure functions decide what language the app opens in and whether the
 * layout mirrors. They are the exact code path Arabic RTL depends on, so they
 * are tested directly rather than through a rendered tree.
 */

import { describe, expect, it } from '@jest/globals';

import {
  DEFAULT_LOCALE,
  LOCALES,
  LOCALE_META,
  dirFor,
  isRtl,
  normalizeLocale,
  resolveDeviceLocale,
} from '../config';

describe('normalizeLocale', () => {
  it('accepts exact locale ids, case-insensitively', () => {
    expect(normalizeLocale('en')).toBe('en');
    expect(normalizeLocale('FR')).toBe('fr');
    expect(normalizeLocale('Ar')).toBe('ar');
  });

  it('takes the base subtag of a regional tag', () => {
    expect(normalizeLocale('fr-CA')).toBe('fr');
    expect(normalizeLocale('ar-EG')).toBe('ar');
    expect(normalizeLocale('en_US')).toBe('en');
  });

  it('trims surrounding whitespace', () => {
    expect(normalizeLocale('  fr  ')).toBe('fr');
  });

  it('returns null for unsupported or missing values', () => {
    expect(normalizeLocale('de')).toBeNull();
    expect(normalizeLocale('')).toBeNull();
    expect(normalizeLocale(null)).toBeNull();
    expect(normalizeLocale(undefined)).toBeNull();
  });
});

describe('resolveDeviceLocale', () => {
  it('picks the first supported device tag in order', () => {
    expect(resolveDeviceLocale(['de-DE', 'fr-FR', 'ar'])).toBe('fr');
    expect(resolveDeviceLocale(['ar-SA'])).toBe('ar');
  });

  it('falls back to the default when nothing matches', () => {
    expect(resolveDeviceLocale(['de', 'es'])).toBe(DEFAULT_LOCALE);
    expect(resolveDeviceLocale([])).toBe(DEFAULT_LOCALE);
    expect(resolveDeviceLocale(null)).toBe(DEFAULT_LOCALE);
    expect(resolveDeviceLocale(undefined)).toBe(DEFAULT_LOCALE);
  });
});

describe('direction', () => {
  it('marks only Arabic as right-to-left', () => {
    expect(isRtl('ar')).toBe(true);
    expect(isRtl('en')).toBe(false);
    expect(isRtl('fr')).toBe(false);
  });

  it('resolves a direction for regional tags and unknown input', () => {
    expect(dirFor('ar-EG')).toBe('rtl');
    expect(dirFor('fr')).toBe('ltr');
    expect(dirFor('de')).toBe('ltr'); // unknown → default direction
    expect(dirFor(null)).toBe('ltr');
  });
});

describe('locale metadata', () => {
  it('covers every declared locale exactly once', () => {
    expect(Object.keys(LOCALE_META).sort()).toEqual([...LOCALES].sort());
  });

  it('gives each locale an endonym, an English name, a tag and an Intl code', () => {
    for (const locale of LOCALES) {
      const meta = LOCALE_META[locale];
      expect(meta.label.trim()).not.toBe('');
      expect(meta.englishName.trim()).not.toBe('');
      expect(meta.htmlLang.trim()).not.toBe('');
      expect(meta.intl.trim()).not.toBe('');
    }
  });

  it("uses the language's own name as the label (which only coincides with English for English)", () => {
    expect(LOCALE_META.en.label).toBe(LOCALE_META.en.englishName);
    expect(LOCALE_META.fr.label).not.toBe(LOCALE_META.fr.englishName);
    expect(LOCALE_META.ar.label).not.toBe(LOCALE_META.ar.englishName);
  });

  it('has a distinct endonym per locale', () => {
    const labels = LOCALES.map((l) => LOCALE_META[l].label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});