// ─── R1 Course Generator: shared generation controls ─────────────────────────
// The language and level pickers appear in three of the four mode forms. They
// were three hand-copied <select> blocks with hardcoded English options, which
// is why the level list read in English inside an Arabic form. Extracted here
// so one control serves all of them and the option lists live in exactly one
// place (see lib/courses/options.ts).
//
// All spacing uses logical properties (ps/pe/start/end) rather than left/right,
// because these forms sit inside an RTL document when the interface is Arabic.

'use client';

import React from 'react';
import { useI18n } from '@/lib/i18n/provider';
import {
  GENERATOR_LANGUAGES,
  GENERATOR_LEVELS,
  type GeneratorLanguage,
  type GeneratorLevel,
} from '@/lib/courses/options';
import { cn } from '@/lib/utils';
import { Select } from '@/components/ui/select';

export const FIELD_LABEL =
  'mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]';
export const FIELD_INPUT =
  'h-10 w-full rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-surface)] px-2.5 text-[13px] text-[var(--color-text-primary)] outline-none transition-colors placeholder:text-[var(--color-text-disabled)] hover:border-[var(--color-border-emphasized)] focus:border-[var(--color-accent)] focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50';

/** Label + control, so every form field gets identical vertical rhythm. */
export function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('block', className)}>
      <span className={FIELD_LABEL}>{label}</span>
      {children}
    </label>
  );
}

export function LanguageSelect({
  value,
  onChange,
  testId,
}: {
  value: string;
  onChange: (next: string) => void;
  testId?: string;
}) {
  const { t } = useI18n();
  return (
    <Field label={t('common.language')}>
      <Select
        className="w-full"
        value={value}
        data-testid={testId}
        aria-label={t('common.language')}
        onChange={(e) => onChange(e.target.value)}
      >
        {GENERATOR_LANGUAGES.map((l: GeneratorLanguage) => (
          <option key={l.value} value={l.value}>
            {l.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function LevelSelect({
  value,
  onChange,
  testId,
}: {
  value: string;
  onChange: (next: string) => void;
  testId?: string;
}) {
  const { t } = useI18n();
  return (
    <Field label={t('common.level')}>
      <Select
        className="w-full"
        value={value}
        data-testid={testId}
        aria-label={t('common.level')}
        onChange={(e) => onChange(e.target.value)}
      >
        {GENERATOR_LEVELS.map((l: GeneratorLevel) => (
          <option key={l.value} value={l.value}>
            {t(l.labelKey)}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** The language + level pair: stacked full-width on a phone (a 116px select is
 *  too narrow for translated level names), side by side from `sm` up so every
 *  form lines up on desktop. */
export function LanguageAndLevel({
  language,
  onLanguage,
  level,
  onLevel,
  languageTestId,
  levelTestId,
}: {
  language: string;
  onLanguage: (next: string) => void;
  level: string;
  onLevel: (next: string) => void;
  languageTestId?: string;
  levelTestId?: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <LanguageSelect value={language} onChange={onLanguage} testId={languageTestId} />
      <LevelSelect value={level} onChange={onLevel} testId={levelTestId} />
    </div>
  );
}