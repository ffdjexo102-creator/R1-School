import { Check, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  PLANS,
  formatPrice,
  getMonthlyEquivalent,
  getPriceForPeriod,
  getSavings,
  type BillingPeriod,
  type PlanId,
} from '@/lib/plans/config';
import { cn } from '@/lib/utils';

const POSITIONING: Record<PlanId, string> = {
  FREE: 'For getting started.',
  MAX: 'For regular learners.',
  'X-MAX': 'For ambitious learners.',
  'ULTRA MAX': 'For unlimited learning.',
};

const PERIOD_SUFFIX: Record<BillingPeriod, string> = {
  monthly: 'per month',
  '3months': 'per 3 months',
  yearly: 'per year',
};

function limitText(value: number | null, unlimitedLabel: string): string {
  return value === null ? unlimitedLabel : String(value);
}

export default function PlanCard({
  planId,
  period,
  launchActive,
  isCurrent,
  selecting,
  onSelect,
}: {
  planId: PlanId;
  period: BillingPeriod;
  launchActive: boolean;
  isCurrent: boolean;
  selecting: boolean;
  onSelect: (plan: PlanId) => void;
}) {
  const plan = PLANS[planId];
  const price = getPriceForPeriod(plan, period);
  const savings = getSavings(plan, period);
  const original =
    period === 'monthly' ? null : plan.monthlyCents * (period === '3months' ? 3 : 12);
  const isPaid = plan.monthlyCents > 0;
  const isRecommended = plan.recommended;
  const monthlyEquiv = period === 'monthly' ? null : getMonthlyEquivalent(plan, period);

  const ctaLabel = isCurrent
    ? 'Current plan'
    : selecting
      ? 'Selecting…'
      : launchActive && isPaid
        ? 'Start free trial'
        : planId === 'FREE'
          ? 'Continue Free'
          : `Choose ${plan.displayName}`;

  return (
    <Card
      aria-current={isCurrent ? 'true' : undefined}
      aria-labelledby={`plan-${planId}-name`}
      className={cn(
        'flex h-full flex-col shadow-none',
        isRecommended && 'border-slate-900 dark:border-slate-100'
      )}
    >
      {/* Name + positioning — fixed height so prices align across cards */}
      <div className="min-h-[52px]">
        <div className="flex items-center justify-between gap-2">
          <h3
            id={`plan-${planId}-name`}
            className="text-sm font-bold uppercase tracking-[0.08em] text-slate-900 dark:text-white"
          >
            {plan.displayName}
          </h3>
          {isRecommended && (
            <span className="shrink-0 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-slate-100">
              Recommended
            </span>
          )}
        </div>
        <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">
          {POSITIONING[planId]}
        </p>
      </div>

      {/*
        Price — fixed height so CTAs align across cards in every state
        (monthly / discounted / launch trial / free). Tallest combination is
        launch + discounted period: price + context + strikethrough + billing
        line ≈ 102px, hence min-h-[104px].
      */}
      <div className="mt-3 min-h-[104px]">
        {isPaid && launchActive ? (
          <>
            <p className="text-[28px] font-bold leading-8 tracking-tight text-slate-900 dark:text-white">
              Free
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Free during launch • then {formatPrice(price)}
            </p>
            {original !== null && (
              <p className="mt-0.5 text-xs text-slate-400 line-through dark:text-slate-500">
                {formatPrice(original)} → {formatPrice(price)}
              </p>
            )}
          </>
        ) : (
          <>
            <p className="text-[28px] font-bold leading-8 tracking-tight text-slate-900 dark:text-white">
              {formatPrice(price)}
              {isPaid && (
                <span className="ml-1 align-middle text-[13px] font-medium text-slate-500 dark:text-slate-400">
                  / {PERIOD_SUFFIX[period].replace('per ', '')}
                </span>
              )}
            </p>
            {original !== null ? (
              <p className="mt-1 text-xs text-slate-400 line-through dark:text-slate-500">
                {formatPrice(original)} → {formatPrice(price)}
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isPaid ? 'Billed monthly.' : 'Free forever. No payment required.'}
              </p>
            )}
          </>
        )}
        {/* Billing context — always rendered for paid multi-period plans */}
        {isPaid && period !== 'monthly' && monthlyEquiv !== null && (
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Billed every {period === '3months' ? '3 months' : 'year'} · ≈
            {formatPrice(monthlyEquiv)}/mo
            {savings ? ` · Save ${savings.percent}%` : ''}
          </p>
        )}
      </div>

      {/* CTA */}
      <div className="mt-4">
        <Button
          variant={isRecommended && !isCurrent ? 'default' : 'outline'}
          className="w-full"
          disabled={isCurrent || selecting}
          onClick={() => onSelect(planId)}
        >
          {selecting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          {ctaLabel}
        </Button>
        {launchActive && isPaid && !isCurrent && (
          <p className="mt-2 text-center text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            No payment required during launch. No auto-charge after 7 days.
          </p>
        )}
      </div>

      <hr className="my-4 border-slate-200 dark:border-slate-800" />

      {/* What's included — real feature list from plan config */}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
          What&apos;s included
        </p>
        <ul className="mt-2 space-y-1.5">
          {plan.features.map((feature) => (
            <li
              key={feature}
              className="flex items-start gap-2 text-[13px] leading-relaxed text-slate-700 dark:text-slate-300"
            >
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
              {feature}
            </li>
          ))}
        </ul>
      </div>

      {/* Usage limits — real entitlement limits from plan config */}
      <div className="mt-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
          Usage limits
        </p>
        <dl className="mt-2 space-y-1.5 text-[13px]">
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">Lessons / month</dt>
            <dd className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {limitText(plan.limits.lessonsPerMonth, 'Unlimited')}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">AI Tutor / day</dt>
            <dd className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {limitText(plan.limits.aiTutorMessagesPerDay, 'Unlimited')}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">Lab simulations</dt>
            <dd className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {limitText(plan.limits.labSims, 'All')}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">Community posts</dt>
            <dd className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {limitText(plan.limits.communityPosts, 'Unlimited')}
            </dd>
          </div>
        </dl>
      </div>
    </Card>
  );
}
