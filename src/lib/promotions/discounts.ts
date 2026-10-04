/**
 * Promotion discount types — an open registry.
 *
 * PART 2 of the promotion spec: the data model must allow new discount types
 * to be added without rewriting the promotion system. Every consumer (admin
 * form, API validation, checkout UI) reads from `DISCOUNT_TYPES` rather than
 * switching on a hardcoded `'percentage'` literal, so adding a type means
 * adding one entry here plus one branch in the SQL `promotion_assess()`
 * function — no changes to tables, routes, or components.
 *
 * The value semantics for `percentage` are mirrored exactly by the SQL in
 * `supabase/migrations/20261004000001_promotions.sql`. Keep the two in step:
 *
 *     discount = min(original, round(original * value / 100))
 *     final    = original - discount          (final may be 0, never negative)
 */

/** A discount value that survived validation. */
export type DiscountValue = number;

export interface DiscountTypeDefinition {
  id: string;
  /** Human label for the admin UI. */
  label: string;
  /**
   * Admin-authored maximum. The database CHECK constraint is the real
   * boundary; this drives client-side affordances (input max, hints).
   */
  max: number;
  /**
   * Whether a valid value of this type can reduce the payable amount to zero.
   * A `true` here is what makes the "no card required" checkout path
   * reachable. The final decision is still always made server-side by
   * `promotion_assess`, never here.
   */
  canReachZero: boolean;
  /**
   * Validate an admin-supplied value for this discount type.
   * Returns the normalised numeric value or a human-readable reason.
   */
  validate: (raw: unknown) => { ok: true; value: DiscountValue } | { ok: false; error: string };
}

const PERCENTAGE_MAX = 100;

/**
 * `0 < value <= 100`. 0 is rejected (a "0% discount" is not a discount and
 * would let a promotion exist that changes nothing); 100 is legal and means
 * the final payable amount is 0.
 */
function validatePercentage(raw: unknown): { ok: true; value: number } | { ok: false; error: string } {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.trim()) : NaN;

  if (!Number.isFinite(n)) {
    return { ok: false, error: 'Discount percentage must be a number.' };
  }
  if (n <= 0) {
    return { ok: false, error: 'Discount percentage must be greater than 0.' };
  }
  if (n > PERCENTAGE_MAX) {
    return { ok: false, error: `Discount percentage must be ${PERCENTAGE_MAX} or less.` };
  }
  return { ok: true, value: Math.round(n * 100) / 100 };
}

/**
 * The registry. Adding `fixed_amount` later means:
 *   1. add an entry here,
 *   2. widen the `discount_type` CHECK constraint in a migration,
 *   3. add a branch to `promotion_assess()`.
 * Nothing else changes.
 */
export const DISCOUNT_TYPES: Record<string, DiscountTypeDefinition> = {
  percentage: {
    id: 'percentage',
    label: 'Percentage',
    max: PERCENTAGE_MAX,
    canReachZero: true,
    validate: validatePercentage,
  },
};

export const DEFAULT_DISCOUNT_TYPE = 'percentage';

export function isKnownDiscountType(id: unknown): id is string {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(DISCOUNT_TYPES, id);
}

export function getDiscountType(id: unknown): DiscountTypeDefinition | null {
  return isKnownDiscountType(id) ? DISCOUNT_TYPES[id] : null;
}

export function listDiscountTypes(): DiscountTypeDefinition[] {
  return Object.values(DISCOUNT_TYPES);
}

/** Validate a discount value against its type. Used by both create and update. */
export function validateDiscountValue(
  discountType: unknown,
  raw: unknown
): { ok: true; type: string; value: DiscountValue } | { ok: false; error: string } {
  const def = getDiscountType(discountType);
  if (!def) {
    return { ok: false, error: 'Unsupported discount type.' };
  }
  const result = def.validate(raw);
  if (!result.ok) {
    return result;
  }
  return { ok: true, type: def.id, value: result.value };
}

/** Human-readable summary of a discount, e.g. `20%` or `20% (free)`. */
export function describeDiscount(discountType: string, value: number): string {
  const def = getDiscountType(discountType);
  if (!def) return `${value}`;
  if (def.id === 'percentage') {
    return value >= 100 ? '100% (free)' : `${value}%`;
  }
  return `${value}`;
}
