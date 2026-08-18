import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { apiError } from '@/lib/api-error';
import { r1TablesAvailable } from '@/lib/r1/engine';

export const runtime = 'nodejs';

/**
 * POST /api/r1/declared-stage — set (or clear) the learner's SELF-DECLARED
 * starting stage.
 *
 * The declared stage is intent, never authority: the diagnostic placement
 * decides the academic stage/level, and the two are always shown side by
 * side. Server-side so the value can never be coerced by a tampered client
 * (bounded 1..6, own row only).
 */
export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    if (!(await r1TablesAvailable())) {
      return NextResponse.json({ error: 'R1 engine not configured yet.' }, { status: 503 });
    }
    const supabase = createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const stage = body.stage === null ? null : Number(body.stage);
    if (stage !== null && (!Number.isInteger(stage) || stage < 1 || stage > 6)) {
      return NextResponse.json({ error: 'declared_stage must be an integer between 1 and 6' }, { status: 400 });
    }

    const { error } = await supabase
      .from('profiles')
      .update({
        declared_stage: stage,
        declared_stage_at: stage === null ? null : new Date().toISOString(),
      })
      .eq('id', user.id);

    // Pre-migration the column does not exist — degrade gracefully instead
    // of surfacing a schema error to the welcome flow.
    if (error && !['42703', 'PGRST204', 'PGRST205'].includes(String(error.code))) {
      return apiError(error, 'Failed to set declared stage');
    }

    return NextResponse.json({ ok: true, declared_stage: stage, applied: error == null });
  } catch (err) {
    return apiError(err, 'Failed to set declared stage');
  }
}