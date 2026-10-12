import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { requireAnyRole } from '@/lib/auth/rbac';
import { rpcErrorResponse } from '@/lib/r1tube/server';
import type { EarningRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

interface PartnerStatusPayload {
  teacherId: string;
  subscribers: number;
  eligibleViews: number;
  subscriberThreshold: number;
  viewThreshold: number;
  subscribersMet: boolean;
  viewsMet: boolean;
  thresholdsMet: boolean;
  state: string;
}

/**
 * GET /api/r1tube/studio/earnings — partner status + monthly ledger.
 * Both figures come from the SECURITY DEFINER RPC / the ledger table, never
 * from client-side counters.
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAnyRole(['teacher']);
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-earnings',
    limit: 30,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();

  const { data: status, error: statusError } = await supabase.rpc('r1tube_partner_status', {
    p_teacher_id: auth.user.id,
  });
  if (statusError) return rpcErrorResponse(statusError, 'Could not load partner status.');

  const { data: earnings, error: earningsError } = await supabase
    .from('r1tube_earnings')
    .select('*')
    .eq('teacher_id', auth.user.id)
    .order('period_start', { ascending: false })
    .limit(36);

  if (earningsError) {
    return NextResponse.json({ error: 'Could not load earnings.' }, { status: 500 });
  }

  // The RPC returns snake_case columns — map them explicitly instead of
  // reading camelCase keys that never exist (which silently zeroed every
  // threshold figure before this fix).
  const raw = (status ?? {}) as Record<string, unknown>;
  const num = (v: unknown, fallback: number) => (typeof v === 'number' ? v : fallback);
  const bool = (v: unknown) => v === true;

  const partner: PartnerStatusPayload = {
    teacherId: typeof raw.teacher_id === 'string' ? raw.teacher_id : auth.user.id,
    subscribers: num(raw.subscribers, 0),
    eligibleViews: num(raw.eligible_views, 0),
    subscriberThreshold: num(raw.subscriber_threshold, 50_000),
    viewThreshold: num(raw.view_threshold, 5_000_000),
    subscribersMet: bool(raw.subscribers_met),
    viewsMet: bool(raw.views_met),
    thresholdsMet: bool(raw.thresholds_met),
    state: typeof raw.state === 'string' ? raw.state : 'not_eligible',
  };

  return NextResponse.json({
    partner,
    earnings: (earnings ?? []) as EarningRow[],
  });
}

/**
 * POST /api/r1tube/studio/earnings — recompute a closed month for the
 * caller's own channel. The RPC refuses any period that has not fully ended
 * and recomputes from real eligible views + the policy effective at the
 * period start, so a teacher cannot inflate an open month.
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAnyRole(['teacher']);
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-earnings-recompute',
    limit: 6,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => ({}));
  const periodStart = String(body?.periodStart ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(periodStart)) {
    return NextResponse.json({ error: 'invalid_period' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc('r1tube_recompute_earnings', {
    p_teacher_id: auth.user.id,
    p_period_start: periodStart,
  });
  if (error) return rpcErrorResponse(error, 'Could not recompute earnings.');
  return NextResponse.json({ ok: true, result: data });
}
