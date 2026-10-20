// ─── R1 University: navigation registry ──────────────────────────────────────
// ONE definition of the site's navigation, consumed by the desktop sidebar, the
// five-item mobile bottom bar, the header Quick Switcher and the command
// surfaces.
//
// Before this file the sidebar and the mobile bar each kept their own
// hand-maintained list, and they had already drifted:
//
//     route            sidebar          mobile bar
//     /lessons         Lessons          Learn
//     /ai-tutor        Study Assistant  Assist
//     /profile         Profile          My Profile
//     /courses         Course Generator MISSING
//     /lab/circuits    Circuit Lab      MISSING
//
// So the same product was called four different things depending on the
// viewport, and two whole destinations were unreachable on mobile. A registry
// makes that class of bug impossible: a label exists once.
//
// Labels are translation KEYS, resolved with `t()`. Each locale's own name for
// a language is an endonym and is deliberately not translated.

import {
  BookOpen,
  BookOpenCheck,
  Boxes,
  ClipboardCheck,
  Clapperboard,
  CreditCard,
  DraftingCompass,
  FlaskConical,
  GraduationCap,
  LayoutDashboard,
  MessageSquare,
  MonitorPlay,
  Presentation,
  Settings as SettingsIcon,
  Shield,
  Sparkles,
  User,
  Users,
  Award,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { MessageKey } from '@/lib/i18n/provider';

export type NavSectionId = 'academics' | 'laboratories' | 'account' | 'faculty';

export interface NavItem {
  id: string;
  href: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  /** Roles allowed to see the item. Absent means everyone. */
  allowed?: readonly string[];
  /** Shows the small AI badge in the sidebar. */
  isAI?: boolean;
  /** Shows the "In dev" badge. */
  beta?: boolean;
  /** Only in the sidebar; too deep or too long for a phone bar. */
  sidebarOnly?: boolean;
  /**
   * Desktop-only label override. The desktop sidebar uses the spec's full
   * feature names ("Lessons Generator"), while the phone bar keeps its short
   * labels ("Lessons") — same route, one registry, two catalogued names.
   */
  desktopLabelKey?: MessageKey;
}

export interface NavSection {
  id: NavSectionId;
  labelKey: MessageKey;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    id: 'academics',
    labelKey: 'nav.section.academics',
    items: [
      { id: 'dashboard', href: '/dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard },
      { id: 'lessons', href: '/lessons', labelKey: 'nav.lessons', desktopLabelKey: 'nav.lessonsGenerator', icon: GraduationCap },
      { id: 'courses', href: '/courses', labelKey: 'nav.courses', icon: Sparkles },
      { id: 'lab', href: '/lab', labelKey: 'nav.lab', icon: FlaskConical },
      { id: 'presentations', href: '/presentations', labelKey: 'nav.presentations', desktopLabelKey: 'nav.presentationGenerator', icon: Presentation },
      { id: 'r1tube', href: '/r1tube', labelKey: 'nav.r1tube', icon: MonitorPlay },
      { id: 'progress', href: '/gamification', labelKey: 'nav.progress', icon: Award },
      { id: 'plans', href: '/plans', labelKey: 'nav.plans', icon: CreditCard },
      { id: 'ai-tutor', href: '/ai-tutor', labelKey: 'nav.aiTutor', desktopLabelKey: 'nav.aiAssistChat', icon: BookOpenCheck, isAI: true },
      { id: 'chat', href: '/chat', labelKey: 'nav.chat', icon: MessageSquare },
      { id: 'community', href: '/community', labelKey: 'nav.community', icon: Users },
    ],
  },
  {
    id: 'laboratories',
    labelKey: 'nav.section.laboratories',
    items: [
      { id: 'lab-circuits', href: '/lab/circuits', labelKey: 'nav.labCircuits', icon: Zap },
      { id: 'lab-cad', href: '/lab/cad', labelKey: 'nav.labCad', icon: DraftingCompass },
      { id: 'lab-destruction', href: '/lab/destruction', labelKey: 'nav.labDestruction', icon: Boxes, beta: true },
    ],
  },
  {
    id: 'account',
    labelKey: 'nav.section.account',
    items: [
      { id: 'profile', href: '/profile', labelKey: 'nav.profile', icon: User },
      { id: 'settings', href: '/settings', labelKey: 'nav.settings', icon: SettingsIcon },
    ],
  },
  {
    id: 'faculty',
    labelKey: 'nav.section.faculty',
    items: [
      {
        id: 'teacher',
        href: '/teacher',
        labelKey: 'nav.teacher',
        icon: ClipboardCheck,
        allowed: ['teacher', 'admin', 'super_admin'],
      },
      {
        id: 'r1tube-studio',
        href: '/teacher/r1tube',
        labelKey: 'nav.r1tubeStudio',
        icon: Clapperboard,
        allowed: ['teacher', 'admin', 'super_admin'],
      },
      {
        id: 'admin',
        href: '/admin',
        labelKey: 'nav.admin',
        icon: Shield,
        allowed: ['admin', 'super_admin'],
      },
    ],
  },
];

/** Every item, flattened, for validation and reuse. */
export const ALL_NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((s) => s.items);

/**
 * The phone bottom bar: exactly five icon-only destinations, in display
 * order — Community, AI Assistance, Chat, Presentation Generator, Profile.
 * It reads from the same registry the desktop sidebar uses, so labels and
 * icons cannot drift between viewports.
 *
 * Everything else stays reachable on mobile through in-page integrations
 * (R1Tube inside Community, Lessons Generator inside AI Assistance, Course
 * Generator inside Lessons, Progress inside Profile, staff dashboards inside
 * Settings) and through the header Quick Switcher, which indexes every
 * authorized registry item — including nested routes (labs, r1tube/*).
 */
export const MOBILE_PRIMARY_IDS = [
  'community',
  'ai-tutor',
  'chat',
  'presentations',
  'profile',
] as const;

/**
 * The desktop sidebar's primary list, in display order. Chat is its own
 * independent entry (direct messages between people) and sits next to
 * Community, but is deliberately NOT merged into it — two destinations.
 * Settings is absent here on purpose: the sidebar pins it to the bottom of
 * the column (DESKTOP_SIDEBAR_PINNED_ID) rather than between Dashboard and
 * the user card. Everything else in the registry keeps desktop reachability
 * through in-page integrations instead of a sidebar row: the Course Generator
 * is entered from Lessons, Progress from the Profile, the staff dashboards
 * from Settings, and R1Tube Studio from the Teacher Dashboard. On mobile the
 * full registry stays reachable (five-item bar + header Quick Switcher +
 * in-page integrations), so nothing is lost by trimming this list.
 */
export const DESKTOP_SIDEBAR_IDS = [
  'community',
  'chat',
  'lessons',
  'ai-tutor',
  'presentations',
  'profile',
  'dashboard',
] as const;

/**
 * The one sidebar entry pinned below the primary list, anchored to the bottom
 * of the column (above the user footer). Kept in the registry so the sidebar,
 * the mobile surfaces and the tests read the same item object.
 */
export const DESKTOP_SIDEBAR_PINNED_ID = 'settings';

export function isNavItemAllowed(item: NavItem, roles: readonly string[] | undefined): boolean {
  if (!item.allowed) return true;
  if (!roles || roles.length === 0) return false;
  return item.allowed.some((r) => roles.includes(r));
}

export function visibleSections(roles: readonly string[] | undefined): NavSection[] {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => isNavItemAllowed(item, roles)),
  })).filter((section) => section.items.length > 0);
}

