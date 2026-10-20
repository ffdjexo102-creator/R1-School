import { describe, expect, it } from 'vitest';
import {
  MOBILE_BAR_HEIGHT_PX,
  MOBILE_MIN_TOUCH_PX,
  filterNavItems,
  isFullScreenMobileSurface,
  mobileBarVisible,
  mobilePrimaryItems,
  prefersReducedMotion,
  searchableNavItems,
} from './mobile-navigation';
import { ALL_NAV_ITEMS, MOBILE_PRIMARY_IDS } from './navigation';
import { en } from './i18n/messages.en';

const label = (item: { labelKey: keyof typeof en }) => en[item.labelKey];

describe('mobile bottom bar configuration', () => {
  it('shows exactly the five agreed destinations, in order', () => {
    expect([...MOBILE_PRIMARY_IDS]).toEqual([
      'community',
      'ai-tutor',
      'chat',
      'presentations',
      'profile',
    ]);
    expect(mobilePrimaryItems(['student']).map((i) => i.id)).toEqual([...MOBILE_PRIMARY_IDS]);
  });

  it('keeps the bar a thumb-sized row (56px ≥ the 44px touch floor)', () => {
    expect(MOBILE_BAR_HEIGHT_PX).toBeGreaterThanOrEqual(MOBILE_MIN_TOUCH_PX);
  });

  it('shows every bar slot to students, staff and signed-out visitors alike', () => {
    // All five are ungated in the registry, so the bar can never collapse to
    // four/fewer items for a legitimate user.
    expect(mobilePrimaryItems(undefined)).toHaveLength(5);
    expect(mobilePrimaryItems(['student'])).toHaveLength(5);
    expect(mobilePrimaryItems(['teacher', 'admin'])).toHaveLength(5);
  });

  it('maps every id to a real registry route (no invented destinations)', () => {
    const hrefs = new Map(ALL_NAV_ITEMS.map((i) => [i.id, i.href]));
    expect(mobilePrimaryItems(['admin']).map((i) => i.href)).toEqual([
      '/community',
      '/ai-tutor',
      '/chat',
      '/presentations',
      '/profile',
    ]);
    for (const id of MOBILE_PRIMARY_IDS) {
      expect(hrefs.get(id), `${id} missing from the registry`).toBeTruthy();
    }
  });
});

describe('mobile bar visibility policy', () => {
  it('shows the bar on the standard app pages', () => {
    for (const pathname of [
      '/dashboard',
      '/community',
      '/chat',
      '/presentations',
      '/profile',
      '/lessons',
      '/courses',
      '/r1tube',
      '/gamification',
    ]) {
      expect(mobileBarVisible(pathname, false), `${pathname} should show the bar`).toBe(true);
    }
  });

  it('hides it on full-viewport surfaces that ship their own way out', () => {
    for (const pathname of [
      '/ai-tutor',
      '/lab',
      '/lab/circuits',
      '/lab/cad',
      '/lab/destruction',
      '/presentations/abc123',
    ]) {
      expect(mobileBarVisible(pathname, false), `${pathname} should hide the bar`).toBe(false);
    }
  });

  it('keeps the Presentation Studio LIST visible — only the editor is full-screen', () => {
    expect(isFullScreenMobileSurface('/presentations')).toBe(false);
    expect(mobileBarVisible('/presentations', false)).toBe(true);
    expect(isFullScreenMobileSurface('/presentations/abc123')).toBe(true);
  });

  it('does not confuse a prefix lookalike with an editor route', () => {
    expect(isFullScreenMobileSurface('/presentations-archive')).toBe(false);
    expect(isFullScreenMobileSurface('/laboratory')).toBe(false);
  });

  it('honours a page-driven hide (an open Chat conversation)', () => {
    expect(mobileBarVisible('/chat', true)).toBe(false);
  });

  it('never renders before the pathname resolves', () => {
    expect(mobileBarVisible(null, false)).toBe(false);
  });
});

describe('mobile search index', () => {
  it('reaches nested routes, not just top-level sections', () => {
    const ids = searchableNavItems(['student']).map((i) => i.id);
    for (const nested of ['lab-circuits', 'lab-cad', 'lab-destruction']) {
      expect(ids).toContain(nested);
    }
  });

  it('gates staff routes exactly like the sidebar', () => {
    const studentIds = searchableNavItems(['student']).map((i) => i.id);
    expect(studentIds).not.toContain('teacher');
    expect(studentIds).not.toContain('admin');
    const adminIds = searchableNavItems(['admin']).map((i) => i.id);
    expect(adminIds).toContain('admin');
  });

  it('returns the full directory on an empty query', () => {
    const items = searchableNavItems(['student']);
    expect(filterNavItems(items, '   ', label)).toBe(items);
  });

  it('matches translated labels, ids, and href segments', () => {
    const items = searchableNavItems(['student']);
    expect(filterNavItems(items, 'circ', label).map((i) => i.id)).toContain('lab-circuits');
    expect(filterNavItems(items, 'prog', label).map((i) => i.id)).toContain('progress');
    expect(filterNavItems(items, 'DASHBOARD', label).map((i) => i.id)).toContain('dashboard');
  });

  it('requires every term to match', () => {
    const items = searchableNavItems(['student']);
    expect(filterNavItems(items, 'lab circuits', label).map((i) => i.id)).toContain('lab-circuits');
    expect(filterNavItems(items, 'lab plans', label)).toHaveLength(0);
  });

  it('never invents routes outside the registry', () => {
    const hrefs = new Set(ALL_NAV_ITEMS.map((i) => i.href));
    for (const item of searchableNavItems(['admin', 'teacher', 'student'])) {
      expect(hrefs.has(item.href)).toBe(true);
    }
  });
});

describe('prefersReducedMotion', () => {
  it('is safe without a window (server render)', () => {
    expect(prefersReducedMotion()).toBe(false);
  });
});
