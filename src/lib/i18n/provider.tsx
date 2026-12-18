// ─── R1 University: i18n provider ────────────────────────────────────────────
// One context, one hook, one interpolation rule.
//
// The direction lives on `<html dir>` and the language on `<html lang>`, so
// switching the locale re-lays-out the ENTIRE site — the sidebar moves, the
// dropdowns re-align, spacing mirrors — rather than swapping a few strings in
// an otherwise left-to-right page. Arabic therefore needs no separate
// implementation: it is this same UI, running right-to-left.

'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import frFR from '@astryxdesign/core/locales/fr-FR.generated.js';
import arSA from '@astryxdesign/core/locales/ar-SA.generated.js';
import {
  DEFAULT_LOCALE,
  LOCALE_META,
  LOCALES,
  dirFor,
  readStoredLocale,
  resolveLocale,
  writeStoredLocale,
  type Direction,
  type Locale,
} from './config';
import { en, type Messages } from './messages.en';
import { fr } from './messages.fr';
import { ar } from './messages.ar';

export const CATALOGUES: Record<Locale, Messages> = { en, fr, ar };

export type MessageKey = keyof Messages;

/** `{name}` interpolation. Unknown placeholders are left in place rather than
 *  printing "undefined", so a missing value is visible but not destructive. */
function interpolate(template: string, values?: Record<string, string | number>): string {
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match,
  );
}

export type TranslateFn = (key: MessageKey, values?: Record<string, string | number>) => string;

export interface I18nValue {
  locale: Locale;
  dir: Direction;
  htmlLang: string;
  intl: string;
  /** Locale-aware number formatting, so Arabic and French read naturally. */
  formatNumber: (value: number) => string;
  formatDate: (value: Date | string | number) => string;
  t: TranslateFn;
  setLocale: (locale: Locale) => void;
  /** Locale-aware `<select>` / listbox: matches the browser's own option order. */
  isRtl: boolean;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({
  children,
  initialLocale,
}: {
  children: React.ReactNode;
  /** Supplied by the server render so the first paint is already correct. */
  initialLocale?: Locale;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale ?? DEFAULT_LOCALE);

  // A client-only correction for the case where the server could not read the
  // cookie (static prerender). Runs once; never fights the server afterwards.
  useEffect(() => {
    if (initialLocale) return;
    const stored = readStoredLocale();
    if (stored && stored !== locale) setLocaleState(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.lang = LOCALE_META[locale].htmlLang;
    // The single line that makes Arabic a real RTL application.
    root.dir = LOCALE_META[locale].dir;
    root.setAttribute('data-locale', locale);
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    if (!LOCALES.includes(next)) return;
    setLocaleState(next);
    writeStoredLocale(next);
  }, []);

  const value = useMemo<I18nValue>(() => {
    const meta = LOCALE_META[locale];
    const catalogue = CATALOGUES[locale];
    const t: TranslateFn = (key, values) => {
      const template = catalogue[key] ?? en[key] ?? key;
      return interpolate(template, values);
    };
    return {
      locale,
      dir: dirFor(locale),
      htmlLang: meta.htmlLang,
      intl: meta.intl,
      t,
      setLocale,
      isRtl: dirFor(locale) === 'rtl',
      formatNumber: (n: number) => new Intl.NumberFormat(meta.intl).format(n),
      formatDate: (d: Date | string | number) => {
        const date = d instanceof Date ? d : new Date(d);
        return Number.isNaN(date.getTime())
          ? ''
          : new Intl.DateTimeFormat(meta.intl, { dateStyle: 'medium' }).format(date);
      },
    };
  }, [locale, setLocale]);

  const astryxLocale = locale === 'fr' ? 'fr-FR' : locale === 'ar' ? 'ar-SA' : 'en';
  const astryxMessages = useMemo(
    () => ({ 'fr-FR': frFR, 'ar-SA': arSA }),
    [],
  );

  return (
    <I18nContext.Provider value={value}>
      <InternationalizationProvider
        locale={astryxLocale}
        dir={value.dir}
        messages={astryxMessages}
      >
        {children}
      </InternationalizationProvider>
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (ctx) return ctx;
  // A component rendered outside the provider (a test, an isolated story) still
  // gets working English rather than throwing — degrading, not crashing.
  const meta = LOCALE_META[DEFAULT_LOCALE];
  return {
    locale: DEFAULT_LOCALE,
    dir: 'ltr',
    htmlLang: meta.htmlLang,
    intl: meta.intl,
    isRtl: false,
    t: (key, values) => interpolate(en[key] ?? key, values),
    setLocale: () => {},
    formatNumber: (n) => String(n),
    formatDate: (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d)),
  };
}

export { resolveLocale, LOCALE_META, LOCALES, type Locale, type Direction };