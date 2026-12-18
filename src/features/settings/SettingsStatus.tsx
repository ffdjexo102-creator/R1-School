// ─── R1 University: settings — edit-state marker ───────────────────────────
// One honest, compact marker for the states a form can be in, so every section
// answers the same question the same way: "has what I typed been saved?"
//   unsaved — the form differs from what is stored (amber, never colour alone:
//             the text says it);
//   saving  — a write is in flight;
//   saved   — the last write landed (emerald + the section's own message).
// Errors keep using the shared <R1Error> alert: an error is an event, not a
// resting state, and it must stay announced as one.

'use client';

import React from 'react';
import { Check, Loader2 } from 'lucide-react';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';

export type SettingsEditState = 'unsaved' | 'saving' | 'saved';

export function SettingsStatus({
  state,
  message,
  className,
  'data-testid': testId,
}: {
  state: SettingsEditState | null;
  /** Required for `saved`: the section's own confirmation sentence. */
  message?: string;
  className?: string;
  'data-testid'?: string;
}) {
  const { t } = useI18n();

  if (state === 'unsaved') {
    return (
      <span
        role="status"
        data-testid={testId}
        className={cn('inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--color-on-warning-muted)]', className)}
      >
        <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-warning)]" />
        {t('settings.unsavedChanges')}
      </span>
    );
  }

  if (state === 'saving') {
    return (
      <span
        role="status"
        data-testid={testId}
        className={cn('inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--color-text-secondary)]', className)}
      >
        <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
        {t('common.saving')}
      </span>
    );
  }

  if (state === 'saved') {
    return (
      <span
        role="status"
        data-testid={testId}
        className={cn('inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--color-on-success-muted)]', className)}
      >
        <Check aria-hidden="true" className="h-3.5 w-3.5" />
        {message}
      </span>
    );
  }

  return null;
}
