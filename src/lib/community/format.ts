// ─── R1 University: community date formatting ───────────────────────────────
// Shared by the feed, the post detail page and the paper view, so a timestamp
// is never spelled two different ways in one session.
//
// Both formatters take the active locale from the i18n provider rather than
// hardcoding `en-US`. The relative form is word-based ("12m ago", "Yesterday"),
// so it resolves through `t()`; the absolute form is an `Intl` call and needs
// only the locale tag.

import { LOCALE_META, DEFAULT_LOCALE, type Locale } from '@/lib/i18n/config';
import type { MessageKey, TranslateFn } from '@/lib/i18n/provider';

/** Locale tag for `Intl`, with a safe fallback if one is ever unknown. */
export function intlFor(locale: string | null | undefined): string {
  const base = (locale ?? DEFAULT_LOCALE).split(/[-_]/)[0] as Locale;
  return LOCALE_META[base]?.intl ?? LOCALE_META[DEFAULT_LOCALE].intl;
}

/**
 * "Just now" / "12m ago" / "Yesterday" / "5 Mar".
 *
 * `t` is a required parameter rather than something read from React context: this
 * stays a pure function, so a formatter is usable in a test or an export path
 * without mounting a provider. Callers pass the `t` they already have.
 */
export function formatRelative(iso: string, locale: string, t: TranslateFn): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  const intl = intlFor(locale);
  const n = (v: number) => {
    try {
      return new Intl.NumberFormat(intl).format(v);
    } catch {
      return String(v);
    }
  };
  if (mins < 1) return t('time.justNow');
  if (mins < 60) return t('time.minutesAgo', { n: n(mins) });
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t('time.hoursAgo', { n: n(hrs) });
  const days = Math.floor(hrs / 24);
  if (days < 7) return t('time.daysAgo', { n: n(days) });
  return new Date(iso).toLocaleDateString(intl, { month: 'short', day: 'numeric' });
}

/** Long academic date for a paper masthead: "5 March 2026". */
export function formatAcademicDate(iso: string, locale: string | null | undefined): string {
  return new Date(iso).toLocaleDateString(intlFor(locale), {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function initialsOf(name?: string | null): string {
  if (!name) return 'R1';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase();
}