/**
 * Server-side promotion service.
 *
 * This is the ONLY place in the application that talks to the promotion
 * tables or RPCs. Both the checkout preview and the redemption itself route
 * through here, which is what guarantees a preview can never disagree with
 * the redemption it precedes: the discount and the final amount are computed
 * by PostgreSQL (`promotion_assess`) and merely relayed.
 *
 * Security posture:
 *   - Redemption runs through the SECURITY DEFINER RPC `redeem_promotion`,
 *     which is REVOKEd from PUBLIC/anon/authenticated. Only the service key
 *     can call it.
 *   - If the service key is missing, or the migration has not been applied,
 *     every path here FAILS CLOSED. We never fall back to an anon client for
 *     a redemption, because that would turn a config error into an
 *     authorization hole.
 */

import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { PLANS, getPriceForPeriod, type BillingPeriod, type PlanId } from '@/lib/plans/config';
import {
  raiseTokenToReason,
  REASON_HTTP_STATUS,
  type PlanId as PromoPlanId,
  type PromotionQuote,
  type RedemptionReason,
} from './types';

/** Base price for a plan/period, in integer minor units (DH * 100). */
export function basePriceCents(plan: PlanId, period: BillingPeriod): number {
  const definition = PLANS[plan];
  if (!definition) throw new Error(`Unknown plan: ${plan}`);
  return getPriceForPeriod(definition, period);
}

function isPlanId(value: unknown): value is PlanId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PLANS, value);
}

function isBillingPeriod(value: unknown): value is BillingPeriod {
  return value === 'monthly' || value === '3months' || value === 'yearly';
}

/**
 * Error codes that mean "the promotion schema or functions are not deployed
 * on this database yet". All of them must FAIL CLOSED.
 *   PGRST202 — function missing from the schema cache
 *   PGRST205 — table missing from the schema cache
 *   PGRST204 — column missing
 *   42P01    — undefined_table
 *   42883    — undefined_function
 */
export const MISSING_SCHEMA_CODES = new Set([
  'PGRST202',
  'PGRST205',
  'PGRST204',
  '42P01',
  '42883',
]);

/** True when a PostgREST/Postgres error means "the migration is not deployed". */
export function isMissingSchemaCode(code: unknown): boolean {
  return typeof code === 'string' && MISSING_SCHEMA_CODES.has(code);
}

export class PromotionServiceError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(message: string, code: string, retryable = false) {
    super(message);
    this.name = 'PromotionServiceError';
    this.code = code;
    this.retryable = retryable;
  }
}

export class PromotionNotDeployedError extends PromotionServiceError {
  constructor(code: string) {
    super(
      'The promotion system is not available on this deployment. No plan change was made and no code was consumed.',
      code
    );
    this.name = 'PromotionNotDeployedError';
  }
}

export class PromotionConfigurationError extends PromotionServiceError {
  constructor() {
    super(
      'The promotion service is misconfigured (SUPABASE_SERVICE_ROLE_KEY is not set). Redemption is unavailable.',
      'service_role_missing',
      true
    );
    this.name = 'PromotionConfigurationError';
  }
}

/**
 * Resolve the service client, refusing to continue if the service role key is
 * absent. `createServiceSupabaseClient()` silently returns an RLS-constrained
 * anon client in that case, which would make the RPC calls below fail in
 * confusing ways — and, worse, could tempt a future change into a permissive
 * fallback. We stop instead.
 */
function requireServiceClient(): ReturnType<typeof createServiceSupabaseClient> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new PromotionConfigurationError();
  }
  return createServiceSupabaseClient();
}

function mapRpcError(error: { message?: string; code?: string } | null): never {
  const code = String(error?.code ?? '');
  const message = String(error?.message ?? '');

  if (MISSING_SCHEMA_CODES.has(code)) {
    throw new PromotionNotDeployedError(code);
  }

  // PostgREST surfaces a raised `RAISE EXCEPTION 'token'` as a message that
  // contains the token. redeem_promotion uses tokens so the API can map a
  // lost concurrency race onto a proper reason instead of a 500.
  for (const token of [
    'promotion_exhausted',
    'promotion_already_redeemed',
    'promotion_user_required',
    'promotion_invalid_plan',
    'promotion_invalid_billing_period',
    'promotion_invalid_amount',
  ]) {
    if (message.includes(token)) {
      throw new PromotionRaisedError(raiseTokenToReason(token) ?? 'invalid_discount', token);
    }
  }

  throw new PromotionServiceError(
    'The promotion service could not complete this request. No code was consumed.',
    code || 'unknown',
    true
  );
}

/** A deliberate abort raised inside the SQL redemption transaction. */
export class PromotionRaisedError extends PromotionServiceError {
  readonly reason: RedemptionReason;

  constructor(reason: RedemptionReason, token: string) {
    super(`Redemption rejected: ${reason}`, token);
    this.name = 'PromotionRaisedError';
    this.reason = reason;
  }
}

interface RawAssessment {
  ok: boolean;
  reason: RedemptionReason | null;
  promotionId: string | null;
  promotionName: string | null;
  discountType: string | null;
  discountValue: number | null;
  originalAmountCents: number | null;
  discountAmountCents: number | null;
  finalAmountCents: number | null;
  requiresPayment: boolean | null;
  redemptionCount: number | null;
  maxRedemptions: number | null;
  userRedemptionCount: number | null;
  perUserLimit: number | null;
  /** Present only on a successful `redeem_promotion` response. */
  redemptionId?: string | null;
  redeemedAt?: string | null;
}

