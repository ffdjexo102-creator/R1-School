import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DISCOUNT_TYPE,
  describeDiscount,
  DISCOUNT_TYPES,
  getDiscountType,
  isKnownDiscountType,
  listDiscountTypes,
  validateDiscountValue,
} from './discounts';

/**
 * PART 2: at minimum percentage discounts, validated server-side with
 * `0 < discount <= 100`, and a data model that accepts new types later.
 */
describe('discount type registry', () => {
  it('supports percentage as the default and only registered type today', () => {
    expect(DEFAULT_DISCOUNT_TYPE).toBe('percentage');
    expect(isKnownDiscountType('percentage')).toBe(true);
    expect(listDiscountTypes().map((t) => t.id)).toEqual(['percentage']);
  });

  it('rejects unknown discount types instead of silently defaulting', () => {
    expect(isKnownDiscountType('fixed_amount')).toBe(false);
    expect(isKnownDiscountType('')).toBe(false);
    expect(isKnownDiscountType(null)).toBe(false);
    expect(getDiscountType('fixed_amount')).toBeNull();
    // Crucially, an unknown type must NOT fall back to percentage: that would
    // silently apply the wrong discount maths.
    expect(validateDiscountValue('fixed_amount', 20)).toEqual({
      ok: false,
      error: 'Unsupported discount type.',
    });
  });

  it('does not resolve inherited Object.prototype keys as discount types', () => {
    // A code-shaped payload could otherwise probe for `constructor`, `toString`.
    expect(isKnownDiscountType('constructor')).toBe(false);
    expect(isKnownDiscountType('__proto__')).toBe(false);
  });

  it('marks percentage as able to reach zero, which unlocks the no-card path', () => {
    expect(DISCOUNT_TYPES.percentage.canReachZero).toBe(true);
  });
});

describe('percentage discount validation (0 < value <= 100)', () => {
  it('accepts an in-range integer', () => {
    const result = validateDiscountValue('percentage', 20);
    expect(result).toEqual({ ok: true, type: 'percentage', value: 20 });
  });

  it('accepts 100 — the fully-discounted case must remain legal', () => {
    const result = validateDiscountValue('percentage', 100);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(100);
  });

  it('accepts the smallest legal value', () => {
    const result = validateDiscountValue('percentage', 0.01);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(0.01);
  });

  it('rejects 0 — a zero-percent discount changes nothing', () => {
    expect(validateDiscountValue('percentage', 0)).toEqual({
      ok: false,
      error: 'Discount percentage must be greater than 0.',
    });
  });

  it('rejects values above 100', () => {
    expect(validateDiscountValue('percentage', 101)).toEqual({
      ok: false,
      error: 'Discount percentage must be 100 or less.',
    });
    expect(validateDiscountValue('percentage', 1000).ok).toBe(false);
  });

  it('rejects negative values', () => {
    expect(validateDiscountValue('percentage', -20).ok).toBe(false);
  });

  it('rejects non-numeric input rather than coercing it to zero', () => {
    for (const bad of ['abc', '', ' ', null, undefined, {}, [], true, NaN, Infinity]) {
      expect(validateDiscountValue('percentage', bad).ok).toBe(false);
    }
  });

  it('accepts numeric strings, since the API receives form values verbatim', () => {
    const result = validateDiscountValue('percentage', '20');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(20);
  });

  it('normalises to at most two decimal places', () => {
    const result = validateDiscountValue('percentage', '12.3456');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(12.35);
  });
});

describe('describeDiscount', () => {
  it('reads as a plain percentage below 100', () => {
    expect(describeDiscount('percentage', 20)).toBe('20%');
    expect(describeDiscount('percentage', 12.5)).toBe('12.5%');
  });

  it('flags the fully-discounted case explicitly', () => {
    expect(describeDiscount('percentage', 100)).toBe('100% (free)');
  });

  it('degrades gracefully for an unknown type', () => {
    expect(describeDiscount('fixed_amount', 500)).toBe('500');
  });
});
