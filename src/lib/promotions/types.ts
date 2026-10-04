/**
 * Promotion domain types shared by the API routes, the admin panel and the
 * checkout flow.
 *
 * Money is always integer minor units (DH * 100) — never floats. The
 * discount and the final amount are computed by the database
 * (`promotion_assess`) and merely relayed here, so there is exactly one
 * authoritative calculation.
 */

import type { BillingPeriod, PlanId } from '@/lib/plans/config';

export type { BillingPeriod, PlanId };

/** A promotion as stored. Mirrors `public.promotions`. */
export interface Promotion {
  id: string;
  name: string;
  code: string;
  description: string | null;
  discount_type: string;
  discount_value: number;
  eligible_plans: PlanId[];
  /** `null` means unlimited. */
  max_redemptions: number | null;
  /** Server-maintained. Never accepted from a client. */
  redemption_count: number;
  /** Explicit repeat policy: 1 = one use per user. */
  per_user_limit: number;
  starts_at: string;
  ends_at: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

/** Per-promotion analytics, all server-derived from redemption records. */
export interface PromotionAnalytics {
  id: string;
  name: string;
  code: string;
  description: string | null;
  discount_type: string;
  discount_value: number;
  eligible_plans: PlanId[];
  max_redemptions: number | null;
  redemption_count: number;
  per_user_limit: number;
  starts_at: string;
  ends_at: string | null;
  is_active: boolean;
  created_at: string;
  applied_redemptions: number;
  original_revenue_cents: number;
  amount_discounted_cents: number;
  discounted_revenue_cents: number;
}

export interface PromotionTotals {
  promotionCount: number;
  redemptionCount: number;
  originalRevenueCents: number;
  amountDiscountedCents: number;
  discountedRevenueCents: number;
}

export interface PromotionAnalyticsResponse {
  promotions: PromotionAnalytics[];
  totals: PromotionTotals;
}

/** A redemption record as returned to its owner or to an admin. */
export interface Redemption {
  id: string;
  promotion_id: string;
  plan: PlanId;
  billing_period: BillingPeriod;
  discount_type: string;
  discount_value: number;
  original_amount_cents: number;
  discount_amount_cents: number;
  final_amount_cents: number;
  requires_payment: boolean;
  status: 'applied' | 'revoked';
  redeemed_at: string;
}

/**
 * Stable machine tokens returned by `promotion_assess`. The API branches on
 * these; they are never shown to a student verbatim (they are mapped to
 * localised copy).
 */
export const REDEMPTION_REASONS = [
  'not_found',
  'inactive',
  'not_started',
  'expired',
  'plan_not_eligible',
  'invalid_discount',
  'already_redeemed',
  'exhausted',
  'payment_required',
] as const;

export type RedemptionReason = (typeof REDEMPTION_REASONS)[number];

/**
 * Machine tokens the SQL `redeem_promotion` raises to abort its transaction.
 * The API maps them to the same reason space so a lost concurrency race
 * reports `exhausted`, not a generic 500.
 */
export const REDEEM_RAISE_TOKENS = [
  'promotion_exhausted',
  'promotion_already_redeemed',
  'promotion_user_required',
  'promotion_invalid_plan',
  'promotion_invalid_billing_period',
  'promotion_invalid_amount',
] as const;

/** Map a raised SQL token to its public reason. */
export function raiseTokenToReason(token: string): RedemptionReason | null {
  switch (token) {
    case 'promotion_exhausted':
      return 'exhausted';
    case 'promotion_already_redeemed':
      return 'already_redeemed';
    case 'promotion_user_required':
    case 'promotion_invalid_plan':
    case 'promotion_invalid_billing_period':
    case 'promotion_invalid_amount':
      // Caller sent something malformed; treat as a bad request, not a
      // promotion-state problem.
      return 'invalid_discount';
    default:
      return null;
  }
}

/**
 * HTTP status for each reason. `payment_required` is 402 — the server
 * determined a non-zero amount, so the request is well-formed but the
 * checkout cannot complete without a settled payment.
 */
export const REASON_HTTP_STATUS: Record<RedemptionReason, number> = {
  not_found: 404,
  inactive: 403,
  not_started: 403,
  expired: 403,
  plan_not_eligible: 422,
  invalid_discount: 422,
  already_redeemed: 409,
  exhausted: 409,
  payment_required: 402,
};

/** The server-computed quote for a code/plan/period combination. */
export interface PromotionQuote {
  promotionId: string | null;
  promotionName: string | null;
  discountType: string | null;
  discountValue: number | null;
  plan: PlanId;
  billingPeriod: BillingPeriod;
  originalAmountCents: number;
  discountAmountCents: number;
  finalAmountCents: number;
  /**
   * Server verdict. When false the checkout MUST NOT collect a payment
   * method. Clients must not compute this.
   */
  requiresPayment: boolean;
  redemptionCount: number | null;
  maxRedemptions: number | null;
  remainingRedemptions: number | null;
  userRedemptionCount: number | null;
  perUserLimit: number | null;
}

export interface RedeemSuccess extends PromotionQuote {
  ok: true;
  redemptionId: string;
  redeemedAt: string;
  /** Entitlement written in the same transaction as the redemption. */
  entitlement: { plan: PlanId; billingPeriod: BillingPeriod; status: string };
}

export interface RedeemFailure {
  ok: false;
  reason: RedemptionReason;
  /** Present for `payment_required` so the UI can show the amount owed. */
  quote?: PromotionQuote;
}
