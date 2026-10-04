import { describe, expect, it } from 'vitest';
import {
  deriveAnalytics,
  derivePromotionStatus,
  derivePromotionView,
  isExhausted,
  isRedeemable,
  PROMOTION_STATUSES,
  remainingRedemptions,
  statusForPromotion,
  usedPercentage,
} from './status';
import type { PromotionAnalytics } from './types';

/**
 * PART 7/8: the admin panel needs six meaningful status categories and honest
 * usage figures. All of them are derived, so a stored status can never drift
 * from the clock or from real redemption data.
 */

const NOW = new Date('2026-10-04T12:00:00.000Z');

function promo(overrides: Partial<Parameters<typeof derivePromotionStatus>[0]> = {}) {
  return {
    is_active: true,
    starts_at: '2026-09-01T00:00:00.000Z',
    ends_at: null,
    redemption_count: 0,
    max_redemptions: 100,
    ...overrides,
  };
}

describe('derivePromotionStatus', () => {
  it('reports `active` inside the window with capacity left', () => {
    expect(derivePromotionStatus(promo(), NOW)).toBe('active');
  });

  it('reports `scheduled` before the start date', () => {
    expect(derivePromotionStatus(promo({ starts_at: '2026-10-10T00:00:00.000Z' }), NOW)).toBe('scheduled');
  });

  it('treats the start instant as inclusive', () => {
    expect(derivePromotionStatus(promo({ starts_at: NOW.toISOString() }), NOW)).toBe('active');
  });

  it('reports `expired` once the end date has passed, end-exclusive', () => {
    expect(derivePromotionStatus(promo({ ends_at: '2026-10-01T00:00:00.000Z' }), NOW)).toBe('expired');
  });

  it('treats the end instant as exclusive so back-to-back promotions cannot both match', () => {
    expect(derivePromotionStatus(promo({ ends_at: NOW.toISOString() }), NOW)).toBe('expired');
  });

  it('reports `exhausted` when the cap is reached inside the window', () => {
    expect(derivePromotionStatus(promo({ redemption_count: 100, max_redemptions: 100 }), NOW)).toBe(
      'exhausted'
    );
  });

  it('prefers `expired` over `exhausted` once the window has closed', () => {
    const status = derivePromotionStatus(
      promo({ redemption_count: 100, max_redemptions: 100, ends_at: '2026-10-01T00:00:00.000Z' }),
      NOW
    );
    expect(status).toBe('expired');
  });

  it('reports `disabled` for an inactive promotion that has already launched', () => {
    expect(
      derivePromotionStatus(promo({ is_active: false, redemption_count: 12 }), NOW)
    ).toBe('disabled');
  });

  it('reports `draft` for an inactive, never-redeemed promotion that has not opened', () => {
    expect(
      derivePromotionStatus(
        promo({ is_active: false, redemption_count: 0, starts_at: '2026-11-01T00:00:00.000Z' }),
        NOW
      )
    ).toBe('draft');
  });

  it('never reports `exhausted` for an unlimited promotion', () => {
    expect(
      derivePromotionStatus(promo({ redemption_count: 999_999, max_redemptions: null }), NOW)
    ).toBe('active');
  });

  it('only ever returns a declared status', () => {
    const inputs = [
      promo(),
      promo({ is_active: false }),
      promo({ starts_at: '2030-01-01T00:00:00.000Z' }),
      promo({ ends_at: '2020-01-01T00:00:00.000Z' }),
      promo({ redemption_count: 100 }),
      promo({ max_redemptions: null }),
    ];
    for (const input of inputs) {
      expect(PROMOTION_STATUSES).toContain(derivePromotionStatus(input, NOW));
    }
  });

  it('accepts a Date as well as an ISO string for the window bounds', () => {
    expect(
      derivePromotionStatus(
        { ...promo(), starts_at: new Date('2026-09-01T00:00:00.000Z') },
        NOW
      )
    ).toBe('active');
  });
});

describe('remainingRedemptions / usedPercentage / isExhausted', () => {
  it('computes remaining capacity from the stored counter, never from the code', () => {
    expect(remainingRedemptions({ redemption_count: 37, max_redemptions: 150 })).toBe(113);
    expect(usedPercentage({ redemption_count: 37, max_redemptions: 150 })).toBe(25);
    expect(remainingRedemptions({ redemption_count: 150, max_redemptions: 150 })).toBe(0);
    expect(usedPercentage({ redemption_count: 150, max_redemptions: 150 })).toBe(100);
  });

  it('reports unlimited as null rather than as zero or Infinity', () => {
    expect(remainingRedemptions({ redemption_count: 12, max_redemptions: null })).toBeNull();
    expect(usedPercentage({ redemption_count: 12, max_redemptions: null })).toBeNull();
    expect(isExhausted({ redemption_count: 12, max_redemptions: null })).toBe(false);
  });

  it('clamps a counter that somehow overran its cap instead of going negative', () => {
    expect(remainingRedemptions({ redemption_count: 200, max_redemptions: 150 })).toBe(0);
    expect(usedPercentage({ redemption_count: 200, max_redemptions: 150 })).toBe(100);
  });

  it('rounds the used percentage rather than truncating', () => {
    expect(usedPercentage({ redemption_count: 1, max_redemptions: 3 })).toBe(33);
    expect(usedPercentage({ redemption_count: 2, max_redemptions: 3 })).toBe(67);
  });
});

