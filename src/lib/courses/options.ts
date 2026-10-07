// ─── R1 Course Generator: option registries ───────────────────────────────────
// The language and level pickers are shared by all four generation forms, and
// they are the one place where a *value* and a *label* must not be the same
// string: the value is posted to the generator and matched server-side against
// a fixed vocabulary, so it stays a stable ASCII token no matter what language
// the interface is in. Only the label is translated.
//
// Keeping these as a single registry (rather than four inline <select>s) means
// adding a language or a level once makes it appear everywhere, and it cannot
// drift between the Dialogue, Quiz and Script forms the way a copy-pasted list
// would.

import type { MessageKey } from '@/lib/i18n/provider';

/**
 * Output languages the generator accepts, in menu order.
 *
 * `label` is an ENDONYM — the language's name in that language, in every
 * interface locale. This is not laziness, it is the same rule the app's own
 * language menu follows: a reader identifies a language by its own name, so
 * "Français" must not become "French" because the interface happens to be
 * English, and "العربية" must not become "Arabic". There is therefore nothing to
 * translate here, and no catalogue key.
 */
export interface GeneratorLanguage {
  /** BCP 47 base subtag — exactly what the API expects. Never translated. */
  value: string;
  /** Endonym, shown in every locale. */
  label: string;
  /** Sets the document `dir`, so a language can be bound to a direction once. */
  rtl: boolean;
}

export const GENERATOR_LANGUAGES: readonly GeneratorLanguage[] = [
  { value: 'en', label: 'English', rtl: false },
  { value: 'ar', label: 'العربية', rtl: true },
  { value: 'fr', label: 'Français', rtl: false },
  { value: 'es', label: 'Español', rtl: false },
] as const;

/** Education levels, in menu order. Values match `courses.level.*`. */
export interface GeneratorLevel {
  value: string;
  labelKey: MessageKey;
}

export const GENERATOR_LEVELS: readonly GeneratorLevel[] = [
  { value: 'primary', labelKey: 'courses.level.primary' },
  { value: 'middle', labelKey: 'courses.level.middle' },
  { value: 'secondary', labelKey: 'courses.level.secondary' },
  { value: 'baccalaureate', labelKey: 'courses.level.baccalaureate' },
  { value: 'university', labelKey: 'courses.level.university' },
] as const;

/** Stage options for Course mode. Values are stable; labels are translated. */
export interface GeneratorStage {
  value: string;
  labelKey: MessageKey;
}

export const GENERATOR_STAGES: readonly GeneratorStage[] = [
  { value: 'Stage 1', labelKey: 'courses.stage1' },
  { value: 'Stage 2', labelKey: 'courses.stage2' },
  { value: 'Stage 3', labelKey: 'courses.stage3' },
  { value: 'Stage 4', labelKey: 'courses.stage4' },
] as const;

export const DEFAULT_LANGUAGE = 'en';
export const DEFAULT_LEVEL = 'secondary';
export const DEFAULT_STAGE = 'Stage 2';

/**
 * Direction of a *generated document*, from its declared output language.
 *
 * This is deliberately separate from the interface locale: a learner reading
 * the app in English can generate an Arabic course, and that document has to
 * lay out right-to-left while the surrounding chrome stays left-to-right.
 */
export function dirForOutputLanguage(language: string | null | undefined): 'rtl' | 'ltr' {
  if (!language) return 'ltr';
  return GENERATOR_LANGUAGES.some((l) => l.value === language && l.rtl) ? 'rtl' : 'ltr';
}