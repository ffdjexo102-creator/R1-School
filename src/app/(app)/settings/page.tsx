'use client';

// ─── R1 University: settings ─────────────────────────────────────────────────
// A real application settings system, clearly separated from Profile:
// Account (identity, security, session) · Appearance (theme, language) ·
// AI & providers (connection foundation + agent default) · Learning (stage,
// level) · Privacy (data notes, device controls) · Dashboards (staff only).
//
// Two shells, one feature:
//   • Desktop (≥768px) keeps the sidebar tablist — one tablist, panels stay
//     mounted hidden so half-filled forms survive navigation.
//   • A phone drills in from <SettingsHome>, a grouped index of every section
//     with its real title, description and the value saved there. The index
//     and the tablist are display-toggled by CSS only, so both viewports drive
//     the same panels and the same saved state; nothing is duplicated.
//
// Deep links (#account … #dashboards) work in both shells: a hash opens the
// section and, on a phone, its detail view directly.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { R1Masthead } from '@/components/r1/R1';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/lib/i18n/provider';
import { useKeyboardOverlap } from '@/lib/hooks/useKeyboardOverlap';
import {
  AccountSection,
} from '@/features/settings/AccountSection';
import { AppearanceSection } from '@/features/settings/AppearanceSection';
import { AiProvidersSection } from '@/features/settings/AiProvidersSection';
import { LearningSection } from '@/features/settings/LearningSection';
import { PrivacySection } from '@/features/settings/PrivacySection';
import { DashboardsSection } from '@/features/settings/DashboardsSection';
import { SettingsHome } from '@/features/settings/SettingsHome';
import {
  SETTINGS_SECTIONS,
  SETTINGS_SECTION_META,
  SettingsNav,
  settingsSectionsFor,
  type SettingsSectionId,
} from '@/features/settings/SettingsNav';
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
  // Phone-only: which shell is showing. The index (false) or one open section
  // (true). Desktop always shows the panels, so this flag is invisible there.
  const [detailOpen, setDetailOpen] = useState(false);

  const pageRef = useRef<HTMLDivElement | null>(null);

  // iOS does not shrink the layout viewport for the soft keyboard, so the last
  // form rows would sit under it; lift the page while a keyboard overlaps.
  const keyboardOverlap = useKeyboardOverlap();

  // Role-aware section list — the Dashboards tab exists for staff, whose
  // routes the middleware already guards.
  const sections = useMemo(() => settingsSectionsFor(user?.roles), [user?.roles]);

  // Deep-linkable sections (#account … #dashboards) without a route per tab.
  // The hash is honoured only when the role-aware list actually contains it, and
  // re-checked when roles resolve (the first paint may predate the role fetch).
  // A hash also opens the phone detail view, so /settings#ai lands where it
  // promises on every viewport.
  useEffect(() => {
    const fromHash = sectionFromHash();
    if (fromHash && sections.includes(fromHash)) {
      setActive(fromHash);
      setDetailOpen(true);
    }
  }, [sections]);

  // Safety net: a stored active section the current roles may no longer see.
  useEffect(() => {
    if (sections.length > 0 && !sections.includes(active)) {
      setActive('account');
      setDetailOpen(false);
    }
  }, [sections, active]);

  const focusTop = useCallback(() => {
    // The (app) group scrolls in its own <main>; bring the new view to its top
    // instead of leaving the reader mid-form.
    try {
      pageRef.current?.scrollIntoView?.({ block: 'start' });
    } catch {
      /* environments without layout (tests) — selection still applies */
    }
  }, []);

  const select = useCallback((next: SettingsSectionId) => {
    setActive(next);
    try {
      window.history.replaceState(null, '', `#${next}`);
    } catch {
      /* non-history environments (tests) — selection still applies */
    }
  }, []);

  // Phone: drill into a section from the index.
  const openSection = useCallback(
    (next: SettingsSectionId) => {
      select(next);
      setDetailOpen(true);
      focusTop();
    },
    [focusTop, select],
  );

  // Phone: back to the index. The hash is dropped so a reload lands on the
  // index, not inside a section the reader just left.
  const backToIndex = useCallback(() => {
    setDetailOpen(false);
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    } catch {
      /* non-history environments (tests) — the view still switches back */
    }
    focusTop();
  }, [focusTop]);

  const activeMeta = SETTINGS_SECTION_META[active];

  if (!user) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
        <p className="r1-kicker text-[var(--color-text-secondary)]">{t('app.name')}</p>
        <p className="r1-display mt-3 text-2xl text-[var(--color-text-primary)]">{t('settings.signInPrompt')}</p>
        <Button onClick={() => router.push('/auth/login')} className="mt-6">{t('dashboard.signIn')}</Button>
      </div>
    );
  }

  return (
    <div
      ref={pageRef}
      className="mx-auto max-w-6xl space-y-8 pb-10"
      style={keyboardOverlap > 0 ? { paddingBottom: keyboardOverlap + 40 } : undefined}
    >
      {/* Page masthead — steps aside on a phone while a section is open, so the
          drill-in header is the one heading the reader sees there. */}
      <div className={cn(detailOpen && 'hidden md:block')}>
        <R1Masthead
          kicker={t('settings.account')}
          title={t('settings.title')}
          lede={t('settings.lede')}
          meta={t('settings.provider', { provider: user.provider || 'email' }) + ` · ${user.email}`}
        />
      </div>

      {/* Phone: the Settings index (grouped categories → detail views). */}
      <div className={cn('md:hidden', detailOpen && 'hidden')} data-testid="settings-home-view">
        <SettingsHome sections={sections} onSelect={openSection} />
      </div>

      {/* Phone: the open section — back control + its own editorial masthead. */}
      <div className={cn('md:hidden', !detailOpen && 'hidden')} data-testid="settings-detail-view">
        <button
          type="button"
          onClick={backToIndex}
          data-testid="settings-back"
          className="-ms-2 inline-flex items-center gap-1.5 rounded-[var(--radius-element,8px)] px-2 py-1.5 text-[13px] font-semibold text-[var(--color-text-secondary)] transition-colors hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t('settings.backToSettings')}
        </button>
        <div className="mt-3">
          <R1Masthead
            kicker={t('settings.title')}
            title={t(activeMeta.titleKey)}
            lede={t(activeMeta.ledeKey)}
          />
        </div>
      </div>

      <div
        className={cn(
          'grid gap-8 md:grid-cols-[220px_minmax(0,1fr)] md:gap-10',
          !detailOpen && 'hidden md:grid',
        )}
      >
        <nav
          aria-label={t('settings.navLabel')}
          className="hidden md:sticky md:top-4 md:block md:self-start"
        >
          <SettingsNav active={active} onSelect={select} sections={sections} />
        </nav>
        <div className="min-w-0">
          {sections.map((id) => (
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
              {id === 'dashboards' && <DashboardsSection />}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
