'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Loader2, Tag, CheckCircle2, AlertCircle } from 'lucide-react';
import { formatPrice, PLANS, PLAN_IDS, type BillingPeriod, type PlanId } from '@/lib/plans/config';
import type { PromotionQuote, RedemptionReason } from '@/lib/promotions/types';
import { useI18n, type MessageKey } from '@/lib/i18n/provider';
import { PROMO_PERIOD_KEYS, planDisplayNameKey } from '@/lib/plans/i18n-keys';

/** FREE is never promoted — it costs nothing to begin with. */
const PAID_PLAN_IDS = PLAN_IDS.filter((p) => p !== 'FREE');

export interface PromotionCheckoutProps {
  /** Plan the code targets unless the student picks another. */
  defaultPlan: PlanId;
  billingPeriod: BillingPeriod;
  disabled?: boolean;
  onRedeemed: (result: { plan: PlanId; billingPeriod: BillingPeriod; quote: PromotionQuote }) => void;
}

/**
 * Promotion code entry for the plan checkout.
 *
 * CRITICAL: this component performs NO arithmetic on money. Every figure it
 * shows — original price, discount, final price, whether a card is needed —
 * is read verbatim from the server response of `/api/promotions/validate` or
 * `/api/promotions/redeem`, which delegate to PostgreSQL `promotion_assess`.
 * There is deliberately no `final = original - original * pct` in this file;
 * duplicating that here is exactly how client/server pricing drift starts.
 *
 * The 100% case is also entirely server-driven: the server returns
 * `requiresPayment: false` with `finalAmountCents: 0`, and this component
 * then activates the plan without ever asking for a card. A client cannot
 * force that path — it only reflects the verdict.
 */
