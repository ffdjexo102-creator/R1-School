import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

const QUIZ_XP = 15;
const MAX_QUIZ_ID_LENGTH = 120;

// Even though award_xp is idempotent per (user, quiz), throttle the endpoint
// so a scripted client cannot hammer it (defense in depth for XP writes).
const RATE_LIMIT_PER_WINDOW = 20;
const RATE_LIMIT_WINDOW_MS = 60_000;

/**
 * Deterministic per-(user, quiz) source id. A client retry maps to the SAME
 * id, so award_xp's per-source idempotency (unique user+source_type+source_id)
 * prevents both double-awards after a network retry and unlimited
 * client-minted awards (a client cannot request a new random id each time —
 * the id is derived server-side from the authenticated user + quiz identity).
 */
function quizSourceId(userId: string, quizId: string): string {
  const digest = createHash('sha256').update(`r1-quiz:${userId}:${quizId}`).digest('hex');
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-a${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
}

/**
 * POST /api/quiz/complete — award the deterministic quiz-completion XP.
 * The award goes through award_xp (self-only, bounded, whitelisted source,
 * idempotent per source id); the source id is issued HERE, never by the
 * client.
 */
export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const supabase = createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const limited = await rateLimit({
      request: req,
      namespace: 'quiz-complete',
      limit: RATE_LIMIT_PER_WINDOW,
      windowMs: RATE_LIMIT_WINDOW_MS,
      userId: user.id,
    });
    if (limited.response) return limited.response;

    const body = await req.json().catch(() => ({}));
    const quizId = String(body.quiz_id || 'anonymous').slice(0, MAX_QUIZ_ID_LENGTH);
    const score = Number(body.score);
    const sourceId = quizSourceId(user.id, quizId);

    const { data: xpResult, error } = await supabase.rpc('award_xp', {
      p_source_type: 'quiz_completion',
      p_amount: QUIZ_XP,
      p_source_id: sourceId,
      p_description: 'Quiz completed',
      p_metadata: { score: Number.isFinite(score) ? score : 0 },
    });
    // 23505 → this quiz was already awarded (idempotent replay) → success.
    if (error && !['PGRST202', 'PGRST205', '23505'].includes(String(error.code))) {
      // ME-09: never echo the raw PostgREST error message to the client.
      console.error('award_xp failed', error);
      return NextResponse.json({ error: 'Failed to award quiz XP' }, { status: 500 });
    }
    const row = Array.isArray(xpResult) ? xpResult[0] : xpResult;

    return NextResponse.json({
      ok: true,
      new_xp: Number(row?.new_xp ?? 0),
      new_level: Number(row?.new_level ?? 1),
      leveled_up: row?.leveled_up === true,
    });
  } catch (err) {
    console.error('quiz/complete exception', err);
    return NextResponse.json(
      { error: 'Failed to award quiz XP' },
      { status: 500 }
    );
  }
}
