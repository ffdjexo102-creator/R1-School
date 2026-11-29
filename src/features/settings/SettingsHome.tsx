// ─── R1 University: settings — the phone landing page ──────────────────────
// A phone gets a Settings INDEX, not a scrolling tab strip: grouped categories,
// each with its real title, one honest sentence about what it contains, and the
// value that is actually saved there right now (email, theme · language,
// stage · level, default model). Tapping a row drills into that section; the
// section itself is the same component desktop shows, so the two viewports can
// never configure different things.
//
// It is `md:hidden` (display:none ≥768px), so it never reaches the desktop
// accessibility tree, and it renders no controls that the panels do not own —
// the row is a button that opens a view, nothing more.
//
// Grouping reuses the shared role gate for the Staff group: the same `sections`
// list the desktop tablist uses (settingsSectionsFor), so a student never sees
// a dashboards row that the server would refuse anyway.

'use client';

import React, { useCallback, useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useI18n } from '@/lib/i18n/provider';
import { LOCALE_META } from '@/lib/i18n/config';
import { getAppThemeDefinition } from '@/lib/theme/themes';
import { useModelSelection } from '@/lib/ai/use-model-selection';
import {
  SECTION_ICONS,
  SETTINGS_GROUPS,
  SETTINGS_GROUP_KEY,
  SETTINGS_SECTION_META,
  type SettingsSectionId,
} from './SettingsNav';

/** "Stage 2" → "2"; anything unrecognised falls back to the profile default. */
function stageNumber(stage: string | undefined): string {
  const match = /(\d+)/.exec(stage ?? '');
  return match ? match[1] : '1';
}

export function SettingsHome({
  sections,
  onSelect,
}: {
  /** The role-aware section list — the same one the desktop tablist renders. */
  sections: readonly SettingsSectionId[];
  onSelect: (next: SettingsSectionId) => void;
}) {
  const { t, locale, formatNumber } = useI18n();
  const { user } = useAuth();
  const { theme, mode, themeId } = useTheme();
  // The default agent model is a real, persisted preference (the same store the
  // AI section and the Studio read), shown here as the value at a glance.
  const presentationModels = useModelSelection('presentation');

  const summaryFor = useCallback(
    (id: SettingsSectionId): string | null => {
      switch (id) {
        case 'account':
          // The signed-in address — the one identity fact settings keeps fixed.
          return user?.email || null;
        case 'appearance': {
          const effectiveMode = mode ?? theme;
          const modeLabel =
            effectiveMode === 'system'
              ? t('settings.themeSystem')
              : effectiveMode === 'dark'
                ? t('settings.themeDark')
                : t('settings.themeLight');
          const paletteLabel = themeId ? t(getAppThemeDefinition(themeId).labelKey) : null;
          return paletteLabel
            ? `${paletteLabel} · ${modeLabel} · ${LOCALE_META[locale].label}`
            : `${modeLabel} · ${LOCALE_META[locale].label}`;
        }
        case 'learning':
          return `${t('settings.stageCompact', { n: stageNumber(user?.stage) })} · ${t('dashboard.level', {
            level: formatNumber(user?.level ?? 1),
          })}`;
        case 'ai': {
          const modelId = presentationModels.state?.selection?.modelId ?? null;
          return modelId;
        }
        default:
          return null;
      }
    },
    [formatNumber, locale, mode, presentationModels.state, t, theme, themeId, user?.email, user?.level, user?.stage],
  );

  const groups = useMemo(
    () =>
      SETTINGS_GROUPS.map((group) => ({
        id: group,
        label: t(SETTINGS_GROUP_KEY[group]),
        sections: sections.filter((id) => SETTINGS_SECTION_META[id].group === group),
      })).filter((group) => group.sections.length > 0),
    [sections, t],
  );

  return (
    <nav aria-label={t('settings.navLabel')} data-testid="settings-home">
      {groups.map((group, groupIndex) => (
        <section
          key={group.id}
          aria-label={group.label}
          className={groupIndex === 0 ? '' : 'mt-8'}
          data-testid={`settings-home-group-${group.id}`}
        >
          <h2 className="r1-section-label text-slate-400 dark:text-slate-500">{group.label}</h2>
          <ul className="mt-1 border-b border-slate-200 dark:border-slate-800">
            {group.sections.map((id) => {
              const meta = SETTINGS_SECTION_META[id];
              const summary = summaryFor(id);
              return (
                <li key={id}>
                  <button
                    type="button"
                    data-testid={`settings-home-${id}`}
                    onClick={() => onSelect(id)}
                    className="group flex w-full items-start gap-3 border-t border-slate-200 py-4 text-start transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset dark:border-slate-800 dark:hover:bg-slate-900/50 dark:focus-visible:ring-slate-600"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-slate-200 text-slate-500 transition-colors group-hover:border-slate-400 group-hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:group-hover:border-slate-500 dark:group-hover:text-slate-200"
                    >
                      {SECTION_ICONS[id]}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold leading-snug text-slate-900 dark:text-slate-100">
                        {t(meta.titleKey)}
                      </span>
                      <span className="mt-1 block text-[12.5px] leading-snug text-slate-500 dark:text-slate-400">
                        {t(meta.ledeKey)}
                      </span>
                      {summary && (
                        <span
                          data-testid={`settings-home-summary-${id}`}
                          className="mt-1.5 block truncate font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500"
                        >
                          {summary}
                        </span>
                      )}
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="mt-1 h-4 w-4 shrink-0 self-center text-slate-300 transition-colors group-hover:text-slate-500 rtl:rotate-180 dark:text-slate-600 dark:group-hover:text-slate-300"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}
