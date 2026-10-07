import { z } from 'zod';
import { LAUNCH_ACCESS_PAID_PLANS, type PaidPlanId } from './types';

/**
 * Admin-side input validation.
 *
 * `.strict()` is deliberate: a body carrying `active`, `priceCents`,
 * `requiresPayment`, `accessExpiresAt` or any other launch-state claim from
 * the client is rejected outright (400) rather than silently dropped, so
 * "the client cannot assert its own launch state" is testable at this edge.
 */

const PaidPlanSchema = z.enum(['MAX', 'X-MAX', 'ULTRA MAX']);

const IsoDateTimeSchema = z
  .string()
  .trim()
  .min(1, 'Required.')
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Must be a valid ISO date/time.');

export const LaunchAccessUpdateSchema = z
  .object({
    enabled: z.boolean().optional(),
    startAt: IsoDateTimeSchema.optional(),
    endAt: IsoDateTimeSchema.optional(),
    planIds: z.array(PaidPlanSchema).min(1, 'Select at least one plan.').optional(),
  })
  .strict()
  .refine(
    (value) => {
      if (!value.startAt || !value.endAt) return true;
      return Date.parse(value.endAt) > Date.parse(value.startAt);
    },
    { message: 'End date must be after the start date.', path: ['endAt'] }
  );

export interface LaunchAccessUpdate {
  enabled?: boolean;
  startAt?: string;
  endAt?: string;
  planIds?: PaidPlanId[];
}

export type LaunchAccessValidation<T> =
  | { ok: true; value: T }
  | { ok: false; errors: { field: string; message: string }[] };

export function validateLaunchAccessUpdate(
  body: unknown
): LaunchAccessValidation<LaunchAccessUpdate> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, errors: [{ field: 'body', message: 'Expected a JSON object.' }] };
  }

  const parsed = LaunchAccessUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      })),
    };
  }

  // De-duplicate while keeping the canonical order so rows compare cleanly.
  const planIds = parsed.data.planIds
    ? LAUNCH_ACCESS_PAID_PLANS.filter((p) => parsed.data.planIds!.includes(p))
    : undefined;

  const value: LaunchAccessUpdate = {};
  if (parsed.data.enabled !== undefined) value.enabled = parsed.data.enabled;
  if (parsed.data.startAt !== undefined) value.startAt = parsed.data.startAt;
  if (parsed.data.endAt !== undefined) value.endAt = parsed.data.endAt;
  if (planIds) value.planIds = planIds;

  return { ok: true, value };
}

/** Row shape coming back from `launch_access_config`. */
export interface LaunchAccessRow {
  enabled?: boolean | null;
  start_at?: string | null;
  end_at?: string | null;
  plan_ids?: string[] | null;
  updated_by?: string | null;
  updated_at?: string | null;
}
