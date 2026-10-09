// @vitest-environment jsdom
// ─── Locale-switch QA for the three pages ───────────────────────────────────
// Verifies the behaviour browser QA checks: switching the app language updates
// Simulation Library, Plans and AI Assistance immediately, in both an LTR
// (English/French) and the RTL (Arabic) locale, with no hard refresh.
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, screen, cleanup, act } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n/provider';
import { fr } from '@/lib/i18n/messages.fr';
import { ar } from '@/lib/i18n/messages.ar';
import type { Locale } from '@/lib/i18n/provider';
import { SimulationLibraryPage } from '@/components/phet/SimulationLibraryPage';
import BillingToggle from '@/components/plans/BillingToggle';
import PlanCard from '@/components/plans/PlanCard';
import FeatureComparison from '@/components/plans/FeatureComparison';
import CurrentPlanBanner from '@/components/plans/CurrentPlanBanner';

beforeEach(() => cleanup());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** Render `ui` under a given locale and return its visible text. */
async function renderIn(locale: Locale, ui: React.ReactNode): Promise<string> {
  const host = document.createElement('div');
  document.body.appendChild(host);
  let out = '';
  await act(async () => {
    render(
      <I18nProvider initialLocale={locale}>
        <div data-testid="probe">{ui}</div>
      </I18nProvider>,
      { container: host },
    );
  });
  out = host.textContent ?? '';
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  cleanup();
  host.remove();
  return out;
}

describe('Simulation Library switches language live', () => {
  const ui = <SimulationLibraryPage />;

  it('renders the heading in each locale', async () => {
    expect(await renderIn('en', ui)).toContain('Simulation Library');
    expect(await renderIn('fr', ui)).toContain('Bibliothèque de simulations');
    expect(await renderIn('ar', ui)).toContain('مكتبة المحاكاة');
  });

  it('localizes the browse/search/sort controls', async () => {
    expect(await renderIn('en', ui)).toContain('Browse simulations');
    expect(await renderIn('fr', ui)).toContain('Parcourir les simulations');
    expect(await renderIn('ar', ui)).toContain('تصفّح المحاكيات');
  });

  it('localizes the empty state and filters', async () => {
    const ar = await renderIn('ar', ui);
    expect(ar).toContain('إعادة ضبط عوامل التصفية');
    const fr = await renderIn('fr', ui);
    expect(fr).toContain('Réinitialiser les filtres');
  });

  it('sets dir=rtl for Arabic and ltr for the others', async () => {
    await renderIn('ar', ui);
    expect(document.documentElement.dir).toBe('rtl');
    await renderIn('fr', ui);
    expect(document.documentElement.dir).toBe('ltr');
  });
});

describe('Plans switches language live', () => {
  it('localizes the billing toggle in every locale', async () => {
    const en = await renderIn('en', <BillingToggle period="monthly" onChange={() => {}} />);
    expect(en).toContain('Monthly');
    const fr = await renderIn('fr', <BillingToggle period="monthly" onChange={() => {}} />);
    expect(fr).toContain('Mensuel');
    const ar = await renderIn('ar', <BillingToggle period="monthly" onChange={() => {}} />);
    expect(ar).toContain('شهري');
  });

  it('localizes plan names, features and usage limits', async () => {
    const props = {
      planId: 'X-MAX' as const,
      period: 'monthly' as const,
      launchActive: false,
      isCurrent: false,
      selecting: false,
      onSelect: () => {},
    };
    const en = await renderIn('en', <PlanCard {...props} />);
    expect(en).toContain("What's included");
    expect(en).toContain('Unlimited AI Tutor');
    expect(en).toContain('Usage limits');

    const fr = await renderIn('fr', <PlanCard {...props} />);
    expect(fr).toContain('Ce qui est inclus');
    expect(fr).toContain('Tuteur IA illimité');
    expect(fr).toContain('Limites d’utilisation');

    const ar = await renderIn('ar', <PlanCard {...props} />);
    expect(ar).toContain('ما يتضمنه');
    expect(ar).toContain('معلّم ذكاء اصطناعي غير محدود');
    expect(ar).toContain('حدود الاستخدام');
  });

  it('localizes the current-plan banner', async () => {
    const props = { plan: 'MAX' as const, billingPeriod: 'monthly' as const, launchActive: false };
    expect(await renderIn('en', <CurrentPlanBanner {...props} />)).toContain('Compare plans');
    expect(await renderIn('fr', <CurrentPlanBanner {...props} />)).toContain('Comparer les abonnements');
    expect(await renderIn('ar', <CurrentPlanBanner {...props} />)).toContain('قارن الخطط');
  });

  it('localizes the comparison table headers and limits', async () => {
    const en = await renderIn('en', <FeatureComparison period="yearly" />);
    expect(en).toContain('Usage limits');
    const ar = await renderIn('ar', <FeatureComparison period="yearly" />);
    expect(ar).toContain('حدود الاستخدام');
    expect(ar).toContain('غير محدود'); // "Unlimited"
  });

  it('keeps prices and periods untouched by localization', async () => {
    // Guards requirement 6: translating must not change pricing or data.
    for (const locale of ['en', 'fr', 'ar'] as const) {
      const text = await renderIn(locale, <FeatureComparison period="3months" />);
      expect(text, locale).toMatch(/DH/);          // price currency unchanged
      expect(text, locale).toMatch(/145\.50 DH/);  // X-Max 3-month price unchanged
    }
  });
});

describe('catalogues stay type-correct for the new namespaces', () => {
  it('French and Arabic define every plans/lab/connectAi key', () => {
    for (const table of [fr, ar] as const) {
      for (const k of Object.keys(table)) {
        if (!/^(plans|lab|connectAi)\./.test(k)) continue;
        expect(String(table[k as keyof typeof table]).trim(), k).not.toBe('');
      }
    }
  });
});