import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAnyRole } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { apiError } from '@/lib/api-error';
import { r1TablesAvailable } from '@/lib/r1/engine';
import type { R1ReviewStatus, R1ReviewVerdict } from '@/lib/r1/types';

export const runtime = 'nodejs';

const REVIEW_STATUSES: R1ReviewStatus[] = [
  'pending',
  'reviewed_correct',
  'reviewed_incorrect',
  'reviewed_partial',
];

const VERDICTS: Record<R1ReviewVerdict, { status: R1ReviewStatus; is_correct: boolean | null }> = {
  correct: { status: 'reviewed_correct', is_correct: true },
  incorrect: { status: 'reviewed_incorrect', is_correct: false },
  partial: { status: 'reviewed_partial', is_correct: null },
};

const MAX_NOTE_LENGTH = 2000;

/**
 * R1 diagnostic review queue (spec Parts 7, 24).
 *
 * Teachers and administrators inspect the learner's submitted answers —
 * especially IMPOSSIBLE (free-text) items, which are NEVER auto-graded — and
 * issue a verdict:
 *   correct / incorrect / partial
 * The verdict, a note, the reviewer and the timestamp are persisted as
 * auditable evidence; the learner never sees teacher controls.
 *
 *  - GET  /api/r1/review           — queue list (teacher/admin only)
 *    query: status=pending|reviewed_* (default pending), domain=<slug>
 *  - POST /api/r1/review           — issue a verdict on one response
 *    body: { response_id, verdict, note? }
 *
 * Only responses attached to human-review questions are reviewable; an
 * auto-graded response cannot be rewritten through this endpoint.
 */
export async function GET(req: NextRequest) {
  try {
    if (!(await r1TablesAvailable())) {
      return NextResponse.json(
        { error: 'R1 engine not configured yet. Run migration 20260814000001.' },
        { status: 503 }
      );
    }
    const guard = await requireAnyRole(['teacher', 'admin']);
    if (!guard.ok) return guard.response;

    const url = new URL(req.url);
    const status = String(url.searchParams.get('status') || 'pending');
    const domainSlug = String(url.searchParams.get('domain') || '');

    const supabase = createServerSupabaseClient();
    let query = supabase
      .from('r1_assessment_responses')
      .select(
        `id, user_answer, response_time_ms, attempts_count, confidence, timed_out, review_status, review_note, reviewed_at,
         attempt_id,
         r1_assessment_questions!inner(id, domain_id, difficulty, question_type, grading_mode, prompt, skill_code, scoring_metadata,
           r1_domains!inner(slug)),
         r1_assessment_attempts!inner(user_id)`
      )
      .eq('r1_assessment_questions.grading_mode', 'human_review')
      .eq('r1_assessment_questions.is_active', true)
      .order('answered_at', { ascending: true })
      .limit(200);

    if (REVIEW_STATUSES.includes(status as R1ReviewStatus)) {
      query = query.eq('review_status', status);
    }
    if (domainSlug) {
      query = query.eq('r1_assessment_questions.r1_domains.slug', domainSlug);
    }

    const { data, error } = await query;
    if (error) {
      console.error('[api] r1/review queue load failed', error);
      return NextResponse.json({ error: 'Failed to load review queue' }, { status: 500 });
    }

    const rows = (data ?? []).map((r: Record<string, unknown>) => {
      const qRaw = (r.r1_assessment_questions ?? r.questions) as unknown;
      const q = Array.isArray(qRaw) ? qRaw[0] : qRaw as Record<string, unknown> | undefined;
      const aRaw = (r.r1_assessment_attempts ?? r.attempts) as unknown;
      const a = Array.isArray(aRaw) ? aRaw[0] : aRaw as Record<string, unknown> | undefined;
      const dRaw = (q as Record<string, unknown> | undefined)?.r1_domains ?? (q as Record<string, unknown> | undefined)?.domain;
      const d = Array.isArray(dRaw) ? dRaw[0] : dRaw as Record<string, unknown> | undefined;
      return {
        id: r.id,
        response: {
          answer: r.user_answer,
          response_time_ms: r.response_time_ms,
          attempts_count: r.attempts_count,
          confidence: r.confidence,
          timed_out: r.timed_out,
          review_status: r.review_status,
          review_note: r.review_note,
          reviewed_at: r.reviewed_at,
        },
        question: {
          id: q?.id,
          prompt: q?.prompt,
          skill_code: q?.skill_code,
          difficulty: q?.difficulty,
          question_type: q?.question_type,
          grading_mode: q?.grading_mode,
          scoring_metadata: q?.scoring_metadata,
          domain_slug: d?.slug,
          rubric: null,
        },
        attempt: { id: r.attempt_id, user_id: a?.user_id },
      };
    });

    // Attach the grading rubric for staff only: the SECURITY DEFINER
    // `r1_question_rubrics` RPC is gated on is_admin()/is_teacher() inside the
    // database, so the rubric is never readable by a learner session.
    const questionIds = rows
      .map((r) => r.question?.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    if (questionIds.length > 0) {
      const { data: rubrics } = await supabase.rpc('r1_question_rubrics', { p_ids: questionIds });
      const rubricById = new Map(
        (Array.isArray(rubrics) ? rubrics : []).map((r) => [String(r.id), r.rubric])
      );
      for (const row of rows) {
        if (row.question?.id) row.question.rubric = rubricById.get(String(row.question.id)) ?? null;
      }
    }

    return NextResponse.json({ items: rows });
  } catch (err) {
    return apiError(err, 'Failed to load review queue');
  }
}

export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    if (!(await r1TablesAvailable())) {
      return NextResponse.json(
        { error: 'R1 engine not configured yet. Run migration 20260814000001.' },
        { status: 503 }
      );
    }
    const guard = await requireAnyRole(['teacher', 'admin']);
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const responseId = String(body.response_id || '');
    const verdictRaw = String(body.verdict || '');
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, MAX_NOTE_LENGTH) : '';
    if (!responseId) return NextResponse.json({ error: 'Missing response_id' }, { status: 400 });
    const verdict = VERDICTS[verdictRaw as R1ReviewVerdict];
    if (!verdict) {
      return NextResponse.json(
        { error: 'verdict must be one of: correct, incorrect, partial' },
        { status: 400 }
      );
    }

    const supabase = createServerSupabaseClient();

    const { data: responseRow } = await supabase
      .from('r1_assessment_responses')
      .select('id, question_id, review_status')
      .eq('id', responseId)
      .maybeSingle();
    if (!responseRow) return NextResponse.json({ error: 'Response not found' }, { status: 404 });

    const { data: questionRow } = await supabase
      .from('r1_assessment_questions')
      .select('grading_mode, is_active')
      .eq('id', responseRow.question_id)
      .maybeSingle();
    if (!questionRow) return NextResponse.json({ error: 'Question not found' }, { status: 404 });
    if (questionRow.grading_mode !== 'human_review') {
      return NextResponse.json(
        { error: 'Only human-review (free-text) responses are reviewable' },
        { status: 422 }
      );
    }

    const { error: updateError } = await supabase
      .from('r1_assessment_responses')
      .update({
        is_correct: verdict.is_correct,
        review_status: verdict.status,
        review_note: note || null,
        reviewer_id: guard.user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', responseId);
    if (updateError) {
      console.error('[api] r1/review update failed', updateError);
      return NextResponse.json({ error: 'Failed to review response' }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, 'Failed to review response');
  }
}