// ─── R1 University: settings — appearance ─────────────────────────────────────
// Global application theme (6 color identities × Light/Dark/System) + language.
// Applies immediately across the whole application chrome and persists locally;
// presentation slide themes remain independent inside Studio.

'use client';

import React from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { LanguageField } from '@/components/layout/LanguageMenu';
import { R1Note, R1Section } from '@/components/r1/R1';
import { useI18n } from '@/lib/i18n/provider';
import { useTheme } from '@/context/ThemeContext';
import {
  APP_THEME_LIST,
  DEFAULT_APP_THEME_ID,
  type ThemeMode,
} from '@/lib/theme/themes';
import { cn } from '@/lib/utils';

export function AppearanceSection() {
  const { t } = useI18n();
  const ctx = useTheme();
  const resolvedScheme = ctx.theme;
  const activeMode: ThemeMode = ctx.mode ?? resolvedScheme;
  const activeThemeId = ctx.themeId ?? DEFAULT_APP_THEME_ID;
  const availableThemes = ctx.availableThemes ?? APP_THEME_LIST;

  const selectMode = (next: ThemeMode) => {
    if (ctx.setMode) {
      ctx.setMode(next);
    } else {
      ctx.setTheme(next);
    }
  };

  return (
    <div className="space-y-10">
      <R1Section
        label={t('settings.colorTheme')}
        hint={t('settings.appliesInstantly')}
      >
        <div className="border-t-2 border-foreground pt-5">
          <p className="mb-3 text-xs text-muted-foreground">
            {t('settings.colorThemeHint')}
          </p>
          <fieldset>
            <legend className="sr-only">{t('settings.colorTheme')}</legend>
            <div
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
              role="radiogroup"
              aria-label={t('settings.colorTheme')}
            >
              {availableThemes.map((item) => {
                const selected = activeThemeId === item.id;
                const swatch =
                  resolvedScheme === 'dark' ? item.preview.dark : item.preview.light;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => ctx.setThemeId?.(item.id)}
                    data-testid={`settings-palette-${item.id}`}
                    className={cn(
                      'group relative flex flex-col gap-2.5 rounded-[8px] border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected
                        ? 'border-primary bg-accent/55'
                        : 'border-border bg-card hover:border-foreground/30 hover:bg-surface-secondary/50',
                    )}
                  >
                    {/* Live mini UI preview using the target theme's actual tokens */}
                    <div
                      aria-hidden="true"
                      style={{
                        backgroundColor: swatch.background,
                        borderColor: swatch.border,
                      }}
                      className="flex h-16 w-full items-stretch gap-2 rounded-[6px] border p-2"
                    >
                      <div
                        style={{
                          backgroundColor: swatch.surfaceSecondary,
                          borderColor: swatch.border,
                        }}
                        className="flex w-7 shrink-0 flex-col gap-1 rounded-[4px] border p-1"
                      >
                        <span
                          style={{ backgroundColor: swatch.primary }}
                          className="h-1.5 w-full rounded-full"
                        />
                        <span
                          style={{ backgroundColor: swatch.border }}
                          className="h-1 w-3/4 rounded-full"
                        />
                        <span
                          style={{ backgroundColor: swatch.border }}
                          className="h-1 w-4/5 rounded-full"
                        />
                      </div>
                      <div
                        style={{
                          backgroundColor: swatch.surface,
                          borderColor: swatch.border,
                        }}
                        className="flex flex-1 flex-col justify-between rounded-[4px] border p-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            style={{ backgroundColor: swatch.foreground }}
                            className="h-1.5 w-10 rounded-full opacity-80"
                          />
                          <span
                            style={{ backgroundColor: swatch.accent }}
                            className="h-2.5 w-5 rounded-full"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            style={{ backgroundColor: swatch.border }}
                            className="h-1.5 w-14 rounded-full"
                          />
                          <span
                            style={{ backgroundColor: swatch.primary }}
                            className="h-3 w-7 rounded-[3px]"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-foreground">
                          {t(item.labelKey)}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                          {t(item.descriptionKey)}
                        </span>
                      </div>
                      <span
                        aria-hidden="true"
                        className={cn(
                          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-transparent text-transparent',
                        )}
                      >
                        <Check className="h-3 w-3" strokeWidth={2.5} />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </fieldset>
        </div>
      </R1Section>

      <R1Section
        label={t('settings.appearanceMode')}
        hint={t('settings.appliesInstantly')}
      >
        <div className="border-t-2 border-foreground pt-5">
          <fieldset>
            <legend className="sr-only">{t('settings.appearanceMode')}</legend>
            <div
              className="grid grid-cols-1 gap-2 sm:grid-cols-3"
              role="radiogroup"
              aria-label={t('settings.appearanceMode')}
            >
              {(
                [
                  { value: 'light' as const, label: t('settings.themeLight'), Icon: Sun },
                  { value: 'dark' as const, label: t('settings.themeDark'), Icon: Moon },
                  { value: 'system' as const, label: t('settings.themeSystem'), Icon: Monitor },
                ]
              ).map(({ value, label, Icon }) => {
                const selected = activeMode === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => selectMode(value)}
                    data-testid={`settings-theme-${value}`}
                    className={cn(
                      'flex items-center gap-2 md:gap-3 rounded-[6px] border p-3 md:p-3.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected
                        ? 'border-primary bg-accent/55'
                        : 'border-border bg-card hover:border-foreground/30 hover:bg-surface-secondary/50',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border',
                        selected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border text-muted-foreground',
                      )}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-foreground">
                        {label}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        'ms-auto flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                        selected ? 'border-[5px] border-primary' : 'border-border',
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
