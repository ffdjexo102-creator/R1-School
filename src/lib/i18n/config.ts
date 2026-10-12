// ─── R1 University: locale configuration ─────────────────────────────────────
// The single source of truth for "which languages exist" and "which direction
// each one runs".
//
// This is deliberately *not* a wrapper around an i18n package. The app has no
// translation library, and the two jobs that actually matter here are small
// and precise:
//   1. resolve a locale to a direction, and
//   2. look a key up in a typed catalogue.
// A typed registry does that with no runtime payload, no ICU parsing, and a
// compile error when a key is missing.

export const LOCALES = ['en', 'fr', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';

export type Direction = 'ltr' | 'rtl';

export interface LocaleMeta {
  /** The language's name in that language — an endonym, never a translation. */
  label: string;
  /** Same name in English, for the language menu. */
  englishName: string;
  dir: Direction;
  /** BCP 47 tag for `<html lang>`. */
  htmlLang: string;
  /** Intl locale for number and date formatting. */
  intl: string;
}

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  en: { label: 'English', englishName: 'English', dir: 'ltr', htmlLang: 'en', intl: 'en-GB' },
  fr: { label: 'Français', englishName: 'French', dir: 'ltr', htmlLang: 'fr', intl: 'fr-FR' },
  ar: { label: 'العربية', englishName: 'Arabic', dir: 'rtl', htmlLang: 'ar', intl: 'ar' },
};

/** Arabic is the only right-to-left locale in the product today. */
export function isRtl(locale: string | null | undefined): boolean {
  return dirFor(locale) === 'rtl';
}

export function dirFor(locale: string | null | undefined): Direction {
  if (!locale) return LOCALE_META[DEFAULT_LOCALE].dir;
  const normalized = normalizeLocale(locale);
  return normalized ? LOCALE_META[normalized].dir : LOCALE_META[DEFAULT_LOCALE].dir;
}

/**
 * Coerce anything a URL, cookie or localStorage might hand us into a real
 * locale. Accepts `fr-CA` and `ar-EG` by taking the base subtag, so a regional
 * tag from a browser never falls back to English.
 */
export function normalizeLocale(value: string | null | undefined): Locale | null {
  if (!value) return null;
  const base = value.trim().toLowerCase().split(/[-_]/)[0];
  return (LOCALES as readonly string[]).includes(base) ? (base as Locale) : null;
}

export function resolveLocale(value: string | null | undefined): Locale {
  return normalizeLocale(value) ?? DEFAULT_LOCALE;
}

export const STORAGE_KEY = 'r1-locale';
export const COOKIE_KEY = 'r1-locale';

/** Storage key + cookie name are the same string; the cookie is read on the
 *  server so the first paint is already in the right direction and language. */
export function readStoredLocale(): Locale | null {
  if (typeof window === 'undefined') return null;
  try {
    return normalizeLocale(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    // Private browsing or a blocked storage partition: fall back to the cookie.
    const match = document.cookie.match(new RegExp(`(?:^|; )${COOKIE_KEY}=([^;]*)`));
    return match ? normalizeLocale(decodeURIComponent(match[1])) : null;
  }
}

export function writeStoredLocale(locale: Locale): void {
  if (typeof document === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    /* storage unavailable — the cookie below still carries the choice */
  }
  // One year, path-wide, SameSite=Lax. The cookie is what lets the server
  // render the correct `lang` and `dir` on the very first paint.
  document.cookie = `${COOKIE_KEY}=${encodeURIComponent(locale)}; path=/; max-age=31536000; samesite=lax`;
}