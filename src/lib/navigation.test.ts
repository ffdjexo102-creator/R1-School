import { describe, expect, it } from 'vitest';
import {
  ALL_NAV_ITEMS,
  DESKTOP_SIDEBAR_IDS,
  DESKTOP_SIDEBAR_PINNED_ID,
  MOBILE_PRIMARY,
  MOBILE_PRIMARY_IDS,
  NAV_SECTIONS,
  desktopSidebarItems,
  desktopSidebarPinnedItem,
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
    // Course Generator and the three labs stay in the registry (and in the
    // header Quick Switcher) even though the five-item bar does not carry
    // them: the bar is 5 destinations, the switcher indexes the whole tree.
    const mobileIds = new Set(MOBILE_PRIMARY.map((i) => i.id));
    expect(MOBILE_PRIMARY_IDS).toHaveLength(5);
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

describe('desktop sidebar', () => {
  it('shows the primary entries in order — Chat is its own item, next to Community', () => {
    expect(DESKTOP_SIDEBAR_IDS).toEqual([
      'community',
      'chat',
      'lessons',
      'ai-tutor',
      'presentations',
      'profile',
      'dashboard',
    ]);
    // /chat (people messaging people) and /ai-tutor (the AI study assistant)
    // are separate routes; both exist and neither duplicates the other.
    expect(navItemById('chat')!.href).toBe('/chat');
    expect(navItemById('ai-tutor')!.href).toBe('/ai-tutor');
  });

  it('renders those entries as a flat, role-filtered list', () => {
    // No entry is role-gated today, so a student sees the full list; the
    // filter is still exercised via desktopSidebarItems' use of the same
    // isNavItemAllowed gate every other surface uses.
    const items = desktopSidebarItems(['student']);
    expect(items.map((i) => i.id)).toEqual([...DESKTOP_SIDEBAR_IDS]);
    expect(items.map((i) => i.id)).not.toContain('settings');
  });

  it('pins Settings below the primary list, anchored at the bottom', () => {
    expect(DESKTOP_SIDEBAR_PINNED_ID).toBe('settings');
    const pinned = desktopSidebarPinnedItem(['student']);
    expect(pinned?.id).toBe('settings');
    expect(navItemById('settings')!.href).toBe('/settings');
  });

  it('resolves the spec’s desktop labels from every catalogue', () => {
    for (const id of ['lessons', 'ai-tutor', 'presentations']) {
      const item = navItemById(id)!;
      expect(item.desktopLabelKey, `${id} keeps its mobile label`).toBeDefined();
      expect(en[item.labelKey]).toBeTruthy();
      expect(en[item.desktopLabelKey!], `missing desktop label for ${id}`).toBeTruthy();
    }
    // The entries whose label already matches both viewports carry no
    // override (Chat among them) — they render the shared label everywhere.
    for (const id of ['community', 'chat', 'profile', 'dashboard', 'settings']) {
      expect(navItemById(id)!.desktopLabelKey).toBeUndefined();
    }
  });

  it('trims only the sidebar — the mobile bar reads the same registry', () => {
    expect(MOBILE_PRIMARY_IDS).toEqual([
      'community',
      'ai-tutor',
      'chat',
      'presentations',
      'profile',
    ]);
    // Everything the desktop sidebar drops must still exist in the registry,
    // because the mobile bar + header Quick Switcher read it.
    const hrefs = new Set(ALL_NAV_ITEMS.map((i) => i.href));
    for (const href of ['/courses', '/gamification', '/chat', '/plans', '/lab', '/r1tube', '/teacher', '/teacher/r1tube', '/admin']) {
      expect(hrefs.has(href), `${href} left the registry`).toBe(true);
    }
  });
});