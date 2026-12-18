// ─── R1 University: settings — privacy ───────────────────────────────────────
// Honest privacy controls: what R1 stores and where, plus the two things the
// user can actually do here — manage the session (in Account) and clear the
// preferences kept on this device. No fake export/delete-all buttons: there
// is no such backend, so none is implied.

'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { R1Note, R1Section } from '@/components/r1/R1';
import { useI18n } from '@/lib/i18n/provider';

/**
 * Device-only preference keys this section is allowed to clear. Account,
 * session and content keys are deliberately absent: clearing them would sign
 * the user out or destroy work, which is not what this control promises.
 */
export const LOCAL_PREFERENCE_KEYS = [
  'r1_school_theme',
  'r1_school_theme_palette',
  'r1-agent-pill-pos-v1',
  'r1-presentation-agent-model',
  'r1-sidebar-collapsed',
] as const;

export function clearLocalPreferences(): void {
  for (const key of LOCAL_PREFERENCE_KEYS) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* blocked storage — nothing to clear */
    }
  }
}

export function PrivacySection() {
  const { t } = useI18n();
  const [armed, setArmed] = useState(false);
  const [cleared, setCleared] = useState(false);

  const onClear = () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    clearLocalPreferences();
    setArmed(false);
    setCleared(true);
    setTimeout(() => setCleared(false), 4000);
  };

  return (
    <div className="space-y-10">
      <R1Section label={t('settings.yourData')}>
        <div className="border-t-2 border-[var(--color-border-emphasized)] pt-5">
          <p className="max-w-2xl text-[13px] leading-relaxed text-[var(--color-text-secondary)]">
            {t('settings.yourDataBody')}
          </p>
        </div>
      </R1Section>

      <R1Section label={t('settings.thisDevice')} hint={t('settings.appliesInstantly')}>
        <div className="space-y-4 border-t-2 border-[var(--color-border-emphasized)] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 max-w-xl">
              <p className="text-[14px] font-semibold text-[var(--color-text-primary)]">
                {t('settings.clearLocal')}
              </p>
              <R1Note className="mt-1">{t('settings.clearLocalBody')}</R1Note>
            </div>
            <Button
              type="button"
              variant={armed ? 'destructive' : 'outline'}
              size="sm"
              onClick={onClear}
              data-testid="settings-clear-local"
              className="text-xs font-semibold min-h-[44px] w-full sm:w-auto"
            >
              {armed ? t('settings.clearLocalArm') : t('settings.clearLocal')}
            </Button>
          </div>
          {cleared && (
            <p className="text-xs font-medium text-[var(--color-on-success-muted)]" role="status">
              {t('settings.cleared')}
            </p>
          )}
        </div>
      </R1Section>
    </div>
  );
}
