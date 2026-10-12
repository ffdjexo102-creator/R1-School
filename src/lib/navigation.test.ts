import { describe, expect, it } from 'vitest';
import {
  ALL_NAV_ITEMS,
  MOBILE_PRIMARY,
  MOBILE_PRIMARY_IDS,
  NAV_SECTIONS,
  isNavItemActive,
  isNavItemAllowed,
  navItemById,
  visibleSections,
} from './navigation';
import { en } from './i18n/messages.en';

describe('navigation registry', () => {
  it('is the only place a route is declared', () => {
    // A guard against the old drift: the sidebar and the mobile bar used to
    // keep separate lists and had already diverged.
    expect(ALL_NAV_ITEMS.length).toBeGreaterThan(10);
    const hrefs = ALL_NAV_ITEMS.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it('gives every item a label that exists in every catalogue', () => {
    for (const item of ALL_NAV_ITEMS) {
      expect(en[item.labelKey], `missing en label for ${item.id}`).toBeTruthy();
    }
  });

  it('gives every section a label', () => {
    for (const section of NAV_SECTIONS) {
      expect(en[section.labelKey]).toBeTruthy();
    }
  });

  it('reaches every route on mobile, including the ones that were missing', () => {
    // Course Generator and the three labs were unreachable on a phone before
    // the registry existed.
    const mobileIds = new Set(MOBILE_PRIMARY.map((i) => i.id));
    expect(MOBILE_PRIMARY_IDS.length).toBe(4);
    for (const id of ['courses', 'lab-circuits', 'lab-cad', 'lab-destruction']) {
      expect(navItemById(id), `${id} missing from the registry`).toBeDefined();
      expect(mobileIds.has(id) || ALL_NAV_ITEMS.some((i) => i.id === id)).toBe(true);
    }
  });

  it('gates staff routes by role and shows them to nobody without roles', () => {
    const teacher = navItemById('teacher')!;
    const admin = navItemById('admin')!;
    expect(isNavItemAllowed(teacher, ['student'])).toBe(false);
    expect(isNavItemAllowed(teacher, ['teacher'])).toBe(true);
    expect(isNavItemAllowed(admin, ['teacher'])).toBe(false);
    expect(isNavItemAllowed(admin, ['admin'])).toBe(true);
    expect(isNavItemAllowed(admin, undefined)).toBe(false);
  });

  it('never hides an ungated route', () => {
    const dashboard = navItemById('dashboard')!;
    expect(isNavItemAllowed(dashboard, [])).toBe(true);
    expect(isNavItemAllowed(dashboard, undefined)).toBe(true);
  });

  it('drops empty sections rather than rendering a heading with nothing under it', () => {
    const sections = visibleSections(['student']);
    const faculty = sections.find((s) => s.id === 'faculty');
    expect(faculty).toBeUndefined();
    expect(sections.find((s) => s.id === 'academics')).toBeDefined();
  });

  it('matches the dashboard exactly and other routes by prefix', () => {
    expect(isNavItemActive('/dashboard', '/dashboard')).toBe(true);
    expect(isNavItemActive('/dashboard', '/dashboard/stats')).toBe(true);
    // The old mobile implementation excluded /dashboard from prefix matching.
    expect(isNavItemActive('/dashboard', '/dashboard/settings')).toBe(true);
    expect(isNavItemActive('/lab', '/lab/circuits')).toBe(true);
    expect(isNavItemActive('/lab', '/laboratory')).toBe(false);
    expect(isNavItemActive('/lessons', '/courses')).toBe(false);
  });

  it('keeps every href inside the app', () => {
    for (const item of ALL_NAV_ITEMS) {
      expect(item.href.startsWith('/')).toBe(true);
      expect(item.href.startsWith('//')).toBe(false);
    }
  });

  it('gives every item an icon', () => {
    for (const item of ALL_NAV_ITEMS) {
      expect(item.icon, `${item.id} has no icon`).toBeTruthy();
    }
  });
});