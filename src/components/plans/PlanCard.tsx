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
import { useI18n, type MessageKey } from '@/lib/i18n/provider';
import { PERIOD_KEYS, planDisplayNameKey, planFeatureKeys, planPositioningKey } from '@/lib/plans/i18n-keys';
import { cn } from '@/lib/utils';

const POSITIONING_KEYS: Record<PlanId, MessageKey> = {
  FREE: 'plans.position.FREE',
  MAX: 'plans.position.MAX',
  'X-MAX': 'plans.position.X-MAX',
  'ULTRA MAX': 'plans.position.ULTRA MAX',
};

const PERIOD_SUFFIX: Record<BillingPeriod, MessageKey> = {
  monthly: 'plans.perMonth',
  '3months': 'plans.per3months',
  yearly: 'plans.perYear',
};

function limitText(value: number | null, unlimitedLabel: string): string {
  return value === null ? unlimitedLabel : String(value);
}

export default function PlanCard({
  planId,
  period,
  launchActive,
  launchMessage,
  isCurrent,
  selecting,
  onSelect,
}: {
  planId: PlanId;
  period: BillingPeriod;
  launchActive: boolean;
  /**
   * Set only when the server-reported Global Free Launch Access window is
   * live for THIS plan. It is what turns the card into the explicit 0 MAD
   * launch state; without it the card keeps normal pricing, so the page never
   * looks permanently free.
   */
  launchMessage?: string | null;
  isCurrent: boolean;
  selecting: boolean;
  onSelect: (plan: PlanId) => void;
}) {
  const { t } = useI18n();
  const plan = PLANS[planId];
  const price = getPriceForPeriod(plan, period);
  const savings = getSavings(plan, period);
  const original =
    period === 'monthly' ? null : plan.monthlyCents * (period === '3months' ? 3 : 12);
  const isPaid = plan.monthlyCents > 0;
  const isRecommended = plan.recommended;
  const monthlyEquiv = period === 'monthly' ? null : getMonthlyEquivalent(plan, period);
  const launchFree = isPaid && launchActive && Boolean(launchMessage);
  const planName = t(planDisplayNameKey(planId));

  const ctaLabel = isCurrent
    ? t('plans.current')
    : selecting
      ? t('plans.selecting')
      : launchFree
        ? t('plans.activateFreeCta')
        : launchActive && isPaid
          ? t('plans.startTrial')
          : planId === 'FREE'
            ? t('plans.continueFree')
            : t('plans.choose', { plan: planName });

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
            {planName}
          </h3>
          {isRecommended && (
            <span className="shrink-0 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-slate-100">
              {t('plans.recommended')}
            </span>
          )}
        </div>
        <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">
          {t(POSITIONING_KEYS[planId])}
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
              {launchFree ? '0 DH' : t('plans.free')}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {launchFree
                ? t('plans.freeDuringLaunchPeriod', { price: formatPrice(price) })
                : t('plans.freeDuringLaunch', { price: formatPrice(price) })}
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
                  / {t(PERIOD_KEYS[period])}
                </span>
              )}
            </p>
            {original !== null ? (
              <p className="mt-1 text-xs text-slate-400 line-through dark:text-slate-500">
                {formatPrice(original)} → {formatPrice(price)}
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isPaid ? t('plans.billedMonthly') : t('plans.freeForever')}
              </p>
            )}
          </>
        )}
        {/* Billing context — always rendered for paid multi-period plans */}
        {isPaid && period !== 'monthly' && monthlyEquiv !== null && (
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t('plans.billedEvery', {
              period: t(PERIOD_KEYS[period]),
              price: formatPrice(monthlyEquiv),
            })}
            {savings ? ` · ${t('plans.savePercent', { percent: savings.percent })}` : ''}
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
            {launchMessage ?? t('plans.noAutoCharge')}
          </p>
        )}
      </div>

      <hr className="my-4 border-slate-200 dark:border-slate-800" />

      {/* What's included — real feature list from plan config */}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
          {t('plans.included')}
        </p>
        <ul className="mt-2 space-y-1.5">
          {plan.features.map((feature, i) => (
            <li
              key={feature}
              className="flex items-start gap-2 text-[13px] leading-relaxed text-slate-700 dark:text-slate-300"
            >
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
              {t(planFeatureKeys(planId)[i] ?? ('plans.included' as MessageKey))}
            </li>
          ))}
        </ul>
      </div>

      {/* Usage limits — real entitlement limits from plan config */}
      <div className="mt-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
          {t('plans.usageLimits')}
        </p>
        <dl className="mt-2 space-y-1.5 text-[13px]">
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">{t('plans.limitLessons')}</dt>
            <dd className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {limitText(plan.limits.lessonsPerMonth, t('plans.unlimited'))}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">{t('plans.limitAi')}</dt>
            <dd className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {limitText(plan.limits.aiTutorMessagesPerDay, t('plans.unlimited'))}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">{t('plans.limitLabs')}</dt>
            <dd className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {limitText(plan.limits.labSims, t('plans.all'))}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">{t('plans.limitCommunity')}</dt>
            <dd className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {limitText(plan.limits.communityPosts, t('plans.unlimited'))}
            </dd>
          </div>
        </dl>
      </div>
    </Card>
  );
}
