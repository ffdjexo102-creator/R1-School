// ─── R1 University: settings — appearance ─────────────────────────────────────
// Theme + language. Both apply immediately and both are real, persisted
// preferences (theme in localStorage via ThemeContext, language in
// localStorage + cookie via the i18n provider). Only Light and Dark are
// offered because those are the only themes the app implements.

'use client';

import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { LanguageField } from '@/components/layout/LanguageMenu';
import { R1Note, R1Section } from '@/components/r1/R1';
import { useI18n } from '@/lib/i18n/provider';
import { useTheme } from '@/context/ThemeContext';
import { cn } from '@/lib/utils';

export function AppearanceSection() {
  const { t } = useI18n();
  const { theme, setTheme } = useTheme();

  return (
    <div className="space-y-10">
      <R1Section
        label={t('settings.theme')}
        hint={t('settings.appliesInstantly')}
      >
        <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
          <fieldset>
            <legend className="sr-only">{t('settings.theme')}</legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('settings.theme')}>
              {(
                [
                  { value: 'light' as const, label: t('settings.themeLight'), Icon: Sun },
                  { value: 'dark' as const, label: t('settings.themeDark'), Icon: Moon },
                ]
              ).map(({ value, label, Icon }) => {
                const selected = theme === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setTheme(value)}
                    data-testid={`settings-theme-${value}`}
                    className={cn(
                      'flex items-center gap-2 md:gap-3 rounded-[6px] border p-3 md:p-3.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected
                        ? 'border-slate-900 bg-slate-900/[0.03] dark:border-slate-100 dark:bg-slate-100/[0.06]'
                        : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:hover:border-slate-700 dark:hover:bg-slate-800/40',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border',
                        selected
                          ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                          : 'border-slate-200 text-slate-400 dark:border-slate-700',
                      )}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                        {label}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        'ms-auto flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                        selected ? 'border-[5px] border-slate-900 dark:border-slate-100' : 'border-slate-300 dark:border-slate-600',
                      )}
                    />
                  </button>
                );
              })}
            </div>
          </fieldset>
          <R1Note className="mt-3">{t('settings.appliesInstantly')}</R1Note>
        </div>
      </R1Section>

      <R1Section label={t('settings.language')}>
        <LanguageField />
      </R1Section>
    </div>
  );
}
