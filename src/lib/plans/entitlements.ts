/**
 * Server-side entitlement logic.
 * Do NOT trust client state — all checks use DB + launch trial.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { PLANS, type PlanId, hasEntitlement } from './config';
import { isLaunchTrialActive } from './launch';

export interface UserEntitlement {
  plan: PlanId;
  billingPeriod: 'monthly' | '3months' | 'yearly';
  status: 'active' | 'trial' | 'expired';
  launchTrialActive: boolean;
  effectivePlan: PlanId; // actual access during launch trial
  updatedAt: string | null;
  /** Provenance: 'global_launch_access' | 'promotion' | null (legacy/payment). */
  source: string | null;
  grantedAt: string | null;
  /**
   * For launch entitlements, when paid access lapses on its own. A launch
   * grant stops conferring access at this instant even if nobody touches the
   * admin switch — read side must honour it, not the write side.
   */
  accessExpiresAt: string | null;
  /** True while this row's paid access comes from a still-live launch grant. */
  launchAccessActive: boolean;
}

export async function getUserEntitlement(
  userId: string,
  supabase: SupabaseClient,
  now: Date = new Date()
): Promise<UserEntitlement> {
  const launchActive = isLaunchTrialActive(now);

  try {
    const { data, error } = await supabase
      .from('user_subscriptions')
      .select('plan, billing_period, status, updated_at, source, granted_at, access_expires_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data) {
      // Fallback to profiles.welcome_assessment via service_role (bypasses RLS)
      try {
        const { createServiceSupabaseClient } = await import('@/lib/supabase/server');
        const svc = createServiceSupabaseClient();
        const { data: prof } = await (svc as any)
          .from('profiles')
          .select('welcome_assessment')
          .eq('id', userId)
          .maybeSingle();
        const wa: any = (prof as any)?.welcome_assessment;
        if (wa && typeof wa === 'object' && wa.plan && ['FREE','MAX','X-MAX','ULTRA MAX'].includes(wa.plan)) {
          const plan = wa.plan as PlanId;
          const billingPeriod = (wa.billingPeriod as any) || 'monthly';
          return {
            plan,
            billingPeriod,
            status: 'active',
            launchTrialActive: launchActive,
            effectivePlan: launchActive ? 'ULTRA MAX' : plan,
            updatedAt: null,
            source: null,
            grantedAt: null,
            accessExpiresAt: null,
            launchAccessActive: false,
          };
        }
      } catch {}
      return {
        plan: 'FREE',
        billingPeriod: 'monthly',
        status: 'active',
        launchTrialActive: launchActive,
        effectivePlan: launchActive ? 'ULTRA MAX' : 'FREE',
        updatedAt: null,
        source: null,
        grantedAt: null,
        accessExpiresAt: null,
        launchAccessActive: false,
      };
    }

    const source = ((data as any).source as string | null) ?? null;
    const grantedAt = ((data as any).granted_at as string | null) ?? null;
    const accessExpiresAt = ((data as any).access_expires_at as string | null) ?? null;
    const isLaunchGrant = source === 'global_launch_access';
    const expiresMs = accessExpiresAt ? Date.parse(accessExpiresAt) : Number.NaN;
    // A launch grant without an explicit expiry, or one whose expiry has
    // passed, no longer confers paid access. The row is never rewritten here:
    // history stays intact, only the read-side verdict changes.
    const launchExpired =
      isLaunchGrant && (!accessExpiresAt || Number.isNaN(expiresMs) || expiresMs <= now.getTime());
    const launchAccessActive = isLaunchGrant && !launchExpired;

    const plan: PlanId = launchExpired ? 'FREE' : ((data.plan as PlanId) || 'FREE');
    const billingPeriod = (data.billing_period as any) || 'monthly';
    const status: 'active' | 'trial' | 'expired' = launchExpired
      ? 'expired'
      : ((data.status as any) || 'active');

    // An expired subscription keeps its recorded plan for billing history, but
    // confers no access. Without this the stored plan id leaked straight
    // through effectivePlan into every entitlement check (lessons limits,
    // R1Tube paid playback, …), so a cancelled subscriber kept ULTRA MAX.
    // `trial` is live access; only `expired` is not.
    const paidAccessLive = status !== 'expired';

    // During launch trial, effective access is the plan the user has selected,
    // but if they are FREE, they still get to TRY paid plans for free via UI.
    // For entitlement checks, we treat launch trial as if user has ULTRA MAX
    // for the purpose of accessing paid features, without persisting it.
    // During launch trial, everyone gets ULTRA MAX effective access for free
    const effectivePlan: PlanId = launchActive
      ? 'ULTRA MAX'
      : paidAccessLive
        ? plan
        : 'FREE';

    return {
      plan,
      billingPeriod,
      status,
      launchTrialActive: launchActive,
      effectivePlan,
      updatedAt: (data as any).updated_at || null,
      source,
      grantedAt,
      accessExpiresAt,
      launchAccessActive,
    };
  } catch {
    return {
      plan: 'FREE',
      billingPeriod: 'monthly',
      status: 'active',
      launchTrialActive: launchActive,
      effectivePlan: launchActive ? 'ULTRA MAX' : 'FREE',
      updatedAt: null,
      source: null,
      grantedAt: null,
      accessExpiresAt: null,
      launchAccessActive: false,
    };
  }
}

export function canAccess(
  entitlement: UserEntitlement,
  requiredPlan: PlanId
): boolean {
  return hasEntitlement(entitlement.effectivePlan, requiredPlan);
}

export function getPlanDetails(plan: PlanId) {
  return PLANS[plan];
}
