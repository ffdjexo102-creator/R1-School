'use client';

// ─── R1 University: settings ─────────────────────────────────────────────────
// A real application settings system, clearly separated from Profile:
// Account (identity, security, session) · Appearance (theme, language) ·
// AI & providers (connection foundation + agent default; Agent 3 integrates
// the provider system here) · Learning (stage, level) · Privacy (data notes,
// device controls). One tablist, five panels; panels stay mounted hidden so
// half-filled forms survive navigation.

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { R1Masthead } from '@/components/r1/R1';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/lib/i18n/provider';
import {
  AccountSection,
} from '@/features/settings/AccountSection';
import { AppearanceSection } from '@/features/settings/AppearanceSection';
import { AiProvidersSection } from '@/features/settings/AiProvidersSection';
import { LearningSection } from '@/features/settings/LearningSection';
import { PrivacySection } from '@/features/settings/PrivacySection';
import { SETTINGS_SECTIONS, SettingsNav, type SettingsSectionId } from '@/features/settings/SettingsNav';
import { cn } from '@/lib/utils';

function sectionFromHash(): SettingsSectionId | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '');
  return (SETTINGS_SECTIONS as readonly string[]).includes(hash)
    ? (hash as SettingsSectionId)
    : null;
}

export default function SettingsPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { t } = useI18n();

  const [active, setActive] = useState<SettingsSectionId>('account');

  // Deep-linkable sections (#account … #privacy) without a route per tab.
  useEffect(() => {
    const fromHash = sectionFromHash();
    if (fromHash) setActive(fromHash);
  }, []);

  const select = useCallback((next: SettingsSectionId) => {
    setActive(next);
    try {
      window.history.replaceState(null, '', `#${next}`);
    } catch {
      /* non-history environments (tests) — selection still applies */
    }
  }, []);

  if (!user) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
        <p className="r1-kicker text-slate-400">{t('app.name')}</p>
        <p className="r1-display mt-3 text-2xl text-slate-900 dark:text-white">{t('settings.signInPrompt')}</p>
        <Button onClick={() => router.push('/auth/login')} className="mt-6">{t('dashboard.signIn')}</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-10">
      <R1Masthead
        kicker={t('settings.account')}
        title={t('settings.title')}
        lede={t('settings.lede')}
        meta={t('settings.provider', { provider: user.provider || 'email' }) + ` · ${user.email}`}
      />

      <div className="grid gap-8 md:grid-cols-[220px_minmax(0,1fr)] md:gap-10">
        <nav aria-label={t('settings.navLabel')} className="md:sticky md:top-4 md:self-start">
          <SettingsNav active={active} onSelect={select} />
        </nav>
        <div className="min-w-0">
          {SETTINGS_SECTIONS.map((id) => (
            <section
              key={id}
              id={`settings-panel-${id}`}
              role="tabpanel"
              aria-labelledby={`settings-tab-${id}`}
              tabIndex={0}
              className={cn(active === id ? 'block' : 'hidden')}
              data-testid={`settings-panel-${id}`}
            >
              {id === 'account' && <AccountSection />}
              {id === 'appearance' && <AppearanceSection />}
              {id === 'ai' && <AiProvidersSection />}
              {id === 'learning' && <LearningSection />}
              {id === 'privacy' && <PrivacySection />}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