export default function PromotionCheckout({
  defaultPlan,
  billingPeriod,
  disabled = false,
  onRedeemed,
}: PromotionCheckoutProps) {
  const { t } = useI18n();
  const [targetPlan, setTargetPlan] = useState<PlanId>(defaultPlan);
  const [code, setCode] = useState('');
  const [quote, setQuote] = useState<PromotionQuote | null>(null);
  const [reason, setReason] = useState<RedemptionReason | null>(null);
  const [checking, setChecking] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Any change of plan or billing period invalidates the current verdict —
  // plan eligibility is part of the server's decision, so a quote for one
  // plan must never be reused for another.
  useEffect(() => {
    setQuote(null);
    setReason(null);
    setDone(false);
  }, [targetPlan, billingPeriod]);

  const applyCode = useCallback(
    async (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed) {
        setQuote(null);
        setReason(null);
        setError('');
        return;
      }
      setChecking(true);
      setError('');
      try {
        const res = await fetch('/api/promotions/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: trimmed, plan: targetPlan, billingPeriod }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) {
          setQuote(null);
          setReason(null);
          setError(j.error || t('plans.promo.checkFailed'));
          return;
        }
        setReason((j.reason as RedemptionReason | null) ?? null);
        setQuote(j.quote ?? null);
      } catch {
        setQuote(null);
        setReason(null);
        setError(t('plans.promo.checkFailed'));
      } finally {
        setChecking(false);
      }
    },
    [targetPlan, billingPeriod, t]
  );

  // Debounced live check as the student types.
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!code.trim()) {
      setQuote(null);
      setReason(null);
      return;
    }
    debounceRef.current = setTimeout(() => {
      void applyCode(code);
    }, 400);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [code, applyCode]);

  const activate = async () => {
    if (!quote) return;
    setRedeeming(true);
    setError('');
    try {
      const res = await fetch('/api/promotions/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Only the code, plan and period are sent. No discount, no price,
        // no client-computed amount — the server recomputes all of it.
        body: JSON.stringify({ code: code.trim(), plan: targetPlan, billingPeriod }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReason((j.reason as RedemptionReason | null) ?? null);
        setError(j.error || t('plans.promo.applyFailed'));
        return;
      }
      setDone(true);
      setReason(null);
      onRedeemed({
        plan: targetPlan,
        billingPeriod,
        quote: (j.quote as PromotionQuote) ?? (quote as PromotionQuote),
      });
    } catch {
      setError(t('plans.promo.applyFailedNoCharge'));
    } finally {
      setRedeeming(false);
    }
  };

  const busy = checking || redeeming || disabled;
  const usable = quote !== null && reason === null && quote.finalAmountCents === 0;
  const planName = t(planDisplayNameKey(targetPlan));

  return (
    <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
      <div className="flex items-start gap-3">
        <Tag className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-slate-900 dark:text-white">{t('plans.promo.title')}</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {t('plans.promo.subtitle')}
          </p>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="promotion-target-plan" className="sr-only">
              {t('plans.promo.planLabel')}
            </label>
            <Select
              id="promotion-target-plan"
              value={targetPlan}
              onChange={(e) => {
                setTargetPlan(e.target.value as PlanId);
                setDone(false);
              }}
              disabled={busy || done}
              className="h-11 shrink-0 text-xs sm:h-9 sm:max-w-[11rem]"
            >
              {PAID_PLAN_IDS.map((p) => (
                <option key={p} value={p}>
                  {t(planDisplayNameKey(p))}
                </option>
              ))}
            </Select>

            <Input
              id="promotion-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder={t('plans.promo.codePlaceholder')}
              aria-label={t('plans.promo.codeLabel')}
              aria-describedby="promotion-code-status"
              disabled={busy || done}
              maxLength={32}
              autoComplete="off"
              spellCheck={false}
              className="h-11 w-full min-w-0 font-mono text-xs uppercase tracking-wide sm:h-9 sm:flex-1"
              dir="ltr"
            />

            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-11 shrink-0 gap-1.5 text-xs sm:h-9"
              onClick={() => void applyCode(code)}
              disabled={busy || done || !code.trim()}
            >
              {checking && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              {t('plans.promo.apply')}
            </Button>
          </div>

          <div id="promotion-code-status" aria-live="polite" className="mt-3">
            {done && (
              <p className="flex items-start gap-1.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {quote && quote.discountAmountCents > 0
                    ? t('plans.promo.activatedDiscount', {
                        plan: planName,
                        amount: formatPrice(quote.discountAmountCents),
                      })
                    : t('plans.promo.activated', { plan: planName })}
                </span>
              </p>
            )}

            {!done && error && (
              <p className="flex items-start gap-1.5 text-[12px] font-medium text-red-600 dark:text-red-400">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            {!done && !error && reason && (
              <p className="flex items-start gap-1.5 text-[12px] text-amber-700 dark:text-amber-400">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t(REASON_KEYS[reason] ?? 'plans.promo.reason.default')}</span>
              </p>
            )}

            {!done && !error && quote && reason === null && (
              <div className="space-y-2">
                <dl className="space-y-1 text-[12px]">
                  {quote.promotionName && (
                    <Row label={t('plans.promo.rowPromotion')}>
                      <span className="font-medium text-slate-800 dark:text-slate-100">{quote.promotionName}</span>
                    </Row>
                  )}
                  <Row label={t('plans.promo.rowPlan')}>
                    {planName} · {t(PROMO_PERIOD_KEYS[billingPeriod])}
                  </Row>
                  <Row label={t('plans.promo.rowOriginal')}>
                    <span className="tabular-nums text-slate-500 line-through dark:text-slate-400">
                      {formatPrice(quote.originalAmountCents)}
                    </span>
                  </Row>
                  <Row label={t('plans.promo.rowDiscount')}>
                    <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                      −{formatPrice(quote.discountAmountCents)}
                      {quote.discountValue !== null && quote.discountType === 'percentage'
                        ? ` (${quote.discountValue}%)`
                        : ''}
                    </span>
                  </Row>
                  <Row label={t('plans.promo.rowTotal')}>
                    {/* Straight from the server. Not recomputed here. */}
                    <span className="font-display text-[15px] tabular-nums text-slate-900 dark:text-white">
                      {formatPrice(quote.finalAmountCents)}
                    </span>
                  </Row>
                  {quote.remainingRedemptions !== null && (
                    <Row label={t('plans.promo.rowUsesLeft')}>
                      <span className="tabular-nums text-slate-500 dark:text-slate-400">
                        {t('plans.promo.usesLeft', {
                          left: String(quote.remainingRedemptions),
                          max: String(quote.maxRedemptions),
                        })}
                      </span>
                    </Row>
                  )}
                </dl>

                {usable ? (
                  <>
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      {t('plans.promo.coversFull')}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      className="h-11 w-full gap-1.5 text-xs sm:h-9"
                      onClick={activate}
                      disabled={redeeming}
                    >
                      {redeeming && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                      {t('plans.promo.activateFree', { plan: planName })}
                    </Button>
                  </>
                ) : (
                  <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {t('plans.promo.balanceDue')}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Every RedemptionReason has a catalogue key; unknown tokens fall back. */
const REASON_KEYS: Record<RedemptionReason, MessageKey> = {
  not_found: 'plans.promo.reason.not_found',
  inactive: 'plans.promo.reason.inactive',
  not_started: 'plans.promo.reason.not_started',
  expired: 'plans.promo.reason.expired',
  plan_not_eligible: 'plans.promo.reason.plan_not_eligible',
  invalid_discount: 'plans.promo.reason.invalid_discount',
  already_redeemed: 'plans.promo.reason.already_redeemed',
  exhausted: 'plans.promo.reason.exhausted',
  payment_required: 'plans.promo.reason.payment_required',
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 text-end">{children}</dd>
    </div>
  );
}

/**
 * Student-facing copy for a server verdict. Deliberately does not reveal
 * which internal check failed beyond what the student needs — a wrong code and
 * a code for another plan should not be distinguishable by an attacker
 * enumerating codes.
 */


