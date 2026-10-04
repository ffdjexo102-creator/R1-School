import { describe, expect, it } from 'vitest';
import {
  MAX_NAME_LENGTH,
  MAX_PER_USER_LIMIT,
  MAX_REDEMPTIONS_LIMIT,
  normalizePromoCode,
  PROMO_CODE_PATTERN,
  toPromotionRow,
  validatePromotionInput,
} from './validate';

/**
 * Server-side validation of admin-authored promotions. Every rule here has a
 * matching CHECK constraint in the migration; this layer exists to fail fast
 * with actionable messages, not to be the only defence.
 */

const VALID = {
  name: 'Alpha Connect',
  code: 'ALPHACONNECT150',
  description: 'Partner launch offer.',
  discountType: 'percentage',
  discountValue: 20,
  eligiblePlans: ['MAX', 'X-MAX'],
  maxRedemptions: 150,
  perUserLimit: 1,
  startsAt: '2026-10-01T00:00:00.000Z',
  endsAt: '2026-12-31T00:00:00.000Z',
  isActive: true,
};

function errorsFor(body: Record<string, unknown>): string[] {
  const result = validatePromotionInput(body);
  return result.ok ? [] : result.errors.map((e) => e.field);
}

describe('normalizePromoCode', () => {
  it('upper-cases, trims and strips internal whitespace', () => {
    expect(normalizePromoCode('  alpha connect 150 ')).toBe('ALPHACONNECT150');
    expect(normalizePromoCode('alpha-connect-150')).toBe('ALPHA-CONNECT-150');
    expect(normalizePromoCode('promo_code')).toBe('PROMO_CODE');
  });

  it('never parses digits out of the code — ALPHACONNECT150 normalises to itself', () => {
    // The trailing "150" is part of the label only. Usage comes from
    // max_redemptions, which this function has no access to.
    expect(normalizePromoCode('ALPHACONNECT150')).toBe('ALPHACONNECT150');
    expect(normalizePromoCode('ALPHACONNECT1')).toBe('ALPHACONNECT1');
  });

  it('returns an empty string for non-string input', () => {
    for (const bad of [null, undefined, 42, {}, []]) {
      expect(normalizePromoCode(bad)).toBe('');
    }
  });
});

describe('code format', () => {
  it('accepts codes of 3 to 32 characters', () => {
    expect(PROMO_CODE_PATTERN.test('ABC')).toBe(true);
    expect(PROMO_CODE_PATTERN.test('A'.repeat(32))).toBe(true);
    expect(PROMO_CODE_PATTERN.test('A'.repeat(33))).toBe(false);
    expect(PROMO_CODE_PATTERN.test('AB')).toBe(false);
  });

  it('requires an alphanumeric first character', () => {
    expect(PROMO_CODE_PATTERN.test('-LEADING')).toBe(false);
    expect(PROMO_CODE_PATTERN.test('_LEADING')).toBe(false);
    expect(PROMO_CODE_PATTERN.test('1STMONTH')).toBe(true);
  });

  it('rejects punctuation and whitespace inside a code', () => {
    expect(PROMO_CODE_PATTERN.test('ALPHA CONNECT')).toBe(false);
    expect(PROMO_CODE_PATTERN.test('ALPHA.CONNECT')).toBe(false);
    expect(PROMO_CODE_PATTERN.test('ALPHA$')).toBe(false);
    expect(PROMO_CODE_PATTERN.test('ALPHA!')).toBe(false);
  });
});

