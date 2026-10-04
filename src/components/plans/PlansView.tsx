'use client';

import React, { useEffect, useState } from 'react';
import { PLANS, PLAN_IDS, type BillingPeriod, type PlanId } from '@/lib/plans/config';
import { isLaunchTrialActive, getLaunchTrialInfo } from '@/lib/plans/launch';
import BillingToggle from './BillingToggle';
import CurrentPlanBanner from './CurrentPlanBanner';
import PlanCard from './PlanCard';
import FeatureComparison from './FeatureComparison';
import PromotionCheckout from './PromotionCheckout';
import { R1Section, R1Note } from '@/components/r1/R1';

const DEFAULT_MOBILE_PLAN: PlanId =
  PLAN_IDS.find((id) => PLANS[id].recommended) ?? 'X-MAX';

function isBillingPeriod(value: unknown): value is BillingPeriod {
  return value === 'monthly' || value === '3months' || value === 'yearly';
}

export default function PlansPage() {
  const [period, setPeriod] = useState<BillingPeriod>('monthly');
  const [mobilePlan, setMobilePlan] = useState<PlanId>(DEFAULT_MOBILE_PLAN);
  const [currentPlan, setCurrentPlan] = useState<PlanId | null>(null);
  const [userBilling, setUserBilling] = useState<BillingPeriod>('monthly');
  const [isGuest, setIsGuest] = useState(false);
  const [launchActive, setLaunchActive] = useState(false);
  const [selecting, setSelecting] = useState<PlanId | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setLaunchActive(isLaunchTrialActive());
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
    if (plan === 'FREE') {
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
          setMessage(data.message || 'Plan selected.');
        } else {
          setMessage(data.error || 'Failed to select plan.');
        }
      } catch {
        setMessage('Failed to select plan.');
      } finally {
        setSelecting(null);
      }
      return;
    }
    // Paid plans
    if (launchActive) {      // During launch trial, selecting paid plan is free trial — no payment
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
          setMessage('Free during 7-day launch trial — no charge. Enjoy your trial!');
        } else if (res.status === 401) {
          setMessage('Please sign in to start your launch trial.');
        } else {
          setMessage(data.error || 'Failed to start trial.');
        }
      } catch {
        setMessage('Failed to start trial.');
      } finally {
        setSelecting(null);
      }
    } else {
      // Outside the launch trial, a paid plan is NOT self-grantable: the
      // server rejects it with 402. Payment integration is pending, so the
      // supported route to a paid plan today is a promotion code that covers
      // the full price — see <PromotionCheckout /> below.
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
          setMessage('Plan selected.');
        } else {
          setMessage(data.error || 'Failed to select plan.');
        }
      } catch {
        setMessage('Failed to select plan.');
      } finally {
        setSelecting(null);
      }
    }
  };

  const cardProps = (planId: PlanId) => ({
    planId,
    period,
    launchActive,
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
            Choose the right R1 University plan.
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
              launchActive={launchActive}
            />
          </div>
        )}

        {/* 03 — Billing period */}
        <R1Section label="Billing period" hint="Monthly · 3 months · Yearly">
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
            <legend className="sr-only">Choose a plan to preview</legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Choose a plan to preview">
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
                    {PLANS[planId].displayName}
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
            Sign in to choose a plan — your selection is saved to your account.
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
        <R1Section label="Billing" hint="How billing works">
          <ul className="mt-3 space-y-2 border-t border-slate-200 pt-4 text-[13px] leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <li>3 Months: monthly price × 3 with a 3% discount.</li>
            <li>Yearly: monthly price × 12 with a 5% discount.</li>
            <li>All prices in DH, billed as whole cents — no rounding surprises.</li>
            <li>Launch trial: Sept 7–14, 2026 — all paid plans free to try, no payment method required, no auto-charge.</li>
            <li>After launch: standard pricing applies. Upgrading is explicit, and Free remains available.</li>
          </ul>
        </R1Section>
    </div>
  );
}
