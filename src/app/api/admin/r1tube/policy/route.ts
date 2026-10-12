import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { requireAdmin } from '@/lib/auth/rbac';
import { rewardPolicySchema } from '@/lib/r1tube/validation';
import type { RewardPolicyRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

/**
 * GET /api/admin/r1tube/policy — the reward-policy history.
 * Any signed-in user may read the rate (teachers show it in Studio); only
 * admins may change it, and windows must never overlap (trigger-enforced).
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-admin-policy',
    limit: 60,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_reward_policies')
    .select('*')
    .order('effective_from', { ascending: false })
    .limit(60);

  if (error) return NextResponse.json({ error: 'Could not load policies.' }, { status: 500 });
  return NextResponse.json({ policies: (data ?? []) as RewardPolicyRow[] });
}

/**
 * POST /api/admin/r1tube/policy — add a new rate window.
 * Rates are never edited in place: a new effective-dated row is added, so the
 * ledger keeps the rate that applied at each period's start (immutable
 * history, auditable payouts).
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-admin-policy-write',
    limit: 10,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const parsed = rewardPolicySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_input', details: parsed.error.issues.map((i) => i.message) },
      { status: 400 }
    );
  }
  const input = parsed.data;

  if (input.effectiveTo && input.effectiveTo <= input.effectiveFrom) {
    return NextResponse.json({ error: 'invalid_window' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_reward_policies')
    .insert({
      rate_cents_per_1000_views: input.rateCentsPer1000Views,
      budget_cents_per_month: input.budgetCentsPerMonth ?? null,
      effective_from: input.effectiveFrom,
      effective_to: input.effectiveTo ?? null,
      note: input.note ?? null,
      created_by: auth.user.id,
    })
    .select('*')
    .single<RewardPolicyRow>();

  if (error) {
    if (error.message?.includes('reward_policy_window_overlap')) {
      return NextResponse.json({ error: 'reward_policy_window_overlap' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Could not save the policy.' }, { status: 500 });
  }

  return NextResponse.json({ policy: data }, { status: 201 });
}