describe('validatePromotionInput — happy path', () => {
  it('accepts a complete, valid promotion', () => {
    const result = validatePromotionInput({ ...VALID });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual(VALID);
  });

  it('normalises the code and timestamps on the way in', () => {
    const result = validatePromotionInput({
      ...VALID,
      code: '  alpha connect 150 ',
      startsAt: '2026-10-01T00:00:00Z',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.code).toBe('ALPHACONNECT150');
    expect(result.value.startsAt).toBe('2026-10-01T00:00:00.000Z');
  });

  it('accepts snake_case keys so scripted callers share one path', () => {
    const result = validatePromotionInput({
      name: VALID.name,
      code: VALID.code,
      discount_type: 'percentage',
      discount_value: '20',
      eligible_plans: ['MAX'],
      max_redemptions: '150',
      per_user_limit: 2,
      starts_at: VALID.startsAt,
      ends_at: VALID.endsAt,
      is_active: true,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.discountValue).toBe(20);
    expect(result.value.perUserLimit).toBe(2);
  });

  it('treats a blank maximum as unlimited', () => {
    const result = validatePromotionInput({ ...VALID, maxRedemptions: '' });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.maxRedemptions).toBeNull();
  });

  it('treats a blank end date as no expiry', () => {
    const result = validatePromotionInput({ ...VALID, endsAt: '' });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.endsAt).toBeNull();
  });

  it('publishes as inactive unless the admin explicitly activates', () => {
    const { isActive, ...withoutFlag } = VALID;
    const result = validatePromotionInput(withoutFlag);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.isActive).toBe(false);
  });

  it('de-duplicates repeated eligible plans', () => {
    const result = validatePromotionInput({ ...VALID, eligiblePlans: ['MAX', 'MAX', 'X-MAX'] });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.eligiblePlans).toEqual(['MAX', 'X-MAX']);
  });

  it('keeps the configured limit even when the code ends in a different number', () => {
    const result = validatePromotionInput({ ...VALID, code: 'ALPHACONNECT150', maxRedemptions: 5 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.maxRedemptions).toBe(5);
    expect(result.value.code).toBe('ALPHACONNECT150');
  });
});

describe('validatePromotionInput — rejections', () => {
  it('requires a name', () => {
    expect(errorsFor({ ...VALID, name: '   ' })).toContain('name');
    expect(errorsFor({ ...VALID, name: '' })).toContain('name');
  });

  it('bounds the name length', () => {
    expect(errorsFor({ ...VALID, name: 'x'.repeat(MAX_NAME_LENGTH + 1) })).toContain('name');
    expect(errorsFor({ ...VALID, name: 'x'.repeat(MAX_NAME_LENGTH) })).not.toContain('name');
  });

  it('requires a code', () => {
    expect(errorsFor({ ...VALID, code: '' })).toContain('code');
  });

  it('rejects a malformed code', () => {
    expect(errorsFor({ ...VALID, code: 'AB' })).toContain('code');
    expect(errorsFor({ ...VALID, code: '-LEADING' })).toContain('code');
    expect(errorsFor({ ...VALID, code: 'ALPHA.CONNECT' })).toContain('code');
    expect(errorsFor({ ...VALID, code: 'ALPHA$!!' })).toContain('code');
    expect(errorsFor({ ...VALID, code: 'A'.repeat(33) })).toContain('code');
  });

  it('tolerates spaces inside a code by normalising them away', () => {
    // Typing "ALPHA CONNECT" should yield a working code rather than a
    // validation error, so whitespace is stripped before the format check.
    const result = validatePromotionInput({ ...VALID, code: 'ALPHA CONNECT' });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.code).toBe('ALPHACONNECT');
  });

  it('rejects a description beyond the column limit', () => {
    expect(errorsFor({ ...VALID, description: 'x'.repeat(501) })).toContain('description');
  });

  it('rejects an out-of-range percentage', () => {
    expect(errorsFor({ ...VALID, discountValue: 0 })).toContain('discountValue');
    expect(errorsFor({ ...VALID, discountValue: 101 })).toContain('discountValue');
    expect(errorsFor({ ...VALID, discountValue: -5 })).toContain('discountValue');
    expect(errorsFor({ ...VALID, discountValue: 'abc' })).toContain('discountValue');
  });

  it('rejects an unsupported discount type instead of defaulting to percentage', () => {
    expect(errorsFor({ ...VALID, discountType: 'fixed_amount' })).toContain('discountType');
  });

  it('requires at least one eligible plan', () => {
    expect(errorsFor({ ...VALID, eligiblePlans: [] })).toContain('eligiblePlans');
    expect(errorsFor({ ...VALID, eligiblePlans: undefined })).toContain('eligiblePlans');
  });

  it('rejects unknown plans', () => {
    expect(errorsFor({ ...VALID, eligiblePlans: ['MAX', 'ULTRA'] })).toContain('eligiblePlans');
  });

  it('rejects a non-positive or non-integer redemption limit', () => {
    expect(errorsFor({ ...VALID, maxRedemptions: 0 })).toContain('maxRedemptions');
    expect(errorsFor({ ...VALID, maxRedemptions: -5 })).toContain('maxRedemptions');
    expect(errorsFor({ ...VALID, maxRedemptions: 1.5 })).toContain('maxRedemptions');
    expect(errorsFor({ ...VALID, maxRedemptions: 'many' })).toContain('maxRedemptions');
    expect(errorsFor({ ...VALID, maxRedemptions: MAX_REDEMPTIONS_LIMIT + 1 })).toContain('maxRedemptions');
  });

  it('bounds the per-user limit', () => {
    expect(errorsFor({ ...VALID, perUserLimit: 0 })).toContain('perUserLimit');
    expect(errorsFor({ ...VALID, perUserLimit: 1.5 })).toContain('perUserLimit');
    expect(errorsFor({ ...VALID, perUserLimit: MAX_PER_USER_LIMIT + 1 })).toContain('perUserLimit');
  });

  it('requires a valid start date', () => {
    expect(errorsFor({ ...VALID, startsAt: '' })).toContain('startsAt');
    expect(errorsFor({ ...VALID, startsAt: 'not-a-date' })).toContain('startsAt');
  });

  it('rejects an end date at or before the start', () => {
    expect(errorsFor({ ...VALID, endsAt: VALID.startsAt })).toContain('endsAt');
    expect(errorsFor({ ...VALID, endsAt: '2026-09-01T00:00:00.000Z' })).toContain('endsAt');
    expect(errorsFor({ ...VALID, endsAt: 'nope' })).toContain('endsAt');
  });

  it('reports every problem at once instead of failing on the first', () => {
    const fields = errorsFor({ name: '', code: '', eligiblePlans: [], discountValue: 0 });
    expect(fields).toEqual(expect.arrayContaining(['name', 'code', 'eligiblePlans', 'discountValue']));
  });
});

