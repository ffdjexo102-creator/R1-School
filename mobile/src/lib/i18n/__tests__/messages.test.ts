/**
 * Catalogue integrity.
 *
 * `fr` and `ar` are typed `Record<MessageKey, string>`, so TypeScript already
 * guarantees *key* coverage. These runtime checks cover what the type system
 * cannot: no blank translations, and — the subtle one — identical `{placeholder}`
 * sets across locales, which is what stops a French string from silently
 * dropping `{name}` and rendering "Bienvenue, ".
 */

import { describe, expect, it } from '@jest/globals';

import { interpolate } from '../provider';
import { ar, catalogues, en, fr, type MessageKey } from '../messages';

const enKeys = Object.keys(en) as MessageKey[];

function placeholders(template: string): string[] {
  return [...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

describe('catalogues', () => {
  it('exposes all three locales', () => {
    expect(Object.keys(catalogues).sort()).toEqual(['ar', 'en', 'fr']);
  });

  it('translates every English key in French and Arabic', () => {
    expect(Object.keys(fr).sort()).toEqual([...enKeys].sort());
    expect(Object.keys(ar).sort()).toEqual([...enKeys].sort());
  });

  it.each([
    ['fr', fr],
    ['ar', ar],
  ])('has no blank values in %s', (_name, catalogue) => {
    for (const key of enKeys) {
      expect(typeof catalogue[key]).toBe('string');
      expect(catalogue[key].trim()).not.toBe('');
    }
  });

  it('keeps placeholders identical across locales', () => {
    const mismatches: string[] = [];
    for (const key of enKeys) {
      const expected = placeholders(en[key]).join(',');
      for (const [name, catalogue] of [
        ['fr', fr],
        ['ar', ar],
      ] as const) {
        const actual = placeholders(catalogue[key]).join(',');
        if (actual !== expected) {
          mismatches.push(`${name}:${key} expected{${expected}} got{${actual}}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

describe('interpolate', () => {
  it('replaces known placeholders', () => {
    expect(interpolate('Hello {name}', { name: 'Ada' })).toBe('Hello Ada');
  });

  it('replaces every occurrence', () => {
    expect(interpolate('{n} of {n}', { n: 3 })).toBe('3 of 3');
  });

  it('leaves unknown placeholders visible instead of printing undefined', () => {
    expect(interpolate('Hello {name}', {})).toBe('Hello {name}');
    expect(interpolate('{a} {b}', { a: 'x' })).toBe('x {b}');
  });

  it('returns the template untouched when no values are supplied', () => {
    expect(interpolate('Hello {name}')).toBe('Hello {name}');
  });

  it('stringifies numbers', () => {
    expect(interpolate('{n} minutes', { n: 12 })).toBe('12 minutes');
  });

  it('does not treat a numeric-zero value as missing', () => {
    expect(interpolate('{n}', { n: 0 })).toBe('0');
  });
});