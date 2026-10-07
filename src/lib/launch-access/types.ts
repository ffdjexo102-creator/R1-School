import type { PlanId } from '@/lib/plans/config';

/** Provenance value written to `user_subscriptions.source` for launch grants. */
export const LAUNCH_ACCESS_SOURCE = 'global_launch_access' as const;

/** The single user-facing sentence required by the launch experience. */
export const LAUNCH_ACCESS_MESSAGE =
  'R1 University Launch — This plan is free during the launch period.';

/** Plans that a launch window may cover — i.e. every paid plan. */
export type PaidPlanId = Exclude<PlanId, 'FREE'>;

/** The launch window may only ever cover paid plans; FREE is never "granted". */
export const LAUNCH_ACCESS_PAID_PLANS: readonly PaidPlanId[] = ['MAX', 'X-MAX', 'ULTRA MAX'];

/** Default length of the launch window when the admin does not pick dates. */
export const LAUNCH_ACCESS_DEFAULT_DAYS = 21;

export type LaunchAccessStatus = 'active' | 'scheduled' | 'expired' | 'disabled';

export interface LaunchAccessConfig {
  enabled: boolean;
  startAt: string;
  endAt: string;
  planIds: PlanId[];
  updatedBy: string | null;
  updatedAt: string | null;
}

/** Configuration plus everything derived from server time. Never client-authored. */
export interface LaunchAccessState extends LaunchAccessConfig {
  status: LaunchAccessStatus;
  active: boolean;
  /** Seconds left while active, otherwise 0. */
  remainingSeconds: number;
  /** Server clock for the request — clients display this instead of trusting their own. */
  now: string;
  /** False when the schema is not deployed: callers must fail closed. */
  available: boolean;
}

/**
 * Reasons a claim can come back. `granted` / `already_granted` are the only
 * two that ever grant an entitlement; everything else maps onto "pay normally".
 */
export type LaunchClaimReason =
  | 'granted'
  | 'already_granted'
  | 'disabled'
  | 'not_started'
  | 'expired'
  | 'plan_not_included'
  | 'not_eligible'
  | 'already_entitled'
  | 'unavailable';

export interface LaunchClaimResult {
  ok: boolean;
  reason: LaunchClaimReason;
  /** True when the same grant already existed and was returned untouched. */
  alreadyGranted: boolean;
  plan: PlanId | null;
  billingPeriod: string | null;
  source: string | null;
  grantedAt: string | null;
  accessExpiresAt: string | null;
}

export const FAILED_CLAIM: Omit<LaunchClaimResult, 'reason'> = {
  ok: false,
  alreadyGranted: false,
  plan: null,
  billingPeriod: null,
  source: null,
  grantedAt: null,
  accessExpiresAt: null,
};