function remaining(
  count: number | null,
  max: number | null
): number | null {
  if (max === null || max === undefined) return null;
  return Math.max(0, max - (count ?? 0));
}

/** Normalise the RPC payload into the public quote shape. */
function toQuote(
  raw: RawAssessment,
  plan: PromoPlanId,
  billingPeriod: BillingPeriod,
  originalCents: number
): PromotionQuote {
  return {
    promotionId: raw.promotionId ?? null,
    promotionName: raw.promotionName ?? null,
    discountType: raw.discountType ?? null,
    discountValue: raw.discountValue ?? null,
    plan,
    billingPeriod,
    originalAmountCents: raw.originalAmountCents ?? originalCents,
    discountAmountCents: raw.discountAmountCents ?? 0,
    finalAmountCents: raw.finalAmountCents ?? originalCents,
    // Server-determined. Never computed here.
    requiresPayment: raw.requiresPayment ?? true,
    redemptionCount: raw.redemptionCount ?? null,
    maxRedemptions: raw.maxRedemptions ?? null,
    remainingRedemptions: remaining(raw.redemptionCount, raw.maxRedemptions),
    userRedemptionCount: raw.userRedemptionCount ?? null,
    perUserLimit: raw.perUserLimit ?? null,
  };
}

async function callRpc(fn: string, args: Record<string, unknown>): Promise<RawAssessment | Record<string, unknown>> {
  const service = requireServiceClient() as {
    rpc: (name: string, params: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
  };
  const { data, error } = await service.rpc(fn, args);
  if (error) mapRpcError(error as { message?: string; code?: string });
  return (data ?? {}) as RawAssessment | Record<string, unknown>;
}

/** Outcome of a non-mutating assessment. */
export interface AssessResult {
  /** The server's verdict. `false` means the code cannot be used as-is. */
  ok: boolean;
  /** Stable machine token explaining a rejection; `null` when `ok`. */
  reason: RedemptionReason | null;
  quote: PromotionQuote;
}

/**
 * Validate a code and compute the authoritative quote WITHOUT mutating
 * anything. Safe to call on every plan/billing change in the checkout UI.
 */
export async function evaluatePromotion(args: {
  code: string;
  plan: string;
  billingPeriod: string;
  userId: string;
  now?: Date;
}): Promise<AssessResult> {
  if (!isPlanId(args.plan)) {
    throw new PromotionServiceError('Unknown plan.', 'invalid_plan');
  }
  const period: BillingPeriod = isBillingPeriod(args.billingPeriod) ? args.billingPeriod : 'monthly';
  const original = basePriceCents(args.plan, period);

  const raw = (await callRpc('evaluate_promotion', {
    p_code: args.code,
    p_plan: args.plan,
    p_billing_period: period,
    p_original_amount_cents: original,
    p_user_id: args.userId,
    p_now: args.now ? args.now.toISOString() : null,
  })) as RawAssessment;

  return {
    ok: raw.ok === true,
    reason: (raw.reason as RedemptionReason | null) ?? null,
    quote: toQuote(raw, args.plan, period, original),
  };
}

/** Outcome of a redemption attempt. */
export interface RedeemResult {
  ok: boolean;
  reason: RedemptionReason | null;
  quote: PromotionQuote;
  redemptionId: string | null;
  redeemedAt: string | null;
}

/**
 * Redeem a code atomically and activate the resulting entitlement.
 *
 * The whole thing is one database transaction: the per-user allowance, the
 * global usage slot, the redemption record and the `user_subscriptions`
 * upsert either all commit or none do. When the final amount is 0 the
 * checkout completes with no payment collection — a decision made by
 * `promotion_assess`, never by the client.
 */
export async function redeemPromotion(args: {
  code: string;
  plan: string;
  billingPeriod: string;
  userId: string;
  now?: Date;
}): Promise<RedeemResult> {
  if (!isPlanId(args.plan)) {
    throw new PromotionServiceError('Unknown plan.', 'invalid_plan');
  }
  const period: BillingPeriod = isBillingPeriod(args.billingPeriod) ? args.billingPeriod : 'monthly';
  const original = basePriceCents(args.plan, period);

  const raw = (await callRpc('redeem_promotion', {
    p_code: args.code,
    p_plan: args.plan,
    p_billing_period: period,
    p_original_amount_cents: original,
    p_user_id: args.userId,
    p_now: args.now ? args.now.toISOString() : null,
  })) as RawAssessment;

  return {
    ok: raw.ok === true,
    reason: (raw.reason as RedemptionReason | null) ?? null,
    quote: toQuote(raw, args.plan, period, original),
    redemptionId: (raw.redemptionId as string | null) ?? null,
    redeemedAt: (raw.redeemedAt as string | null) ?? null,
  };
}

/** HTTP status for a reason token, defaulting to a safe 422. */
export function statusForReason(reason: RedemptionReason | null): number {
  if (!reason) return 422;
  return REASON_HTTP_STATUS[reason] ?? 422;
}
