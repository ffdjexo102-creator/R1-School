import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { resolveWelcomeCompleted, WELCOME_REQUIRED_MESSAGE } from '@/lib/r1/guard';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

/** POST /api/tower/submit — grade an answer via the server-authoritative
 *  tower_submit_answer RPC. The client never sees the answer_key. */
export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const supabase = createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const welcome = await resolveWelcomeCompleted(user.id, supabase);
    if (welcome === false) {
      return NextResponse.json({ error: WELCOME_REQUIRED_MESSAGE }, { status: 403 });
    }

    // Curriculum — Admin-only Beta (under development)
    {
      const { data: rolesData } = await supabase.rpc('get_my_roles');
      const roles: string[] = Array.isArray(rolesData) ? rolesData.map(String) : [];
      const isAdmin = roles.includes('admin') || roles.includes('super_admin');
      if (!isAdmin) {
        return NextResponse.json({ error: 'Curriculum is currently in beta — admin access only.' }, { status: 403 });
      }
    }

    const limited = await rateLimit({
      request: req,
      namespace: 'tower-submit',
      limit: 20,
      windowMs: 60_000,
      userId: user.id,
    });
    if (limited.response) return limited.response;

    const body = await req.json();
    const exerciseId = String(body.exerciseId || '').trim();
    const answer = body.answer;
    const timeMs = Number.isInteger(Number(body.timeMs)) ? Number(body.timeMs) : 0;
    const hintsUsed = Number.isInteger(Number(body.hintsUsed)) ? Number(body.hintsUsed) : 0;

    if (!exerciseId) {
      return NextResponse.json({ error: 'Missing exercise id.' }, { status: 400 });
    }
    if (answer === undefined || answer === null || String(answer).trim() === '') {
      return NextResponse.json({ error: 'Missing answer.' }, { status: 400 });
    }
    if (timeMs < 0 || hintsUsed < 0) {
      return NextResponse.json({ error: 'Invalid answer payload.' }, { status: 400 });
    }

    const { data, error } = await supabase.rpc('tower_submit_answer', {
      p_exercise_id: exerciseId,
      p_answer: { value: String(answer) },
      p_time_ms: timeMs,
      p_hints_used: hintsUsed,
    });
    if (error) throw error;

    const result = Array.isArray(data) ? data[0]?.result : data?.result;
    return NextResponse.json({ result });
  } catch (err: any) {
    const msg = String(err?.message ?? '');
    if (/Not authenticated|Unauthorized/i.test(msg)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (/Invalid answer|Unknown exercise|already solved|closed/i.test(msg)) {
      return NextResponse.json({ error: 'This exercise can no longer be answered.' }, { status: 400 });
    }
    console.error('[tower:submit]', err);
    return NextResponse.json(
      { error: 'Failed to submit the answer. Please try again.' },
      { status: 500 },
    );
  }
}
