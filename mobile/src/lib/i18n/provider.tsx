/**
 * i18n provider — one context, one hook, one interpolation rule.
 *
 * Same shape as the web provider (src/lib/i18n/provider.tsx): a typed `t()`,
 * locale-aware number and date formatting, and a direction that the whole
 * layout follows.
 *
 * ── RTL on native: why this provider owns direction ────────────────────────
 * On the web, `<html dir="rtl">` re-lays-out the entire document and Arabic
 * needs no extra code. React Native's equivalent, `I18nManager.forceRTL()`,
 * only takes effect after the JS bundle restarts — so a language switch would
 * need an app relaunch.
 *
 * Instead, direction is a value the app *reads*: `dir` is exposed here, and the
 * design-system primitives (`Screen`, `Row`, `AppText`, …) consume it. Arabic
 * therefore mirrors immediately, with no restart, and the same code path is
 * exercised on every platform. `I18nManager.allowRTL(true)` is still enabled so
 * native controls (Switch, TextInput selection) behave, but the JS layout never
 * depends on `I18nManager.isRTL`.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getLocales } from 'expo-localization';

import {
  DEFAULT_LOCALE,
  LOCALE_META,
  LOCALES,
  dirFor,
  isRtl as isRtlLocale,
  normalizeLocale,
  resolveDeviceLocale,
  LOCALE_STORAGE_KEY,
  type Direction,
  type Locale,
} from './config';
import { catalogues, en, type MessageKey, type Messages } from './messages';
import { readPref, writePref } from '@/lib/storage/prefs';

/** `{name}` interpolation. Unknown placeholders are left in place rather than
 *  printing "undefined", so a missing value is visible but not destructive. */
export function interpolate(template: string, values?: Record<string, string | number>): string {
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match,
  );
}

export type TranslateFn = (key: MessageKey, values?: Record<string, string | number>) => string;

/** Direction-resolved primitives, so no screen has to branch on `isRtl`. */
export interface Directional {
  /** True when the locale runs right-to-left. */
  isRtl: boolean;
  /** Value for `flexDirection` on a horizontal row. */
  row: 'row' | 'row-reverse';
  /** Text alignment for body copy. */
  textAlign: 'left' | 'right';
  /** Text alignment that mirrors but can still be centred explicitly. */
  align: (value: 'start' | 'end' | 'center') => 'left' | 'right' | 'center';
  /** Margin/padding side for a "leading" inset. */
  start: 'marginStart';
  /** Margin/padding side for a "trailing" inset. */
  end: 'marginEnd';
}

export interface I18nValue {
  locale: Locale;
  dir: Direction;
  isRtl: boolean;
  intl: string;
  /** The endonym, for the language picker. */
  localeLabel: string;
  formatNumber: (value: number) => string;
  formatDate: (value: Date | string | number) => string;
  /** Locale-aware relative time ("12m ago", "Yesterday"). */
  relativeTime: (value: Date | string | number) => string;
  t: TranslateFn;
  setLocale: (locale: Locale) => void;
  direction: Directional;
}

function makeDirectional(dir: Direction): Directional {
  const rtl = dir === 'rtl';
  return {
    isRtl: rtl,
    row: rtl ? 'row-reverse' : 'row',
    textAlign: rtl ? 'right' : 'left',
    align: (value) => (value === 'center' ? 'center' : value === 'start' ? (rtl ? 'right' : 'left') : rtl ? 'left' : 'right'),
    start: 'marginStart',
    end: 'marginEnd',
  };
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

  // Resolve the initial locale: stored choice → device language → English.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = normalizeLocale(await readPref(LOCALE_STORAGE_KEY));
      if (cancelled) return;
      if (stored) {
        setLocaleState(stored);
        return;
      }
      let deviceTags: string[] = [];
      try {
        deviceTags = getLocales().flatMap((l) => [l.languageTag, l.languageCode ?? '']);
      } catch {
        deviceTags = [];
      }
      if (!cancelled) setLocaleState(resolveDeviceLocale(deviceTags));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setLocale = useCallback((next: Locale) => {
    if (!LOCALES.includes(next)) return;
    setLocaleState(next);
    void writePref(LOCALE_STORAGE_KEY, next);
  }, []);

  const value = useMemo<I18nValue>(() => {
    const meta = LOCALE_META[locale];
    const catalogue: Messages = catalogues[locale];
    const t: TranslateFn = (key, values) => {
      const template = catalogue[key] ?? en[key];
      return interpolate(template ?? String(key), values);
    };
    const formatNumber = (n: number) => {
      try {
        return new Intl.NumberFormat(meta.intl).format(n);
      } catch {
        return String(n);
      }
    };
    const formatDate = (d: Date | string | number) => {
      const date = d instanceof Date ? d : new Date(d);
      return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(meta.intl, { dateStyle: 'medium' }).format(date);
    };
    const relativeTime = (d: Date | string | number) => {
      const date = d instanceof Date ? d : new Date(d);
      if (Number.isNaN(date.getTime())) return '';
      const mins = Math.floor((Date.now() - date.getTime()) / 60_000);
      if (mins < 1) return t('time.justNow');
      if (mins < 60) return t('time.minutesAgo', { n: formatNumber(mins) });
      const hours = Math.floor(mins / 60);
      if (hours < 24) return t('time.hoursAgo', { n: formatNumber(hours) });
      const days = Math.floor(hours / 24);
      if (days < 7) return t('time.daysAgo', { n: formatNumber(days) });
      return formatDate(date);
    };
    return {
      locale,
      dir: dirFor(locale),
      isRtl: isRtlLocale(locale),
      intl: meta.intl,
      localeLabel: meta.label,
      formatNumber,
      formatDate,
      relativeTime,
      t,
      setLocale,
      direction: makeDirectional(dirFor(locale)),
    };
  }, [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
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
    isRtl: false,
    intl: meta.intl,
    localeLabel: meta.label,
    formatNumber: (n) => String(n),
    formatDate: (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d)),
    relativeTime: () => '',
    t: (key, values) => interpolate(en[key] ?? String(key), values),
    setLocale: () => {},
    direction: makeDirectional('ltr'),
  };
}

/** The common case: just the translator. */
export function useTranslation(): TranslateFn {
  return useI18n().t;
}

export { LOCALES, LOCALE_META, dirFor, type Locale, type Direction, type MessageKey };