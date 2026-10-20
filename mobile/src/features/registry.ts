/**
 * Feature registry — the honest map of what the mobile app actually does.
 *
 * This file is the contract between Agent 1 (foundation) and Agent 2 (features).
 * Agent 1 lists every product surface here with its real status and a route;
 * Agent 2 flips a status and replaces the route's placeholder when the feature
 * is genuinely wired. Because every screen reads from this one list, the app can
 * never present an unbuilt feature as if it worked.
 *
 * Status meanings (see `FeatureStatus` in design/components/FeatureCard.tsx):
 *   implemented  fully wired on device, backed by real data
 *   integrated   reachable and calling the shared backend contract
 *   partial      some of the surface works; the gap is documented
 *   planned      reserved for Agent 2; renders an honest placeholder
 */

import type { IconName } from '@/design/components/Icon';
import type { FeatureStatus } from '@/design/components/FeatureCard';
import type { MessageKey } from '@/lib/i18n/messages';

export interface Feature {
  id: string;
  /** Navigation label key — shared with the web registry. */
  titleKey: MessageKey;
  /** Optional supporting copy; falls back to the generic "reserved" blurb. */
  blurbKey?: MessageKey;
  icon: IconName;
  status: FeatureStatus;
  /** Route inside the app shell, or null when there is no screen yet. */
  href: string | null;
  /** Roles allowed to see it. Absent means everyone. */
  roles?: readonly string[];
}

export const FEATURES: Feature[] = [
  {
    id: 'dashboard',
    titleKey: 'nav.dashboard',
    blurbKey: 'dashboard.overview',
    icon: 'grid-outline',
    status: 'implemented',
    href: '/dashboard',
  },
  {
    id: 'lessons',
    titleKey: 'nav.lessons',
    blurbKey: 'lessons.emptyBody',
    icon: 'school-outline',
    status: 'planned',
    href: '/lessons',
  },
  {
    id: 'courses',
    titleKey: 'nav.courses',
    icon: 'sparkles-outline',
    status: 'planned',
    href: '/courses',
  },
  {
    id: 'assistant',
    titleKey: 'nav.aiTutor',
    blurbKey: 'assistant.subtitle',
    icon: 'chatbubbles-outline',
    status: 'planned',
    href: '/assistant',
  },
  {
    id: 'chat',
    titleKey: 'nav.chat',
    blurbKey: 'chat.subtitle',
    icon: 'chatbox-ellipses-outline',
    status: 'planned',
    href: '/chat',
  },
  {
    id: 'community',
    titleKey: 'nav.community',
    blurbKey: 'community.subtitle',
    icon: 'people-outline',
    status: 'planned',
    href: '/community',
  },
  {
    id: 'presentations',
    titleKey: 'nav.presentations',
    blurbKey: 'presentations.subtitle',
    icon: 'easel-outline',
    // Library CRUD, slide editing, save, checkpoints and the agent's
    // discuss/design/apply turns all run against the existing
    // `/api/presentations` routes with a real session, and the HTTP contract is
    // pinned by tests. Two honest gaps keep this at `integrated` rather than
    // `implemented`: (1) rendering a slide needs a WebView host — present on
    // Expo Go and in a dev build, unavailable on web, where the canvas says so
    // instead of failing; (2) the agent's `plan` turn is not surfaced on the
    // phone yet, only discuss/design/apply.
    status: 'integrated',
    href: '/presentations',
  },
  {
    id: 'lab',
    titleKey: 'nav.lab',
    blurbKey: 'lab.subtitle',
    icon: 'flask-outline',
    status: 'planned',
    href: '/lab',
  },
  {
    id: 'progress',
    titleKey: 'nav.progress',
    icon: 'ribbon-outline',
    status: 'planned',
    href: '/progress',
  },
  {
    id: 'plans',
    titleKey: 'nav.plans',
    blurbKey: 'plans.subtitle',
    icon: 'card-outline',
    status: 'integrated',
    href: '/plans',
  },
  {
    id: 'profile',
    titleKey: 'nav.profile',
    blurbKey: 'profile.title',
    icon: 'person-outline',
    status: 'implemented',
    href: '/profile',
  },
  {
    id: 'settings',
    titleKey: 'nav.settings',
    blurbKey: 'settings.about',
    icon: 'settings-outline',
    status: 'implemented',
    href: '/settings',
  },
];

export function featureById(id: string): Feature | undefined {
  return FEATURES.find((f) => f.id === id);
}

/** Features a role may see, in registry order. */
export function featuresForRoles(roles: readonly string[] | undefined): Feature[] {
  return FEATURES.filter((f) => !f.roles || (roles ? f.roles.some((r) => roles.includes(r)) : false));
}

/** The subset surfaced on the dashboard quick-access grid. */
export const DASHBOARD_FEATURE_IDS = ['lessons', 'plans', 'community', 'assistant'] as const;

export function dashboardFeatures(): Feature[] {
  return DASHBOARD_FEATURE_IDS.map((id) => featureById(id)).filter((f): f is Feature => Boolean(f));
}