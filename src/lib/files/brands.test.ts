import { describe, expect, it } from 'vitest';
import { brandToThemeTokens, isColor, validateBrandPayload } from './brands';

describe('isColor', () => {
  it('accepts #rgb and #rrggbb, rejects others', () => {
    expect(isColor('#fff')).toBe(true);
    expect(isColor('#1a2b3c')).toBe(true);
    expect(isColor('#1A2B3C')).toBe(true);
    expect(isColor('red')).toBe(false);
    expect(isColor('#zzzzzz')).toBe(false);
    expect(isColor('#12345')).toBe(false);
    expect(isColor(42)).toBe(false);
  });
});

describe('validateBrandPayload', () => {
  it('accepts a complete valid payload', () => {
    const v = validateBrandPayload({
      name: 'R1 University',
      logos: ['file-1'],
      primaryColor: '#0055ff',
      secondaryColor: '#999',
      palette: ['#0055ff', '#00cc88'],
      fonts: { heading: 'Inter', body: 'Inter' },
      typography: { headingSize: 48, bodySize: 20 },
      background: 'light',
      guidelines: 'Always use primary for headings.',
    });
    expect(v.ok).toBe(true);
    expect(v.value?.name).toBe('R1 University');
    expect(v.value?.palette).toEqual(['#0055ff', '#00cc88']);
  });

  it('rejects missing name and bad colors', () => {
    const v = validateBrandPayload({ name: '  ', primaryColor: 'blue' });
    expect(v.ok).toBe(false);
    expect(v.errors.join()).toMatch(/name is required/i);
    expect(v.errors.join()).toMatch(/hex color/i);
  });

  it('truncates oversized fields instead of rejecting', () => {
    const v = validateBrandPayload({ name: 'Ok', guidelines: 'x'.repeat(3000), background: 'y'.repeat(600) });
    expect(v.ok).toBe(true);
    expect(v.value!.guidelines.length).toBeLessThanOrEqual(2000);
    expect(v.value!.background.length).toBeLessThanOrEqual(500);
  });
});

describe('brandToThemeTokens', () => {
  it('maps brand fields to tokens', () => {
    const v = validateBrandPayload({
      name: 'B',
      primaryColor: '#0055ff',
      secondaryColor: '#00cc88',
      palette: ['#111111'],
      fonts: { heading: 'Inter' },
      background: 'dark',
    });
    const tokens = brandToThemeTokens(v.value!);
    expect(tokens['--r1-brand-primary']).toBe('#0055ff');
    expect(tokens['--r1-brand-secondary']).toBe('#00cc88');
    expect(tokens['--r1-brand-color-1']).toBe('#111111');
    expect(tokens['--r1-font-heading']).toBe('Inter');
    expect(tokens['--r1-bg']).toBe('dark');
  });
});
