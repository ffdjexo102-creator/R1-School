'use client';

import React, { useEffect, useState } from 'react';
import { PLANS, PLAN_IDS, type BillingPeriod, type PlanId } from '@/lib/plans/config';
import { isLaunchTrialActive, getLaunchTrialInfo } from '@/lib/plans/launch';
import BillingToggle from './BillingToggle';
import CurrentPlanBanner from './CurrentPlanBanner';
import PlanCard from './PlanCard';
import FeatureComparison from './FeatureComparison';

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
    if (launchActive) {
      // During launch trial, selecting paid plan is free trial — no payment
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
      // Outside launch trial, would require payment — for now just select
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

  return (
    <div className="mx-auto w-full max-w-6xl pb-10">
        {/* NOTE: header, page padding, scroll container, and mobile clearance
            all come from the shared shell ((app)/layout main). This component
            renders content only — no viewport, header, or scroll of its own. */}
        {/* 01 — Intro */}
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
            Plans
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
            Choose the right R1 University plan.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Start free. Upgrade when you need more lessons, unlimited AI Tutor,
            and full lab access. Change or cancel anytime — Free is always available.
          </p>
          {launchActive && (
            <p className="mt-4 border-l-2 border-amber-400 pl-3 text-[13px] font-medium leading-relaxed text-slate-700 dark:text-slate-300">
              7-Day Launch Trial — all paid plans free during launch (Sept 7–14, 2026).
              No payment required.
            </p>
          )}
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
        <div className="mt-8">
          <BillingToggle period={period} onChange={setPeriod} />
        </div>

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
        <section id="compare" aria-labelledby="compare-heading" className="mt-16 scroll-mt-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
              Comparison
            </p>
            <h2
              id="compare-heading"
              className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            >
              Compare plans
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Every plan side by side — price, usage limits, and included features
              for the selected billing period.
            </p>
          </div>
          <div className="mt-6">
            <FeatureComparison period={period} />
          </div>
        </section>

        {/* 06 — Billing transparency */}
        <section aria-labelledby="billing-heading" className="mt-16 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
            Billing
          </p>
          <h2
            id="billing-heading"
            className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
          >
            How billing works
          </h2>
          <ul className="mt-4 space-y-2 text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">
            <li>3 Months: monthly price × 3 with a 3% discount.</li>
            <li>Yearly: monthly price × 12 with a 5% discount.</li>
            <li>All prices in DH, billed as whole cents — no rounding surprises.</li>
            <li>Launch trial: Sept 7–14, 2026 — all paid plans free to try, no payment method required, no auto-charge.</li>
            <li>After launch: standard pricing applies. Upgrading is explicit, and Free remains available.</li>
          </ul>
        </section>
    </div>
  );
}
