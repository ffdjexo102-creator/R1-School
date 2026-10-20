// ─── R1 University: settings navigation ──────────────────────────────────────
// Section identity for the whole feature. The tablist below is the DESKTOP
// navigation (vertical sidebar from `md` up); a phone drills in from the
// grouped landing page in SettingsHome instead, and both read the same
// SETTINGS_SECTION_META so a section can never be titled two different ways.
// Flex + logical properties mirror the tablist automatically under RTL — no
// separate Arabic implementation.
//
// Roving tabindex per the WAI-ARIA tabs pattern: only the active section is
// in the tab order, arrow keys move between sections, and each tab drives a
// `tabpanel` in the settings shell.

'use client';

import React, { useCallback, useRef } from 'react';
import { Cpu, GraduationCap, LayoutDashboard, Palette, ShieldCheck, UserRound } from 'lucide-react';
import { useI18n, type MessageKey } from '@/lib/i18n/provider';
import { isNavItemAllowed, navItemById } from '@/lib/navigation';
import { cn } from '@/lib/utils';

export type SettingsSectionId = 'account' | 'appearance' | 'ai' | 'learning' | 'privacy' | 'dashboards';

export const SETTINGS_SECTIONS: readonly SettingsSectionId[] = [
  'account',
  'appearance',
  'ai',
  'learning',
  'privacy',
  'dashboards',
];

/**
 * Section identity, in one place: the tab strip (desktop), the grouped index
 * (phone landing page) and the drill-in header all read this, so a section can
 * never be titled one way on a phone and another way on a laptop.
 */
export type SettingsGroupId = 'account' | 'preferences' | 'ai' | 'staff';

export const SETTINGS_GROUP_KEY: Record<SettingsGroupId, MessageKey> = {
  account: 'settings.group.account',
  preferences: 'settings.group.preferences',
  ai: 'settings.group.ai',
  staff: 'settings.group.staff',
};

/** Group order as a phone reader meets them; the staff group is role-filtered. */
export const SETTINGS_GROUPS: readonly SettingsGroupId[] = ['account', 'preferences', 'ai', 'staff'];

export interface SettingsSectionMeta {
  id: SettingsSectionId;
  group: SettingsGroupId;
  titleKey: MessageKey;
  /** One honest sentence about what the section actually contains. */
  ledeKey: MessageKey;
}

export const SETTINGS_SECTION_META: Record<SettingsSectionId, SettingsSectionMeta> = {
  account: { id: 'account', group: 'account', titleKey: 'settings.nav.account', ledeKey: 'settings.accountLede' },
  learning: { id: 'learning', group: 'account', titleKey: 'settings.nav.learning', ledeKey: 'settings.learningLede' },
  ai: { id: 'ai', group: 'ai', titleKey: 'settings.nav.ai', ledeKey: 'settings.aiLede' },
  appearance: {
    id: 'appearance',
    group: 'preferences',
    titleKey: 'settings.nav.appearance',
    ledeKey: 'settings.appearanceLede',
  },
  privacy: { id: 'privacy', group: 'preferences', titleKey: 'settings.nav.privacy', ledeKey: 'settings.privacyLede' },
  dashboards: {
    id: 'dashboards',
    group: 'staff',
    titleKey: 'settings.nav.dashboards',
    ledeKey: 'settings.dashboards.lede',
  },
};

/**
 * The section list these roles may see. The Dashboards tab is the staff entry
 * surface — the desktop sidebar carries no Teacher/Admin rows (seven-entry
 * spec), so Settings is how a teacher or admin reaches their dashboard.
 * Visibility reuses the nav registry's role gate (the same `allowed` lists the
 * sidebar itself uses), so there is no second role table here; the routes stay
 * guarded server-side by middleware regardless.
 */
export function settingsSectionsFor(
  roles: readonly string[] | undefined,
): SettingsSectionId[] {
  const teacherItem = navItemById('teacher');
  const isStaff = Boolean(teacherItem && isNavItemAllowed(teacherItem, roles));
  return isStaff ? [...SETTINGS_SECTIONS] : SETTINGS_SECTIONS.filter((id) => id !== 'dashboards');
}

/** The icon for each section — shared by the tab strip and the phone index. */
export const SECTION_ICONS: Record<SettingsSectionId, React.ReactNode> = {
  account: <UserRound className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
  appearance: <Palette className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
  ai: <Cpu className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
  learning: <GraduationCap className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
  privacy: <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
  dashboards: <LayoutDashboard className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
};

export function SettingsNav({
  active,
  onSelect,
  sections = SETTINGS_SECTIONS,
}: {
  active: SettingsSectionId;
  onSelect: (next: SettingsSectionId) => void;
  /** The role-aware section list; defaults to every section (tests, previews). */
  sections?: readonly SettingsSectionId[];
}) {
  const { t } = useI18n();
  const listRef = useRef<HTMLDivElement | null>(null);

  const labelFor = (id: SettingsSectionId) => t(SETTINGS_SECTION_META[id].titleKey);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'];
      if (!keys.includes(e.key)) return;
      e.preventDefault();
      const i = sections.indexOf(active);
      let next = i < 0 ? 0 : i;
      if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = sections.length - 1;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        next = (next + 1) % sections.length;
      } else {
        next = (next - 1 + sections.length) % sections.length;
      }
      const target = sections[next];
      onSelect(target);
      const focusTarget = () => {
        listRef.current
          ?.querySelector<HTMLButtonElement>(`[data-testid="settings-nav-${target}"]`)
          ?.focus();
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(focusTarget);
      else focusTarget();
    },
    [active, onSelect, sections],
  );

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={t('settings.navLabel')}
      aria-orientation="horizontal"
      onKeyDown={onKeyDown}
      data-testid="settings-nav"
      className="flex gap-1 overflow-x-auto r1-scroll-none r1-scroll-x-safe md:flex-col md:overflow-visible md:pb-0"
    >
      {sections.map((id) => {
        const selected = id === active;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            id={`settings-tab-${id}`}
            aria-selected={selected}
            aria-controls={`settings-panel-${id}`}
            tabIndex={selected ? 0 : -1}
            data-testid={`settings-nav-${id}`}
            onClick={() => onSelect(id)}
            className={cn(
              'flex shrink-0 items-center gap-2 rounded-[6px] px-3 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 md:w-full dark:focus-visible:ring-offset-slate-950',
              selected
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100',
            )}
          >
            {SECTION_ICONS[id]}
            {labelFor(id)}
          </button>
        );
      })}
    </div>
  );
}
