/**
 * Promotion lifecycle status — derived, never stored.
 *
 * PART 7 of the spec asks for draft / scheduled / active / expired /
 * exhausted / disabled. All six are derived here from the stored row plus
 * server-derived usage counts, so a stored status can never drift out of sync
 * with the clock or the redemption table.
 *
 * Precedence (first match wins):
 *   1. draft     — inactive, never used, window has not opened yet
 *   2. disabled  — inactive (admin kill-switch), but genuinely launched
 *   3. scheduled — active flag on, window has not opened yet
 *   4. expired   — window has closed
 *   5. exhausted — usage cap reached while still inside the window
 *   6. active    — redeemable right now
 */

import type { PromotionAnalytics } from './types';

export const PROMOTION_STATUSES = [
  'draft',
  'scheduled',
  'active',
  'expired',
  'exhausted',
  'disabled',
] as const;

export type PromotionStatus = (typeof PROMOTION_STATUSES)[number];

export interface PromotionStatusInput {
  is_active: boolean;
  starts_at: string | Date;
  ends_at: string | null;
  redemption_count: number;
  max_redemptions: number | null;
}

function toMillis(value: string | Date): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

/**
 * Derive the display status.
 *
 * @param now injectable clock so tests are deterministic
 */
export function derivePromotionStatus(input: PromotionStatusInput, now: Date = new Date()): PromotionStatus {
  const nowMs = now.getTime();
  const startsMs = toMillis(input.starts_at);
  const endsMs = input.ends_at ? toMillis(input.ends_at) : null;
  const opened = nowMs >= startsMs;
  const closed = endsMs !== null && nowMs >= endsMs;

  // 1. Prepared but never launched.
  if (!input.is_active && !opened && input.redemption_count === 0) {
    return 'draft';
  }
  // 2. Switched off.
  if (!input.is_active) {
    return 'disabled';
  }
  // 3. Window has not opened.
  if (!opened) {
    return 'scheduled';
  }
  // 4. Window has closed (takes precedence over exhausted: the promotion is
  //    over either way, and "expired" is the accurate label once time is up).
  if (closed) {
    return 'expired';
  }
  // 5. Inside the window but no slots left.
  if (isExhausted(input)) {
    return 'exhausted';
  }
  // 6. Redeemable.
  return 'active';
}

export function isExhausted(input: Pick<PromotionStatusInput, 'redemption_count' | 'max_redemptions'>): boolean {
  return input.max_redemptions !== null && input.redemption_count >= input.max_redemptions;
}

/**
 * Remaining redemptions, or `null` when the promotion is unlimited.
 * Never negative — a counter that somehow exceeded its cap reads as 0.
 */
export function remainingRedemptions(
  input: Pick<PromotionStatusInput, 'redemption_count' | 'max_redemptions'>
): number | null {
  if (input.max_redemptions === null) return null;
  return Math.max(0, input.max_redemptions - input.redemption_count);
}

/** Percentage of the usage cap consumed, 0–100. `null` when unlimited. */
export function usedPercentage(
  input: Pick<PromotionStatusInput, 'redemption_count' | 'max_redemptions'>
): number | null {
  if (input.max_redemptions === null || input.max_redemptions <= 0) return null;
  return Math.min(100, Math.round((input.redemption_count / input.max_redemptions) * 100));
}

/** Is this promotion redeemable by anyone at all right now? */
export function isRedeemable(input: PromotionStatusInput, now: Date = new Date()): boolean {
  return derivePromotionStatus(input, now) === 'active';
}

/** Convenience wrapper for a raw promotion row. */
export function statusForPromotion(input: PromotionStatusInput, now: Date = new Date()): PromotionStatus {
  return derivePromotionStatus(input, now);
}

export interface PromotionDerivedView {
  status: PromotionStatus;
  remainingRedemptions: number | null;
  usedPercentage: number | null;
  redeemable: boolean;
}

/**
 * Everything the admin list needs for one row, derived in one pass.
 *
 * Takes the structural `PromotionStatusInput` rather than `Pick<Promotion, …>`
 * so both a raw `Promotion` and an analytics row can be passed, and so an
 * extra field (such as `code`) provably cannot affect the result.
 */
export function derivePromotionView(
  row: PromotionStatusInput,
  now: Date = new Date()
): PromotionDerivedView {
  const status = derivePromotionStatus(row, now);
  return {
    status,
    remainingRedemptions: remainingRedemptions(row),
    usedPercentage: usedPercentage(row),
    redeemable: status === 'active',
  };
}

/**
 * Roll-up figures for the admin overview. Every value is derived from
 * redemption records; nothing here is estimated or fabricated.
 */
export interface PromotionAnalyticsDerived extends PromotionDerivedView {
  totalRedemptions: number;
  originalRevenueCents: number;
  amountDiscountedCents: number;
  discountedRevenueCents: number;
  averageDiscountCents: number;
}

export function deriveAnalytics(
  row: PromotionAnalytics,
  now: Date = new Date()
): PromotionAnalyticsDerived {
  const view = derivePromotionView(row, now);
  const total = row.applied_redemptions ?? 0;
  return {
    ...view,
    totalRedemptions: total,
    originalRevenueCents: row.original_revenue_cents ?? 0,
    amountDiscountedCents: row.amount_discounted_cents ?? 0,
    discountedRevenueCents: row.discounted_revenue_cents ?? 0,
    // Integer division would bias low; round to nearest cent.
    averageDiscountCents: total > 0 ? Math.round((row.amount_discounted_cents ?? 0) / total) : 0,
  };
}