describe('the usage limit is independent of the promotion code', () => {
  /**
   * The spec is explicit: `ALPHACONNECT150` must not imply 150 uses. This
   * pins that invariant — a code that looks like it encodes a number derives
   * every usage figure from `max_redemptions` alone.
   */
  const row = {
    is_active: true,
    starts_at: '2026-09-01T00:00:00.000Z',
    ends_at: null,
    redemption_count: 7,
    max_redemptions: 150,
  };

  it('derives remaining from max_redemptions and redemption_count alone', () => {
    expect(derivePromotionView(row, NOW).remainingRedemptions).toBe(143);
  });

  it('does not change when the same figures arrive with a code full of digits', () => {
    // Bound to a named variable (not a fresh literal at the call site) so the
    // point of the test is explicit: extra fields are ignored by derivation.
    const withDigitsInCode: Parameters<typeof derivePromotionView>[0] & { code: string } = {
      ...row,
      code: 'ALPHACONNECT150',
    };
    expect(derivePromotionView(withDigitsInCode, NOW)).toEqual(derivePromotionView(row, NOW));
  });

  it('honours a limit that disagrees with the digits in the code', () => {
    // Code says 150; the admin actually configured 3.
    const view = derivePromotionView({ ...row, max_redemptions: 3 }, NOW);
    expect(view.remainingRedemptions).toBe(0);
    expect(view.status).toBe('exhausted');
  });

  it('exposes the same numbers through the convenience wrapper', () => {
    expect(statusForPromotion(row, NOW)).toBe('active');
    expect(isRedeemable(row, NOW)).toBe(true);
  });
});

describe('deriveAnalytics', () => {
  const base: PromotionAnalytics = {
    id: 'p1',
    name: 'Alpha Connect',
    code: 'ALPHACONNECT150',
    description: 'Partner launch offer.',
    discount_type: 'percentage',
    discount_value: 20,
    eligible_plans: ['MAX', 'X-MAX'],
    max_redemptions: 150,
    redemption_count: 40,
    per_user_limit: 1,
    starts_at: '2026-09-01T00:00:00.000Z',
    ends_at: null,
    is_active: true,
    created_at: '2026-09-01T00:00:00.000Z',
    applied_redemptions: 40,
    original_revenue_cents: 200_000,
    amount_discounted_cents: 40_000,
    discounted_revenue_cents: 160_000,
  };

  it('passes through the server-aggregated revenue figures unchanged', () => {
    const view = deriveAnalytics(base, NOW);
    expect(view.originalRevenueCents).toBe(200_000);
    expect(view.amountDiscountedCents).toBe(40_000);
    expect(view.discountedRevenueCents).toBe(160_000);
    expect(view.totalRedemptions).toBe(40);
  });

  it('rounds the average discount to the nearest cent rather than truncating', () => {
    // 40_001 / 3 = 13333.67 -> 13334
    const view = deriveAnalytics(
      { ...base, applied_redemptions: 3, amount_discounted_cents: 40_001 },
      NOW
    );
    expect(view.averageDiscountCents).toBe(13_334);
  });

  it('reports a zero average for an unredeemed promotion instead of dividing by zero', () => {
    const view = deriveAnalytics(
      { ...base, applied_redemptions: 0, amount_discounted_cents: 0 },
      NOW
    );
    expect(view.averageDiscountCents).toBe(0);
  });

  it('tolerates missing aggregates rather than rendering NaN', () => {
    const view = deriveAnalytics(
      {
        ...base,
        applied_redemptions: undefined as unknown as number,
        amount_discounted_cents: undefined as unknown as number,
        original_revenue_cents: undefined as unknown as number,
        discounted_revenue_cents: undefined as unknown as number,
      },
      NOW
    );
    expect(view.totalRedemptions).toBe(0);
    expect(view.originalRevenueCents).toBe(0);
    expect(view.amountDiscountedCents).toBe(0);
    expect(view.discountedRevenueCents).toBe(0);
  });
});
