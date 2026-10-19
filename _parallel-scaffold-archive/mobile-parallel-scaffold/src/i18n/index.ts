import { en, type Catalogue, type MessageKey } from './en';
import { fr } from './fr';
import { ar } from './ar';

export type Locale = 'en' | 'fr' | 'ar';

export const LOCALES: Locale[] = ['en', 'fr', 'ar'];

export const LOCALE_LABELS: Record<Locale, string> = {
  en: 'English',
  fr: 'Français',
  ar: 'العربية',
};

export const CATALOGUES: Record<Locale, Catalogue> = { en, fr, ar };

/** Locales rendered right-to-left. Arabic drives RTL layout in the app shell. */
export const RTL_LOCALES: Locale[] = ['ar'];

export function isRTL(locale: Locale): boolean {
  return RTL_LOCALES.includes(locale);
}

export type TranslateParams = Record<string, string | number>;

/**
 * Interpolate `{name}` placeholders. Unknown placeholders are left intact so a
 * missing param is visible during development rather than silently blank.
 */
export function interpolate(template: string, params?: TranslateParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match
  );
}

export function translate(locale: Locale, key: MessageKey, params?: TranslateParams): string {
  const catalogue = CATALOGUES[locale] ?? CATALOGUES.en;
  const template = catalogue[key] ?? en[key] ?? key;
  return interpolate(template, params);
}

/** Keys whose translations differ from English — used by parity checks. */
export function translationGaps(locale: Locale): MessageKey[] {
  const catalogue = CATALOGUES[locale];
  const keys = Object.keys(en) as MessageKey[];
  return keys.filter((key) => !catalogue[key] || catalogue[key].trim() === '');
}

export type { Catalogue, MessageKey };
export { en, fr, ar };