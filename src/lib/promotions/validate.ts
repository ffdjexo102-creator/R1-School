/**
 * Admin-authored promotion input validation.
 *
 * The server is the only authority on what a promotion may look like. This
 * module is the first gate (fail fast, clear errors); the CHECK constraints
 * and the SQL `promotion_assess` function are the second and third. All three
 * must agree, so a value that passes here can still be rejected by the
 * database — never the other way round.
 */

import { PLAN_IDS, type PlanId } from '@/lib/plans/config';
import { validateDiscountValue, isKnownDiscountType } from './discounts';

/** Matches the `promotions_code` CHECK constraint in SQL. */
export const PROMO_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

export const MAX_NAME_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 500;
export const MAX_REDEMPTIONS_LIMIT = 1_000_000;
export const MAX_PER_USER_LIMIT = 100;

export interface PromotionInput {
  name: string;
  code: string;
  description: string | null;
  discountType: string;
  discountValue: number;
  eligiblePlans: PlanId[];
  maxRedemptions: number | null;
  perUserLimit: number;
  startsAt: string;
  endsAt: string | null;
  isActive: boolean;
}

export interface FieldError {
  field: string;
  message: string;
}

export type ValidationResult =
  | { ok: true; value: PromotionInput }
  | { ok: false; errors: FieldError[] };

/**
 * Normalise a code for storage and lookup: trim, collapse internal
 * whitespace, upper-case.
 *
 * NOTE: normalisation never parses the code. `ALPHACONNECT150` and
 * `ALPHACONNECT150` differ only in that the trailing `150` is part of the
 * human-readable label — it has no effect on how many people may redeem. The
 * limit lives exclusively in `maxRedemptions`.
 */
export function normalizePromoCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}

function asTrimmedString(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

function parseIntegerOrNull(raw: unknown): { ok: true; value: number | null } | { ok: false } {
  if (raw === null || raw === undefined || raw === '') return { ok: true, value: null };
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(n) || !Number.isInteger(n)) return { ok: false };
  return { ok: true, value: n };
}

/**
 * Validate an ISO-8601 timestamp that the database will accept.
 * Returns the canonical `Date.toISOString()` form so storage is normalised.
 */
function parseTimestamp(raw: unknown): { ok: true; value: string } | { ok: false } {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false };
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return { ok: false };
  return { ok: true, value: d.toISOString() };
}

/**
 * Validate and normalise a create/update payload.
 *
 * Accepts both camelCase and snake_case keys so the admin form and scripted
 * callers can share one path. Unknown keys are ignored rather than rejected —
 * a client must never be able to smuggle `redemption_count` through here, and
 * it cannot, because the function only ever emits the fields in
 * `PromotionInput`.
 */
