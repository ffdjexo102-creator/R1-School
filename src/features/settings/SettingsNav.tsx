// ─── R1 University: settings navigation ──────────────────────────────────────
// One tablist for every viewport: a horizontal scroll strip on phones, a
// vertical sidebar from `md` up. Flex + logical properties mirror it
// automatically under RTL — no separate Arabic implementation.
//
// Roving tabindex per the WAI-ARIA tabs pattern: only the active section is
// in the tab order, arrow keys move between sections, and each tab drives a
// `tabpanel` in the settings shell.

'use client';

import React, { useCallback, useRef } from 'react';
import { Cpu, GraduationCap, Palette, ShieldCheck, UserRound } from 'lucide-react';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';

export type SettingsSectionId = 'account' | 'appearance' | 'ai' | 'learning' | 'privacy';

export const SETTINGS_SECTIONS: readonly SettingsSectionId[] = [
  'account',
  'appearance',
  'ai',
  'learning',
  'privacy',
];

const SECTION_ICONS: Record<SettingsSectionId, React.ReactNode> = {
  account: <UserRound className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
  appearance: <Palette className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
  ai: <Cpu className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
  learning: <GraduationCap className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
  privacy: <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
};

export function SettingsNav({
  active,
  onSelect,
}: {
  active: SettingsSectionId;
  onSelect: (next: SettingsSectionId) => void;
}) {
  const { t } = useI18n();
  const listRef = useRef<HTMLDivElement | null>(null);

  const labelFor = (id: SettingsSectionId) => t(`settings.nav.${id}` as const);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'];
      if (!keys.includes(e.key)) return;
      e.preventDefault();
      const i = SETTINGS_SECTIONS.indexOf(active);
      let next = i;
      if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = SETTINGS_SECTIONS.length - 1;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        next = (i + 1) % SETTINGS_SECTIONS.length;
      } else {
        next = (i - 1 + SETTINGS_SECTIONS.length) % SETTINGS_SECTIONS.length;
      }
      const target = SETTINGS_SECTIONS[next];
      onSelect(target);
      const focusTarget = () => {
        listRef.current
          ?.querySelector<HTMLButtonElement>(`[data-testid="settings-nav-${target}"]`)
          ?.focus();
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(focusTarget);
      else focusTarget();
    },
    [active, onSelect],
  );

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={t('settings.navLabel')}
      aria-orientation="horizontal"
      onKeyDown={onKeyDown}
      data-testid="settings-nav"
      className="flex gap-1 overflow-x-auto r1-scroll-none md:flex-col md:overflow-visible"
    >
      {SETTINGS_SECTIONS.map((id) => {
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
