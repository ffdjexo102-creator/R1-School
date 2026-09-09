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
      .select('plan, billing_period, status, updated_at')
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
      };
    }

    const plan = (data.plan as PlanId) || 'FREE';
    const billingPeriod = (data.billing_period as any) || 'monthly';
    const status = (data.status as any) || 'active';

    // During launch trial, effective access is the plan the user has selected,
    // but if they are FREE, they still get to TRY paid plans for free via UI.
    // For entitlement checks, we treat launch trial as if user has ULTRA MAX
    // for the purpose of accessing paid features, without persisting it.
    // During launch trial, everyone gets ULTRA MAX effective access for free
    const effectivePlan: PlanId = launchActive ? 'ULTRA MAX' : plan;

    return {
      plan,
      billingPeriod,
      status,
      launchTrialActive: launchActive,
      effectivePlan,
      updatedAt: (data as any).updated_at || null,
    };
  } catch {
    return {
      plan: 'FREE',
      billingPeriod: 'monthly',
      status: 'active',
      launchTrialActive: launchActive,
      effectivePlan: launchActive ? 'ULTRA MAX' : 'FREE',
      updatedAt: null,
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