/**
 * The desktop sidebar's primary rows: the DESKTOP_SIDEBAR_IDS entries, in
 * order, filtered by role exactly like every other surface. A flat list
 * because the order is fixed across the old section boundaries (Profile sits
 * before Dashboard), which no two-section split can express. The pinned
 * Settings row is delivered separately by desktopSidebarPinnedItem.
 */
export function desktopSidebarItems(roles: readonly string[] | undefined): NavItem[] {
  return DESKTOP_SIDEBAR_IDS.map((id) => navItemById(id))
    .filter((i): i is NavItem => Boolean(i))
    .filter((i) => isNavItemAllowed(i, roles));
}

/** The bottom-pinned sidebar row (Settings), under the same role filter. */
export function desktopSidebarPinnedItem(roles: readonly string[] | undefined): NavItem | undefined {
  const item = navItemById(DESKTOP_SIDEBAR_PINNED_ID);
  return item && isNavItemAllowed(item, roles) ? item : undefined;
}

export function navItemById(id: string): NavItem | undefined {
  return ALL_NAV_ITEMS.find((i) => i.id === id);
}

/**
 * Prefix match, with `/dashboard` handled exactly rather than by prefix so
 * `/dashboard-ish` cannot light up the Dashboard item.
 */
export function isNavItemActive(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The single item that best explains `pathname`.
 *
 * Prefix matching alone lights up every ancestor: `/lab/circuits` matches both
 * `/lab` and `/lab/circuits`, so Simulation Library and Circuit Lab were both
 * rendering as selected at the same time. An exact match always wins, and
 * otherwise the longest matching prefix does.
 */
export function activeNavHref(
  pathname: string,
  items: NavItem[] = ALL_NAV_ITEMS,
): string | null {
  const matches = items.filter((item) => isNavItemActive(item.href, pathname));
  if (matches.length === 0) return null;
  const exact = matches.find((item) => item.href === pathname);
  if (exact) return exact.href;
  return matches.reduce((a, b) => (a.href.length >= b.href.length ? a : b)).href;
}

export const MOBILE_PRIMARY: NavItem[] = MOBILE_PRIMARY_IDS.map((id) => navItemById(id)).filter(
  (i): i is NavItem => Boolean(i),
);

export { BookOpen };