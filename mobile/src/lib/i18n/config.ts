/**
 * Locale configuration — the single source of truth for "which languages
 * exist" and "which direction each one runs".
 *
 * This intentionally mirrors `src/lib/i18n/config.ts` in the R1 web product
 * (same locale ids, same endonyms, same directions, same BCP-47 tags, same
 * storage key) so the two clients cannot disagree about what a locale means.
 * The mobile app keeps its own copy rather than importing across package
 * boundaries — the matrix is six lines and duplication is cheaper than a
 * cross-project Metro `watchFolders` configuration.
 */

export const LOCALES = ['en', 'fr', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';

export type Direction = 'ltr' | 'rtl';

export interface LocaleMeta {
  /** The language's name in that language — an endonym, never a translation. */
  label: string;
  /** The same name in English, for the language picker. */
  englishName: string;
  dir: Direction;
  /** BCP-47 tag reported to the platform / used for Intl. */
  htmlLang: string;
  /** Intl locale for number and date formatting. */
  intl: string;
}

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  en: { label: 'English', englishName: 'English', dir: 'ltr', htmlLang: 'en', intl: 'en-GB' },
  fr: { label: 'Français', englishName: 'French', dir: 'ltr', htmlLang: 'fr', intl: 'fr-FR' },
  ar: { label: 'العربية', englishName: 'Arabic', dir: 'rtl', htmlLang: 'ar', intl: 'ar' },
};

export function dirFor(locale: string | null | undefined): Direction {
  const normalized = normalizeLocale(locale);
  return normalized ? LOCALE_META[normalized].dir : LOCALE_META[DEFAULT_LOCALE].dir;
}

export function isRtl(locale: string | null | undefined): boolean {
  return dirFor(locale) === 'rtl';
}

/**
 * Coerce anything a device locale or a stored preference might hand us into a
 * real locale. Accepts `fr-CA` and `ar-EG` by taking the base subtag, so a
 * regional tag never falls back to English.
 */
export function normalizeLocale(value: string | null | undefined): Locale | null {
  if (!value) return null;
  const base = value.trim().toLowerCase().split(/[-_]/)[0];
  return (LOCALES as readonly string[]).includes(base) ? (base as Locale) : null;
}

/**
 * Pick the best locale from an ordered list of device tags (as returned by
 * `expo-localization`), falling back to English.
 */
export function resolveDeviceLocale(tags: readonly string[] | null | undefined): Locale {
  if (!tags) return DEFAULT_LOCALE;
  for (const tag of tags) {
    const match = normalizeLocale(tag);
    if (match) return match;
  }
  return DEFAULT_LOCALE;
}

/** Same storage key as the web client, so the choice has one name. */
export const LOCALE_STORAGE_KEY = 'r1-locale';