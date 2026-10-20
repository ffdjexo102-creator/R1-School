// ─── R1 University: mobile navigation helpers ────────────────────────────────
// Pure, UI-free logic for the shared mobile shell. The five-item bottom bar,
// the header Quick Switcher, and every page that needs to hide the bar all
// build on these facts:
//
//   1. The bar shows exactly MOBILE_PRIMARY_IDS (5) destinations — Community,
//      AI Assistance, Chat, Presentation Generator, Profile. No more, so the
//      bar can never overcrowd a 320px phone.
//   2. Search indexes every authorized registry item — including items nested
//      under other sections (e.g. /lab/circuits under /lab) — so nothing is
//      reachable on desktop but stranded on mobile.
//   3. Whether the bar is VISIBLE is a navigation policy, not a CSS accident:
//      full-viewport surfaces (the assistant conversation, the labs, the
//      presentation editor) hide it, and pages can request a temporary hide
//      through `useHideMobileBottomNav` (an open Chat conversation).
//
// Roles come from `useAuth().user.roles` and flow through `isNavItemAllowed`,
// the same gate the desktop sidebar uses. No second source of truth.

import {
  ALL_NAV_ITEMS,
  MOBILE_PRIMARY_IDS,
  isNavItemAllowed,
  navItemById,
  type NavItem,
} from '@/lib/navigation';

/** Touch-target floor for every mobile nav / switcher control (px). */
export const MOBILE_MIN_TOUCH_PX = 44;

/** Bar row height (px) — must stay in sync with `.mobile-bottom-nav` CSS. */
export const MOBILE_BAR_HEIGHT_PX = 56;

/** The bar's items the current roles may see, in display order. */
export function mobilePrimaryItems(roles: readonly string[] | undefined): NavItem[] {
  return MOBILE_PRIMARY_IDS.map((id) => navItemById(id))
    .filter((i): i is NavItem => Boolean(i))
    .filter((i) => isNavItemAllowed(i, roles));
}

/**
 * Every item the current roles may see, flattened across sections — the Quick
 * Switcher index. Nested routes (lab/circuits, lab/cad, lab/destruction,
 * teacher/r1tube, r1tube/*) are included exactly like top-level ones.
 */
export function searchableNavItems(roles: readonly string[] | undefined): NavItem[] {
  return ALL_NAV_ITEMS.filter((i) => isNavItemAllowed(i, roles));
}

function normalize(s: string): string {
  return s.trim().toLowerCase();
}

/**
 * Filter already-authorized items by free text. Matches the resolved (already
 * translated) label, the item id, and each href segment, so "circ" finds
 * Circuit Lab, "prog" finds Progress, and "/lab" finds the whole lab family.
 * Empty queries return the full list — the switcher doubles as a directory.
 */
export function filterNavItems(
  items: NavItem[],
  query: string,
  resolveLabel: (item: NavItem) => string,
): NavItem[] {
  const q = normalize(query);
  if (!q) return items;
  const terms = q.split(/\s+/);
  return items.filter((item) => {
    const hay = normalize(
      [resolveLabel(item), item.id.replace(/-/g, ' '), item.href.replace(/\//g, ' ')].join(' '),
    );
    return terms.every((term) => hay.includes(term));
  });
}

/**
 * Routes that own the entire phone viewport — a focused conversation, a lab
 * canvas, or the presentation editor. The bottom bar stays hidden there so the
 * surface keeps the full height; each of those screens already ships its own
 * way out (Chat back, presentation "All presentations" link, the labs' file
 * menu / browser history, the assistant's Back control).
 */
export function isFullScreenMobileSurface(pathname: string | null): boolean {
  if (!pathname) return false;
  if (pathname === '/ai-tutor') return true; // full-screen assistant conversation
  if (pathname === '/lab' || pathname.startsWith('/lab/')) return true; // lab workspaces
  if (pathname.startsWith('/presentations/')) return true; // studio editor (not the list)
  return false;
}

/**
 * Whether the five-item bottom bar renders for the current navigation state.
 * `hideRequested` is the page-driven flag (`useHideMobileBottomNav`) used for
 * state-based full-screen surfaces — e.g. an open Chat conversation — that a
 * route alone cannot express.
 */
export function mobileBarVisible(
  pathname: string | null,
  hideRequested: boolean,
): boolean {
  if (!pathname) return false;
  if (hideRequested) return false;
  return !isFullScreenMobileSurface(pathname);
}

/** `true` when the OS asks for motion to be minimized. Safe on the server. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
