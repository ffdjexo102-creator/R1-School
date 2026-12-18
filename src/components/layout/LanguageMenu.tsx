'use client';

// ─── R1 University: language menu ─────────────────────────────────────────────
// One control that changes the language AND the document direction.
//
// It is a shared `Menu` rather than a bespoke dropdown, so it inherits the
// portal, the viewport flip, roving focus and the RTL-aware alignment. The
// three options are always shown in a fixed order with their own-language
// names: an endonym is how a reader identifies a language, not a translation
// of it, so "العربية" stays "العربية" whatever the interface language is.

import React, { useState } from 'react';
import { Check, Globe } from 'lucide-react';
import { Menu, MenuItem } from '@/components/ui/menu';
import { LOCALES, LOCALE_META, type Locale } from '@/lib/i18n/config';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';

export function LanguageMenu({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const current = LOCALE_META[locale];

  return (
    <Menu
      label={t('settings.chooseLanguage')}
      open={open}
      onOpenChange={setOpen}
      align="end"
      width="w-48"
      // The compact variant is icon-only and keeps the square target; the full
      // one carries the language name and has to size itself.
      triggerClassName={compact ? 'h-8 w-8' : 'h-8 px-2'}
      trigger={
        <span
          className={cn(
            'flex items-center gap-1.5 text-[12px] font-medium',
            compact ? 'justify-center' : 'px-2',
          )}
        >
          <Globe className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden />
          {!compact && <span className="hidden sm:inline">{current.label}</span>}
        </span>
      }
    >
      {(close) => (
        <>
          <div className="px-2 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">
            {t('settings.language')}
          </div>
          {LOCALES.map((code) => {
            const meta = LOCALE_META[code as Locale];
            return (
              <MenuItem
                key={code}
                label={meta.label}
                hint={meta.englishName}
                active={code === locale}
                icon={code === locale ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : undefined}
                onSelect={() => {
                  setLocale(code as Locale);
                  close();
                }}
              />
            );
          })}
        </>
      )}
    </Menu>
  );
}

/** The same control as a labelled form row, for the Settings page. */
export function LanguageField() {
  const { t, locale } = useI18n();
  return (
    <div className="flex items-start justify-between gap-4 border-t border-[var(--color-border)] py-3">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-[var(--color-text-primary)]">{t('settings.language')}</p>
        <p className="mt-0.5 text-[12px] text-[var(--color-text-secondary)]">{t('settings.languageHint')}</p>
        <p className="sr-only" aria-live="polite">
          {t('settings.currentLanguage', { language: LOCALE_META[locale].label })}
        </p>
      </div>
      <LanguageMenu />
    </div>
  );
}