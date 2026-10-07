'use client';

import React, { useEffect, useState } from 'react';
import { PLANS, PLAN_IDS, type BillingPeriod, type PlanId } from '@/lib/plans/config';
import { isLaunchTrialActive, getLaunchTrialInfo } from '@/lib/plans/launch';
import { LAUNCH_ACCESS_MESSAGE, type LaunchAccessState } from '@/lib/launch-access/types';
import BillingToggle from './BillingToggle';
import CurrentPlanBanner from './CurrentPlanBanner';
import PlanCard from './PlanCard';
import FeatureComparison from './FeatureComparison';
import PromotionCheckout from './PromotionCheckout';
import { R1Section, R1Note } from '@/components/r1/R1';
import { useI18n } from '@/lib/i18n/provider';
import { planDisplayNameKey } from '@/lib/plans/i18n-keys';

const DEFAULT_MOBILE_PLAN: PlanId =
  PLAN_IDS.find((id) => PLANS[id].recommended) ?? 'X-MAX';

function isBillingPeriod(value: unknown): value is BillingPeriod {
  return value === 'monthly' || value === '3months' || value === 'yearly';
}

export default function PlansPage() {
  const { t } = useI18n();
  const [period, setPeriod] = useState<BillingPeriod>('monthly');
  const [mobilePlan, setMobilePlan] = useState<PlanId>(DEFAULT_MOBILE_PLAN);
  const [currentPlan, setCurrentPlan] = useState<PlanId | null>(null);
  const [userBilling, setUserBilling] = useState<BillingPeriod>('monthly');
  const [isGuest, setIsGuest] = useState(false);
  const [launchActive, setLaunchActive] = useState(false);
  const [launchAccess, setLaunchAccess] = useState<LaunchAccessState | null>(null);
  const [selecting, setSelecting] = useState<PlanId | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setLaunchActive(isLaunchTrialActive());
    // Server-derived launch window. Display only — the server re-checks the
    // same conditions inside the checkout before it grants anything, so a
    // tampered response here could never turn into free access.
    fetch('/api/launch-access', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j && typeof j.active === 'boolean' && Array.isArray(j.planIds)) {
          setLaunchAccess(j as LaunchAccessState);
        }
      })
      .catch(() => {});
    // Fetch current entitlement if authed
    fetch('/api/plans/me')
      .then((r) => {
        if (r.status === 401) {
          setIsGuest(true);
          return null;
        }
        return r.ok ? r.json() : null;
      })
      .then((data) => {
        if (data?.entitlement?.plan) {
          setCurrentPlan(data.entitlement.plan as PlanId);
          setMobilePlan(data.entitlement.plan as PlanId);
        }
        if (isBillingPeriod(data?.entitlement?.billingPeriod)) {
          setUserBilling(data.entitlement.billingPeriod);
        }
        setLaunchActive(data?.entitlement?.launchTrialActive ?? isLaunchTrialActive());
      })
      .catch(() => {});
  }, []);

  const handleSelect = async (plan: PlanId) => {
    setSelecting(plan);
    try {
      const res = await fetch('/api/plans/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, billingPeriod: period }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setCurrentPlan(plan);
        if (data?.launchAccess?.active) {
          // Server-declared launch grant: 0 MAD, entitlement written, expiry
          // already attached to the row.
          setMessage(data.message || LAUNCH_ACCESS_MESSAGE);
        } else if (plan !== 'FREE' && launchActive) {
          setMessage(t('plans.trialFree'));
        } else {
          setMessage(data.message || t('plans.selected'));
        }
      } else if (res.status === 401 && plan !== 'FREE') {
        setMessage('Please sign in to activate this plan.');
      } else {
        setMessage(data.error || t('plans.selectFailed'));
      }
    } catch {
      setMessage(t('plans.selectFailed'));
    } finally {
      setSelecting(null);
    }
  };

  // Per-plan launch state: the legacy trial overlays everything, while Global
  // Free Launch Access only covers the plans the admin included.
  const planLaunch = (planId: PlanId): { active: boolean; message: string | null } => {
    if (launchActive) return { active: true, message: null };
    if (launchAccess?.active && launchAccess.planIds.includes(planId)) {
      return { active: true, message: LAUNCH_ACCESS_MESSAGE };
    }
    return { active: false, message: null };
  };

  const cardProps = (planId: PlanId) => ({
    planId,
    period,
    launchActive: planLaunch(planId).active,
    launchMessage: planLaunch(planId).message,
    isCurrent: currentPlan === planId,
    selecting: selecting === planId,
    onSelect: handleSelect,
  });

  // Default target for the promotion-code box: the plan the student already
  // has (if paid), otherwise the mobile selection, otherwise the recommended
  // plan. The student can change it inside the component.
  const checkoutPlan: PlanId =
    currentPlan && currentPlan !== 'FREE' ? currentPlan : mobilePlan;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-10 pb-10">
        {/* 01 — Intro (Tier 1 type register, content-only: no page header element) */}
        <div className="max-w-2xl">
          <p className="r1-kicker text-slate-400 dark:text-slate-500">
            Plans
          </p>
          <h1 className="r1-display mt-2 text-[30px] font-normal leading-[1.15] tracking-tight text-slate-900 dark:text-white">
            {t('plans.title')}
          </h1>
          <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-slate-500 dark:text-slate-400">
            Start free. Upgrade when you need more lessons, unlimited AI Tutor,
            and full lab access. Change or cancel anytime — Free is always available.
          </p>
          {launchActive && (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              7-Day Launch Trial — all paid plans free during launch (Sept 7–14, 2026).
              No payment required.
            </p>
          )}
          {launchAccess?.active && (
            <p className="mt-3 text-xs font-medium text-slate-700 dark:text-slate-300">
              {LAUNCH_ACCESS_MESSAGE}
              <span className="mt-0.5 block font-normal text-slate-500 dark:text-slate-400">
                Included: {launchAccess.planIds.map((p) => PLANS[p]?.displayName ?? p).join(', ')} ·
                Normal pricing returns when the window closes.
              </span>
            </p>
          )}
          <div className="mt-4 space-y-[3px]" aria-hidden="true">
            <div className="r1-rule" />
            <div className="r1-rule-sub" />
          </div>
        </div>

        {/* 02 — Current plan */}
        {currentPlan && (
          <div className="mt-8">
            <CurrentPlanBanner
              plan={currentPlan}
              billingPeriod={userBilling}
              launchActive={planLaunch(currentPlan).active}
              launchMessage={planLaunch(currentPlan).message}
            />
          </div>
        )}

        {/* 03 — Billing period */}
        <R1Section label={t('plans.billingPeriod')} hint={t('plans.billingPeriodHint')}>
          <div className="mt-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <BillingToggle period={period} onChange={setPeriod} />
          </div>
        </R1Section>

        {/* 03b — Promotion code (server-validated; student picks the target plan) */}
        <PromotionCheckout
          defaultPlan={checkoutPlan}
          billingPeriod={period}
          disabled={isGuest}
          onRedeemed={({ plan: activated, billingPeriod: activatedPeriod }) => {
            setCurrentPlan(activated);
            setUserBilling(activatedPeriod);
            setMobilePlan(activated);
            setMessage(
              `${PLANS[activated].displayName} activated — the promotion code was applied and your plan was updated.`
            );
          }}
        />

        {/* 04 — Plan grid (desktop / tablet) */}
        <div
          data-testid="plan-grid"
          className="mt-6 hidden grid-cols-2 items-stretch gap-4 md:grid lg:grid-cols-4"
        >
          {PLAN_IDS.map((planId) => (
            <PlanCard key={planId} {...cardProps(planId)} />
          ))}
        </div>

        {/* 04b — Plan selector (mobile) */}
        <div data-testid="plan-mobile" className="mt-6 md:hidden">
          <fieldset>
            <legend className="sr-only">{t('plans.previewLegend')}</legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('plans.previewLegend')}>
              {PLAN_IDS.map((planId) => {
                const checked = mobilePlan === planId;
                return (
                  <label
                    key={planId}
                    className={
                      checked
                        ? 'cursor-pointer rounded-lg border border-slate-900 bg-white px-3 py-2 text-center text-[13px] font-semibold text-slate-900 dark:border-slate-100 dark:bg-slate-900 dark:text-white'
                        : 'cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-center text-[13px] font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
                    }
                  >
                    <input
                      type="radio"
                      name="mobile-plan"
                      value={planId}
                      checked={checked}
                      onChange={() => setMobilePlan(planId)}
                      className="sr-only"
                    />
                    {t(planDisplayNameKey(planId))}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="mt-4">
            <PlanCard {...cardProps(mobilePlan)} />
          </div>
        </div>

        {isGuest && !currentPlan && (
          <p className="mt-4 text-[13px] text-slate-500 dark:text-slate-400">
            {t('plans.signInPrompt')}
          </p>
        )}

        {message && (
          <p role="status" className="mt-6 text-sm font-medium text-slate-700 dark:text-slate-300">
            {message}
          </p>
        )}

        {/* 05 — Comparison */}
        <R1Section
          label="Comparison"
          hint="Every plan side by side"
        >
          <div className="mt-3">
            <FeatureComparison period={period} />
          </div>
        </R1Section>

        {/* 06 — Billing transparency */}
        <R1Section label={t('plans.billing')} hint={t('plans.billingHint')}>
          <ul className="mt-3 space-y-2 border-t border-slate-200 pt-4 text-[13px] leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <li>{t('plans.billing.3months')}</li>
            <li>{t('plans.billing.yearly')}</li>
            <li>{t('plans.billing.cents')}</li>
            <li>{t('plans.billing.launch')}</li>
            <li>{t('plans.billing.after')}</li>
          </ul>
        </R1Section>
    </div>
  );
}
