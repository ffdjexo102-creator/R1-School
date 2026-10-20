import { describe, expect, it } from 'vitest';
import { ALL_NAV_ITEMS, MOBILE_PRIMARY, isNavItemActive, navItemById, visibleSections } from '@/lib/navigation';

/**
 * The Presentation Studio entry must be discoverable on both the desktop
 * sidebar and the mobile "More" sheet, and must not disturb the existing items
 * or their active-state helpers.
 *
 * This used to assert on the text of two hardcoded arrays, which is why the two
 * surfaces were able to drift apart unnoticed. Navigation now lives in one
 * registry that both components render, so the guarantees are asserted against
 * that registry — which is a stronger test than the string matching it replaces:
 * it would catch a route that exists but is hidden from mobile.
 */
describe('Presentation Studio navigation entry', () => {
  it('declares the entry with the existing icon convention', () => {
    const studio = navItemById('presentations');
    expect(studio).toBeDefined();
    expect(studio?.href).toBe('/presentations');
    expect(studio?.labelKey).toBe('nav.presentations');
    expect(studio?.icon).toBeTruthy();
  });

  it('sits with the other main learning/workspace items, above Progress', () => {
    const academics = visibleSections(undefined).find((s) => s.id === 'academics');
    const hrefs = academics?.items.map((i) => i.href) ?? [];
    expect(hrefs).toContain('/presentations');
    expect(hrefs.indexOf('/presentations')).toBeGreaterThan(hrefs.indexOf('/lab'));
    expect(hrefs.indexOf('/presentations')).toBeLessThan(hrefs.indexOf('/gamification'));
  });

  it('is one of the five primary mobile destinations', () => {
    expect(ALL_NAV_ITEMS.map((i) => i.id)).toContain('presentations');
    // Five bar slots — the presentation editor is a primary destination now,
    // and the header Quick Switcher still reaches everything else.
    expect(MOBILE_PRIMARY).toHaveLength(5);
    expect(MOBILE_PRIMARY.map((i) => i.id)).toContain('presentations');
  });

  it('keeps the existing active-state detection and role gating untouched', () => {
    expect(isNavItemActive('/presentations', '/presentations')).toBe(true);
    expect(isNavItemActive('/presentations', '/presentations/x')).toBe(true);
    // No role gate on this entry: visible to every authenticated user.
    const studio = navItemById('presentations')!;
    expect(studio.allowed).toBeUndefined();
    expect(studio.beta).toBeUndefined();
  });

  it('preserves every pre-existing navigation destination', () => {
    const hrefs = new Set(ALL_NAV_ITEMS.map((i) => i.href));
    for (const href of [
      '/dashboard', '/lessons', '/lab', '/gamification', '/plans', '/ai-tutor',
      '/chat', '/community', '/profile', '/settings', '/teacher', '/admin',
      '/presentations', '/lab/circuits', '/lab/cad', '/lab/destruction',
    ]) {
      expect(hrefs.has(href), `missing ${href}`).toBe(true);
    }
  });
});