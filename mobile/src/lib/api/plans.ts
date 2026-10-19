/**
 * Plans & entitlements contract (client side).
 *
 * Types only — the *pricing and plan definitions* stay server-side in
 * `src/lib/plans/config.ts`, which the web marks "DO NOT duplicate pricing
 * elsewhere". This module mirrors the response shape of the two API routes that
 * accept a bearer token, so the phone can read entitlement without a cookie.
 *
 * Routes (verified to support `Authorization: Bearer <jwt>`):
 *   GET  /api/plans/me      → PlansMeResponse
 *   POST /api/plans/select  → PlanSelectResult | PlanSelectError
 */

import { apiFetch } from '@/lib/api/client';
import { AppError } from '@/lib/api/errors';

export type PlanId = 'FREE' | 'MAX' | 'X-MAX' | 'ULTRA MAX';
export type BillingPeriod = 'monthly' | '3months' | 'yearly';

/** Mirrors `UserEntitlement` in src/lib/plans/entitlements.ts. */
export interface UserEntitlement {
  plan: PlanId;
  billingPeriod: BillingPeriod;
  status: 'active' | 'trial' | 'expired';
  launchTrialActive: boolean;
  effectivePlan: PlanId;
  updatedAt: string | null;
  source: string | null;
  grantedAt: string | null;
  accessExpiresAt: string | null;
  launchAccessActive: boolean;
}

/** Mirrors `getLaunchTrialInfo()` in src/lib/plans/launch.ts. */
export interface LaunchTrialInfo {
  active: boolean;
  start: string;
  end: string;
  enabled: boolean;
  daysLeft: number;
  hoursLeft: number;
}

/** Mirrors `LaunchAccessState` in src/lib/launch-access/types.ts. */
export interface LaunchAccessState {
  enabled: boolean;
  startAt: string;
  endAt: string;
  planIds: PlanId[];
  updatedBy: string | null;
  updatedAt: string | null;
  status: 'active' | 'scheduled' | 'expired' | 'disabled';
  active: boolean;
  remainingSeconds: number;
  now: string;
  available: boolean;
}

export interface PlansMeResponse {
  entitlement: UserEntitlement;
  launch: LaunchTrialInfo;
  launchAccess: LaunchAccessState;
}

export interface PlanSelectResult {
  ok: boolean;
  plan: PlanId;
  billingPeriod: BillingPeriod;
  persisted: boolean;
  launchTrialActive?: boolean;
  launch?: LaunchTrialInfo;
  requiresPayment?: boolean;
  priceCents?: number;
  launchAccess?: {
    active: boolean;
    source: string | null;
    grantedAt: string | null;
    accessExpiresAt: string | null;
    alreadyGranted?: boolean;
  };
  via?: string;
  message?: string;
}

export async function fetchMyPlan(signal?: AbortSignal): Promise<PlansMeResponse> {
  return apiFetch<PlansMeResponse>('/api/plans/me', { auth: 'required', signal });
}

/**
 * Select (or downgrade to) a plan. Paid plans are never self-granted: the
 * server decides whether a launch grant or a promotion applies, and answers
 * with 402/409 AppErrors when payment is required or an entitlement exists.
 */
export async function selectPlan(
  plan: PlanId,
  billingPeriod: BillingPeriod = 'monthly',
  signal?: AbortSignal,
): Promise<PlanSelectResult> {
  return apiFetch<PlanSelectResult>('/api/plans/select', {
    method: 'POST',
    auth: 'required',
    body: { plan, billingPeriod },
    signal,
  });
}

/** Pure: human label for a plan id (display only — never a price). */
export function planLabel(plan: PlanId): string {
  switch (plan) {
    case 'FREE':
      return 'Free';
    case 'MAX':
      return 'Max';
    case 'X-MAX':
      return 'X-Max';
    case 'ULTRA MAX':
      return 'Ultra Max';
    default:
      return plan;
  }
}

/** True when the select failure was "you already have a paid plan". */
export function isAlreadyEntitled(error: unknown): boolean {
  return error instanceof AppError && error.status === 409;
}

/** True when a paid plan needs a payment path the phone does not have yet. */
export function isPaymentRequired(error: unknown): boolean {
  return error instanceof AppError && error.status === 402;
}