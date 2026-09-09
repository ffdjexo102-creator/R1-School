'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Sparkles, Crown, Zap, Star, Shield, ArrowRight, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PLANS, PLAN_IDS, formatPrice, getPriceForPeriod, getSavings, getOriginalPrice, type BillingPeriod, type PlanId } from '@/lib/plans/config';
import { isLaunchTrialActive, getLaunchTrialInfo } from '@/lib/plans/launch';
import { cn } from '@/lib/utils';

const ICONS: Record<PlanId, React.ReactNode> = {
  FREE: <Star className="h-5 w-5" />,
  MAX: <Zap className="h-5 w-5" />,
  'X-MAX': <Crown className="h-5 w-5" />,
  'ULTRA MAX': <Sparkles className="h-5 w-5" />,
};

export default function PlansPage() {
  const [period, setPeriod] = useState<BillingPeriod>('monthly');
  const [currentPlan, setCurrentPlan] = useState<PlanId | null>(null);
  const [launchActive, setLaunchActive] = useState(false);
  const [launchInfo, setLaunchInfo] = useState<ReturnType<typeof getLaunchTrialInfo> | null>(null);
  const [selecting, setSelecting] = useState<PlanId | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setLaunchActive(isLaunchTrialActive());
    setLaunchInfo(getLaunchTrialInfo());
    // Fetch current entitlement if authed
    fetch('/api/plans/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.entitlement?.plan) setCurrentPlan(data.entitlement.plan as PlanId);
        if (data?.launch) setLaunchInfo(data.launch);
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

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/80 backdrop-blur dark:border-slate-800 dark:bg-slate-900/80">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <img src="/logo.png" alt="R1 University" className="h-7 w-7 object-contain" />
            <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">R1 University</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/dashboard" className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400">
              Dashboard
            </Link>
            <Badge variant="secondary" className="hidden sm:inline-flex text-[11px]">
              Plans
            </Badge>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            <Shield className="h-3.5 w-3.5" />
            Transparent pricing — no hidden fees
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
            Choose your plan
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Start free, upgrade when you need more. All plans include core learning, community, and lab access. Upgrade anytime.
          </p>
          {launchActive && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-amber-100 px-4 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              7-Day Launch Trial — all paid plans free during launch (Sept 7–14, 2026). No payment required.
            </div>
          )}
        </div>

        {/* Billing selector */}
        <div className="mt-8 flex justify-center">
          <div className="inline-flex items-center rounded-full border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
            {(
              [
                { id: 'monthly', label: 'Monthly' },
                { id: '3months', label: '3 Months' },
                { id: 'yearly', label: 'Yearly' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => setPeriod(opt.id)}
                className={cn(
                  'rounded-full px-4 py-2 text-sm font-medium transition',
                  period === opt.id
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                )}
              >
                {opt.label}
                {opt.id === '3months' && <span className="ml-1.5 text-xs font-semibold text-emerald-600">Save 3%</span>}
                {opt.id === 'yearly' && <span className="ml-1.5 text-xs font-semibold text-emerald-600">Save 5%</span>}
              </button>
            ))}
          </div>
        </div>

        {/* Cards */}
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
          {PLAN_IDS.map((planId) => {
            const plan = PLANS[planId];
            const price = getPriceForPeriod(plan, period);
            const savings = getSavings(plan, period);
            const original = getOriginalPrice(plan, period);
            const isCurrent = currentPlan === planId;
            const isRecommended = plan.recommended;
            const isPaid = plan.monthlyCents > 0;

            return (
              <Card
                key={planId}
                className={cn(
                  'relative overflow-hidden flex flex-col',
                  isRecommended && 'border-slate-900 dark:border-white shadow-lg',
                  isCurrent && 'ring-2 ring-primary'
                )}
              >
                {isRecommended && (
                  <div className="absolute top-0 left-0 right-0 h-1 bg-slate-900 dark:bg-white" />
                )}
                {isRecommended && (
                  <div className="absolute right-3 top-3">
                    <Badge className="bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-[11px]">Recommended</Badge>
                  </div>
                )}
                {launchActive && isPaid && (
                  <div className="absolute left-3 top-3">
                    <Badge variant="secondary" className="bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 text-[11px]">
                      7-Day Launch Trial
                    </Badge>
                  </div>
                )}
                <CardHeader className="pb-4">
                  <div className="flex items-center gap-2">
                    <span className={cn('flex h-8 w-8 items-center justify-center rounded-lg', isRecommended ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300')}>
                      {ICONS[planId]}
                    </span>
                    <CardTitle className="text-base font-bold">{plan.displayName}</CardTitle>
                  </div>
                  <div className="mt-3">
                    {isPaid && launchActive ? (
                      <>
                        <p className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">Free</p>
                        <p className="text-xs text-amber-700 dark:text-amber-300">Free during launch • then {formatPrice(price)}</p>
                        <p className="text-xs text-slate-500 line-through">{formatPrice(original || 0)} → {formatPrice(price)}</p>
                      </>
                    ) : (
                      <>
                        <p className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                          {formatPrice(price)}
                          {isPaid && <span className="text-sm font-medium text-slate-500"> / {period === 'monthly' ? 'month' : period === '3months' ? '3 months' : 'year'}</span>}
                        </p>
                        {savings && <p className="text-xs font-medium text-emerald-600">Save {savings.percent}% • Save {formatPrice(savings.amountCents)}</p>}
                        {original && price !== original && <p className="text-xs text-slate-500 line-through">{formatPrice(original)} → {formatPrice(price)}</p>}
                        {planId === 'ULTRA MAX' && period === 'yearly' && <p className="text-xs text-slate-500">1,200 DH/year → 1,140 DH/year • Save 60 DH/year</p>}
                      </>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    {planId === 'FREE' && 'Entry-level plan.'}
                    {planId === 'MAX' && 'Affordable powerful plan. 20 DH/month.'}
                    {planId === 'X-MAX' && 'Higher-power plan. 50 DH/month.'}
                    {planId === 'ULTRA MAX' && 'Highest tier. 100 DH/month.'}
                  </p>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-4">
                  <ul className="space-y-2">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-auto">
                    {isCurrent ? (
                      <Button variant="outline" className="w-full" disabled>
                        Current plan
                      </Button>
                    ) : (
                      <Button
                        variant={isRecommended ? 'default' : 'outline'}
                        className="w-full gap-1.5"
                        onClick={() => handleSelect(planId)}
                        disabled={selecting === planId}
                      >
                        {selecting === planId ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" /> Selecting...
                          </>
                        ) : launchActive && isPaid ? (
                          <>
                            Start free trial <ArrowRight className="h-4 w-4" />
                          </>
                        ) : planId === 'FREE' ? (
                          <>Continue Free</>
                        ) : (
                          <>Choose {plan.displayName}</>
                        )}
                      </Button>
                    )}
                    {launchActive && isPaid && !isCurrent && (
                      <p className="mt-2 text-center text-[11px] text-amber-700 dark:text-amber-400">No payment required during launch. No auto-charge after 7 days.</p>
                    )}
                    {!launchActive && isPaid && <p className="mt-2 text-center text-[11px] text-slate-500">Billed {period === 'monthly' ? 'monthly' : period === '3months' ? 'every 3 months' : 'yearly'}.</p>}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {message && <p className="mt-6 text-center text-sm font-medium text-slate-700 dark:text-slate-300">{message}</p>}

        <div className="mt-10 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Billing details</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <li>3 Months: monthly × 3 with 3% discount.</li>
            <li>Yearly: monthly × 12 with 5% discount.</li>
            <li>All prices in DH, secure integer billing, no floating-point errors.</li>
            <li>Launch trial: Sept 7–14, 2026 — all paid plans free to try, no payment method required, no auto-charge.</li>
            <li>After launch: normal pricing active, explicit upgrade required. Free remains available.</li>
          </ul>
        </div>
      </main>
    </div>
  );
}