describe('redemption_count cannot be injected through the API', () => {
  it('never carries redemption_count into the insert row', () => {
    const result = validatePromotionInput({
      ...VALID,
      redemption_count: 999_999,
      redemptionCount: 999_999,
    });
    expect(result.ok).toBe(true);
    const row = toPromotionRow(
      result.ok ? result.value : ({} as never),
      'admin-1'
    );
    expect(row).not.toHaveProperty('redemption_count');
    expect(Object.keys(row)).not.toContain('redemptionCount');
  });

  it('still honours the limit the admin typed, ignoring the spoofed count', () => {
    const result = validatePromotionInput({ ...VALID, redemption_count: 5, maxRedemptions: 150 });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.maxRedemptions).toBe(150);
  });
});

describe('toPromotionRow', () => {
  it('maps input onto the table columns', () => {
    const result = validatePromotionInput({ ...VALID });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(toPromotionRow(result.value, 'admin-1')).toEqual({
      name: 'Alpha Connect',
      code: 'ALPHACONNECT150',
      description: 'Partner launch offer.',
      discount_type: 'percentage',
      discount_value: 20,
      eligible_plans: ['MAX', 'X-MAX'],
      max_redemptions: 150,
      per_user_limit: 1,
      starts_at: '2026-10-01T00:00:00.000Z',
      ends_at: '2026-12-31T00:00:00.000Z',
      is_active: true,
      created_by: 'admin-1',
    });
  });

  it('stores an empty description as NULL rather than an empty string', () => {
    const result = validatePromotionInput({ ...VALID, description: '   ' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(toPromotionRow(result.value, null).description).toBeNull();
  });
});

describe('partial edits', () => {
  /**
   * PATCH handling lives in the route: it merges the patch over the stored
   * row, validates the whole thing with `validatePromotionInput`, then writes
   * back only the keys the caller sent. Partial-edit behaviour is therefore
   * covered by `src/app/api/admin/promotions/[id]/route.test.ts`; what matters
   * here is that the single validator cannot be satisfied by a partial object.
   */
  it('rejects a partial object — the route must merge before validating', () => {
    expect(validatePromotionInput({ description: 'Updated copy.' }).ok).toBe(false);
  });

  it('validates a merged object cleanly', () => {
    const result = validatePromotionInput({ ...VALID, description: 'Updated copy.' });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.description).toBe('Updated copy.');
  });
});
