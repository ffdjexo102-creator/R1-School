import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { requireAdmin } from '@/lib/auth/rbac';
import { earningsReviewSchema } from '@/lib/r1tube/validation';
import { rpcErrorResponse } from '@/lib/r1tube/server';
import type { EarningRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

/**
 * GET /api/admin/r1tube/earnings — the payout ledger across all teachers.
 * Amounts are the integer cents computed in SQL from real eligible views ×
 * the policy rate effective at each period's start. Nothing here is
 * self-reported by a creator.
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-admin-earnings',
    limit: 60,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const status = req.nextUrl.searchParams.get('status');
  if (status && !['calculated', 'pending_approval', 'approved', 'paid', 'void'].includes(status)) {
    return NextResponse.json({ error: 'invalid_query' }, { status: 400 });
  }
  const supabase = createServerSupabaseClient();

  let query = supabase
    .from('r1tube_earnings')
    .select('*')
    .order('period_start', { ascending: false })
    .limit(500);

  if (status) {
    query = query.eq('status', status);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: 'Could not load earnings.' }, { status: 500 });

  const rows = (data ?? []) as EarningRow[];
  const teacherIds = [...new Set(rows.map((r) => r.teacher_id))];
  const names = new Map<string, string | null>();
  if (teacherIds.length) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, display_name, username')
      .in('id', teacherIds);
    for (const p of (profiles ?? []) as { id: string; display_name: string | null; username: string | null }[]) {
      names.set(p.id, p.display_name || p.username || null);
    }
  }

  const items = rows.map((row) => ({
    ...row,
    teacherName: names.get(row.teacher_id) ?? null,
  }));

  const totals = rows.reduce(
    (acc, r) => {
      acc[r.status] = (acc[r.status] ?? 0) + r.amount_cents;
      return acc;
    },
    {} as Record<string, number>
  );

  return NextResponse.json({ items, totals });
}

/**
 * POST /api/admin/r1tube/earnings — approve / mark paid / void a period.
 * Approval is refused inside the SQL function unless the period has fully
 * closed, and voiding is the only way to correct a ledger row (rows are
 * never hard-deleted, so the audit history survives).
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-admin-earnings-write',
    limit: 30,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const parsed = earningsReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_input', details: parsed.error.issues.map((i) => i.message) },
      { status: 400 }
    );
  }

  const statusMap: Record<string, string> = {
    approve: 'approved',
    pay: 'paid',
    void: 'void',
  };

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc('r1tube_set_earnings_status', {
    p_earning_id: parsed.data.earningId,
    p_status: statusMap[parsed.data.action],
  });
  if (error) return rpcErrorResponse(error, 'Could not update the earnings row.');

  return NextResponse.json({ ok: true, result: data });
}
