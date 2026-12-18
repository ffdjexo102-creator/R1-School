// ─── R1 University: settings — learning ───────────────────────────────────────
// The learning configuration R1 actually supports: the educational stage
// (persisted on the profile, drives lessons and generated content) plus the
// read-only level from the welcome diagnostic. Stage is edited in exactly one
// place — here, not in Account.

'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { R1Error, R1Section } from '@/components/r1/R1';
import { R1Field } from '@/components/r1/R1Forms';
import { SettingsStatus } from '@/features/settings/SettingsStatus';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/lib/i18n/provider';

export function LearningSection() {
  const { user, updateProfile } = useAuth();
  const { t, formatNumber } = useI18n();

  const [stage, setStage] = useState(user?.stage || 'Stage 1');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  if (!user) return null;

  const pristine = stage === (user.stage || 'Stage 1');

  const reset = () => {
    setStage(user.stage || 'Stage 1');
    setNotice(null);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSaving(true);
    try {
      const res = await updateProfile({ stage });
      if (res.success) {
        setNotice({ type: 'success', msg: t('settings.profileUpdated') });
        setTimeout(() => setNotice(null), 4000);
      } else {
        setNotice({ type: 'error', msg: res.error || t('settings.profileFailed') });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-10">
      <R1Section label={t('settings.educationalStage')} hint={t('settings.stagePreferenceHint')}>
        <div className="border-t-2 border-[var(--color-border-emphasized)] pt-5">
          {notice &&
            (notice.type === 'success' ? (
              <div className="pb-4">
                <SettingsStatus state="saved" message={notice.msg} data-testid="settings-learning-saved" />
              </div>
            ) : (
              <div className="pb-4">
                <R1Error message={notice.msg} />
              </div>
            ))}
          <form onSubmit={save} className="max-w-md space-y-4">
            <R1Field label={t('settings.educationalStage')} htmlFor="settings-stage">
              <Select id="settings-stage" value={stage} onChange={(e) => setStage(e.target.value)}>
                <option value="Stage 1">{t('settings.stage1')}</option>
                <option value="Stage 2">{t('settings.stage2')}</option>
                <option value="Stage 3">{t('settings.stage3')}</option>
                <option value="Stage 4">{t('settings.stage4')}</option>
              </Select>
            </R1Field>
            {/* Above the actions row: `.r1-form-actions` stacks full-width and
                column-reverse on a phone, so a chip inside it would land under
                the buttons instead of before them. */}
            <SettingsStatus
              state={saving ? 'saving' : !pristine ? 'unsaved' : null}
              data-testid="settings-learning-status"
            />
            <div className="flex flex-wrap items-center gap-2 r1-form-actions">
              <Button type="submit" disabled={saving || pristine} className="h-10 px-6 text-xs font-semibold min-h-[44px]">
                {saving ? t('common.saving') : t('common.save')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={pristine || saving}
                onClick={reset}
                className="h-10 px-4 text-xs font-semibold min-h-[44px]"
              >
                {t('settings.discardChanges')}
              </Button>
            </div>
          </form>
        </div>
      </R1Section>

      <R1Section label={t('settings.currentLevel')} hint={t('settings.currentLevelHint')}>
        <div className="flex flex-wrap items-center gap-4 border-t-2 border-[var(--color-border-emphasized)] pt-5">
          <p className="font-display text-[22px] tabular-nums text-[var(--color-text-primary)]">
            {t('dashboard.level', { level: formatNumber(user.level ?? 1) })}
          </p>
          <Link
            href="/welcome"
            className="ms-auto inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-text-accent)] underline-offset-4 hover:underline"
          >
            {t('settings.openWelcome')}
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </div>
      </R1Section>
    </div>
  );
}