export function validatePromotionInput(body: Record<string, unknown>): ValidationResult {
  const errors: FieldError[] = [];
  const get = (camel: string, snake: string): unknown => body[camel] ?? body[snake];

  // --- name ---
  const name = asTrimmedString(get('name', 'name'));
  if (name.length === 0) {
    errors.push({ field: 'name', message: 'Promotion name is required.' });
  } else if (name.length > MAX_NAME_LENGTH) {
    errors.push({ field: 'name', message: `Promotion name must be ${MAX_NAME_LENGTH} characters or fewer.` });
  }

  // --- code ---
  const code = normalizePromoCode(get('code', 'code'));
  if (code.length === 0) {
    errors.push({ field: 'code', message: 'Promotion code is required.' });
  } else if (!PROMO_CODE_PATTERN.test(code)) {
    errors.push({
      field: 'code',
      message:
        'Promotion code must be 3–32 characters using letters, numbers, hyphens or underscores, starting with a letter or number.',
    });
  }

  // --- description (optional) ---
  const rawDescription = get('description', 'description');
  const description = rawDescription === null || rawDescription === undefined ? null : asTrimmedString(rawDescription);
  if (description !== null && description.length > MAX_DESCRIPTION_LENGTH) {
    errors.push({
      field: 'description',
      message: `Description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer.`,
    });
  }

  // --- discount (type + value) ---
  const discountType = asTrimmedString(get('discountType', 'discount_type')) || 'percentage';
  let discountValue = 0;
  if (!isKnownDiscountType(discountType)) {
    errors.push({ field: 'discountType', message: 'Unsupported discount type.' });
  } else {
    const discount = validateDiscountValue(discountType, get('discountValue', 'discount_value'));
    if (!discount.ok) {
      errors.push({ field: 'discountValue', message: discount.error });
    } else {
      discountValue = discount.value;
    }
  }

  // --- eligible plans ---
  const rawPlans = get('eligiblePlans', 'eligible_plans');
  const eligiblePlans: PlanId[] = [];
  if (!Array.isArray(rawPlans) || rawPlans.length === 0) {
    errors.push({ field: 'eligiblePlans', message: 'Select at least one eligible plan.' });
  } else {
    const seen = new Set<PlanId>();
    for (const candidate of rawPlans) {
      const value = asTrimmedString(candidate);
      if (!PLAN_IDS.includes(value as PlanId)) {
        errors.push({ field: 'eligiblePlans', message: `Unknown plan: ${value || '(empty)'}.` });
        continue;
      }
      if (!seen.has(value as PlanId)) {
        seen.add(value as PlanId);
        eligiblePlans.push(value as PlanId);
      }
    }
  }

  // --- max redemptions (independent of the code, by design) ---
  const rawMax = parseIntegerOrNull(get('maxRedemptions', 'max_redemptions'));
  let maxRedemptions: number | null = null;
  if (!rawMax.ok) {
    errors.push({ field: 'maxRedemptions', message: 'Maximum redemptions must be a whole number.' });
  } else if (rawMax.value !== null) {
    if (rawMax.value < 1) {
      errors.push({ field: 'maxRedemptions', message: 'Maximum redemptions must be at least 1.' });
    } else if (rawMax.value > MAX_REDEMPTIONS_LIMIT) {
      errors.push({
        field: 'maxRedemptions',
        message: `Maximum redemptions must be ${MAX_REDEMPTIONS_LIMIT.toLocaleString('en-US')} or fewer.`,
      });
    } else {
      maxRedemptions = rawMax.value;
    }
  }

  // --- per-user limit (explicit repeat policy) ---
  const rawPerUser = get('perUserLimit', 'per_user_limit');
  let perUserLimit = 1;
  if (rawPerUser === undefined || rawPerUser === null || rawPerUser === '') {
    perUserLimit = 1;
  } else {
    const parsed = parseIntegerOrNull(rawPerUser);
    if (!parsed.ok || parsed.value === null || parsed.value < 1) {
      errors.push({ field: 'perUserLimit', message: 'Per-user limit must be a whole number of at least 1.' });
    } else if (parsed.value > MAX_PER_USER_LIMIT) {
      errors.push({
        field: 'perUserLimit',
        message: `Per-user limit must be ${MAX_PER_USER_LIMIT} or fewer.`,
      });
    } else {
      perUserLimit = parsed.value;
    }
  }

  // --- validity window ---
  const rawStarts = parseTimestamp(get('startsAt', 'starts_at'));
  let startsAt = '';
  if (!rawStarts.ok) {
    errors.push({ field: 'startsAt', message: 'Start date is required.' });
  } else {
    startsAt = rawStarts.value;
  }

  const rawEnds = get('endsAt', 'ends_at');
  let endsAt: string | null = null;
  if (rawEnds === null || rawEnds === undefined || rawEnds === '') {
    endsAt = null;
  } else {
    const parsedEnds = parseTimestamp(rawEnds);
    if (!parsedEnds.ok) {
      errors.push({ field: 'endsAt', message: 'Expiration date is not a valid date.' });
    } else {
      endsAt = parsedEnds.value;
      if (startsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
        errors.push({ field: 'endsAt', message: 'Expiration date must be after the start date.' });
      }
    }
  }

  // --- active flag (default off: an admin must consciously publish) ---
  const rawActive = get('isActive', 'is_active');
  const isActive = rawActive === undefined || rawActive === null ? false : rawActive === true || rawActive === 'true';

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      name,
      code,
      description: description === '' ? null : description,
      discountType,
      discountValue,
      eligiblePlans,
      maxRedemptions,
      perUserLimit,
      startsAt,
      endsAt,
      isActive,
    },
  };
}

/**
 * Map validated input to the `promotions` table shape.
 */
export function toPromotionRow(input: PromotionInput, createdBy: string | null): Record<string, unknown> {
  return {
    name: input.name,
    code: input.code,
    description: input.description,
    discount_type: input.discountType,
    discount_value: input.discountValue,
    eligible_plans: input.eligiblePlans,
    max_redemptions: input.maxRedemptions,
    per_user_limit: input.perUserLimit,
    starts_at: input.startsAt,
    ends_at: input.endsAt,
    is_active: input.isActive,
    created_by: createdBy,
    // `redemption_count` is deliberately absent. It is server-maintained and
    // can only be incremented by redeem_promotion(); accepting it from a
    // request body would let a client manufacture usage.
  };
}
