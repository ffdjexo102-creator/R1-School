import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { buildServerResponses } from '@/lib/r1/assessment/integrity';
import {
  buildFinalizePayload,
  fetchAttemptQuestions,
  fetchDomainById,
  r1TablesAvailable,
} from '@/lib/r1/engine';
import { PROGRESSION_CONFIG } from '@/lib/progression';
import { shouldReplayCompletedAttempt } from '@/lib/r1/assessment/submit-policy';
import { rateLimit } from '@/lib/rate-limit';
import { apiError } from '@/lib/api-error';

export const runtime = 'nodejs';

const MAX_ANSWERS = 200;

// Assessment submissions are idempotent, but still bound the rate per user so
// a scripted client cannot flood the grading/placement pipeline.
const RATE_LIMIT_PER_WINDOW = 15;
const RATE_LIMIT_WINDOW_MS = 60_000;

/**
 * Re-read the attempt status after a store/finalize rejection. Two concurrent
 * submissions race: both read 'in_progress', the first finalizes, and the
 * second's RPC is refused ('Attempt not found or not in progress'). When the
 * attempt has actually completed, the retry must replay the success the
 * client is waiting for instead of surfacing a hard 500.
 */
async function isAttemptCompleted(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  attemptId: string
): Promise<boolean> {
  const { data } = await supabase
    .from('r1_assessment_attempts')
    .select('status')
    .eq('id', attemptId)
    .maybeSingle();
  return data?.status === 'completed';
}

/**
 * POST /api/r1/assessment/submit — grade + persist + place the learner.
 *
 * Server-authoritative submit (Parts 10-11, 26, 30-31):
 *  - grading happens against the canonical item bank in the database; the
 *    attempt's own question set (the five-item diagnostic form) is the
 *    authority for completion — exactly the five tiers must be answered;
 *  - every response is forced to attempts_count = 1 (first answer is
 *    authoritative — retries/brute-force are impossible);
 *  - client-reported response times are clamped (min 250ms, capped at the
 *    item's time budget — the client can never shrink its own timing);
 *  - self-reported confidence is clamped to the 1..5 scale;
 *  - a `timed_out` response (spec §3.8-3.11) is a final answer: forced to the
 *    item's full time budget, incorrect, answer null;
 *  - IMPOSSIBLE (free-text) items are NEVER auto-graded: `is_correct` is null
 *    and the response enters the teacher/admin review queue (spec Parts 7, 24);
 *  - duplicate question ids within one request → 409; unknown question ids →
 *    400 (must match the attempt's item bank);
 *  - RESUBMISSION IS IDEMPOTENT (spec §12.6): a retry after a network failure
 *    skips responses that are already persisted instead of failing, so a
 *    partially-persisted attempt can still finalize. Only an already-completed
 *    attempt short-circuits (returns the same success the client missed);
 *  - the pipeline finalizes ONLY when every item of the attempt's form has
 *    been answered; otherwise `{ ok: true, complete: false, remaining }`.
 */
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
    const supabase = createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const limited = await rateLimit({
      request: req,
      namespace: 'assessment-submit',
      limit: RATE_LIMIT_PER_WINDOW,
      windowMs: RATE_LIMIT_WINDOW_MS,
      userId: user.id,
    });
    if (limited.response) return limited.response;

    const body = await req.json().catch(() => ({}));
    const attemptId = String(body.attempt_id || '');
    const rawAnswers = Array.isArray(body.answers) ? body.answers : [];
    if (!attemptId) return NextResponse.json({ error: 'Missing attempt_id' }, { status: 400 });
    if (rawAnswers.length > MAX_ANSWERS) {
      return NextResponse.json({ error: `Too many answers (max ${MAX_ANSWERS})` }, { status: 400 });
    }

    const { data: attempt, error: attemptError } = await supabase
      .from('r1_assessment_attempts')
      .select('id, user_id, domain_id, status, question_ids')
      .eq('id', attemptId)
      .maybeSingle();
    if (attemptError || !attempt) {
      return NextResponse.json({ error: 'Assessment attempt not found' }, { status: 404 });
    }
    if (attempt.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    // Idempotent retry after a completed finalize (spec §12.6): the client
    // missed the success response, so replay it instead of failing.
    if (attempt.status === 'completed') {
      return NextResponse.json({ ok: true, complete: true });
    }

    const domain = await fetchDomainById(attempt.domain_id);
    if (!domain) return NextResponse.json({ error: 'Domain not found' }, { status: 404 });

    const questions = await fetchAttemptQuestions(attempt);

    // Finalize-only retry: an empty answers array means every answer was
    // already persisted by an earlier request (a network failure swallowed the
    // final response, or a refresh resumed an attempt with zero remaining
    // questions). Skip grading/store and jump straight to the completion check.
    if (rawAnswers.length > 0) {
      // Grading happens EXCLUSIVELY inside the SECURITY DEFINER
      // `r1_store_responses` / `r1_finalize_attempt` RPCs: the answer key never
      // leaves the database and `r1_grade_responses` is no longer directly
      // executable by learners (so the per-question verdict cannot be probed as
      // an oracle before answering). The local `responses[].is_correct` below is
      // only client-shaped bookkeeping — it is NOT sent to the database; the RPC
      // re-grades every answer against the canonical item bank.
      const { responses, unknownIds } = buildServerResponses(questions, rawAnswers);
      if (unknownIds.length > 0) {
        return NextResponse.json(
          { error: `Unknown question ids: ${unknownIds.join(', ')}` },
          { status: 400 }
        );
      }
      if (responses.length === 0) {
        return NextResponse.json({ error: 'None of the submitted answers matched the item bank' }, { status: 400 });
      }

      // First answer is authoritative — reject duplicate question ids WITHIN the
      // request (cross-request duplicates are skipped, not rejected).
      const seen = new Set<string>();
      for (const r of responses) {
        if (seen.has(r.question_id)) {
          return NextResponse.json(
            { error: `Duplicate answer for question ${r.question_id}` },
            { status: 409 }
          );
        }
        seen.add(r.question_id);
      }
      // Persist through the SECURITY DEFINER `r1_store_responses` RPC: the
      // grade is recomputed inside against the canonical answer key (the DB
      // rows are never trusted), human-review items stay ungraded ('pending'),
      // and first answer is authoritative (UNIQUE attempt_id+question_id,
      // ON CONFLICT DO NOTHING). Resubmission after a partial persist simply
      // skips already-persisted questions.
      const { error: storeError } = await supabase.rpc('r1_store_responses', {
        p_attempt_id: attemptId,
        p_answers: responses.map((r) => ({
          question_id: r.question_id,
          answer: r.answer,
          response_time_ms: r.response_time_ms,
          attempts_count: r.attempts_count,
          confidence: r.confidence,
          timed_out: r.timed_out,
        })),
      });
      if (storeError) {
        if (storeError.code === 'PGRST202' || storeError.code === 'PGRST205') {
          return NextResponse.json(
            { error: 'R1 engine not applied yet (migration pending).' },
            { status: 503 }
          );
        }
        // Duplicate-submission race (spec §12.6): another request already
        // stored these answers and finalized while this request was in flight.
        // The store RPC refuses ('Attempt not found or not in progress'), so
        // re-read the attempt: if it completed, replay the success the client
        // is still waiting for — never a hard 500 "Failed to store responses".
        if (
          shouldReplayCompletedAttempt(
            storeError.code,
            (await isAttemptCompleted(supabase, attemptId)) ? 'completed' : undefined
          )
        ) {
          return NextResponse.json({ ok: true, complete: true });
        }
        console.error('[api] r1/assessment store failed', storeError);
        return NextResponse.json({ error: 'Failed to store responses' }, { status: 500 });
      }
    }

    // Finalize only when the whole five-item form is answered.
    const { count } = await supabase
      .from('r1_assessment_responses')
      .select('id', { count: 'exact', head: true })
      .eq('attempt_id', attemptId);
    const answered = count ?? 0;
    if (answered < questions.length) {
      return NextResponse.json({
        ok: true,
        complete: false,
        remaining: questions.length - answered,
      });
    }

    // Score against the FULL set of persisted responses (a resubmit must not
    // lose the evidence that was persisted by an earlier request).
    const { data: allResponses, error: allError } = await supabase
      .from('r1_assessment_responses')
      .select('question_id, user_answer, is_correct, response_time_ms, attempts_count, confidence')
      .eq('attempt_id', attemptId);
    if (allError) {
      console.error('[api] r1/assessment responses read failed', allError);
      return NextResponse.json({ error: 'Failed to load responses' }, { status: 500 });
    }
    const fullResponses = (allResponses ?? []).map((r) => ({
      question_id: r.question_id,
      answer: r.user_answer,
      is_correct: r.is_correct as boolean | null,
      response_time_ms: r.response_time_ms ?? 0,
      attempts_count: r.attempts_count,
      confidence: r.confidence ?? 3,
    }));

    // Deterministic display payload (diagnostics / strategy / path rows) is
    // computed in TS; the placement (stage/level/mastery) is RE-DERIVED and
    // persisted inside the SECURITY DEFINER `r1_finalize_attempt` RPC from
    // the server-graded responses — payload values never move academic state.
    const built = await buildFinalizePayload(domain, questions, fullResponses);
    if (!built.ok || !built.payload) {
      return NextResponse.json({ error: built.error ?? 'Failed to finalize assessment' }, { status: 500 });
    }
    const { data: finalized, error: finalizeError } = await supabase.rpc('r1_finalize_attempt', {
      p_attempt_id: attemptId,
      p_payload: built.payload,
    });
    if (finalizeError) {
      if (finalizeError.code === 'PGRST202' || finalizeError.code === 'PGRST205') {
        return NextResponse.json(
          { error: 'R1 engine not applied yet (migration pending).' },
          { status: 503 }
        );
      }
      // Duplicate-submission race (spec §12.6): the other request already
      // finalized this attempt while this request was in flight. Replay the
      // success instead of failing with "Failed to finalize assessment".
      if (
        shouldReplayCompletedAttempt(
          finalizeError.code,
          (await isAttemptCompleted(supabase, attemptId)) ? 'completed' : undefined
        )
      ) {
        return NextResponse.json({ ok: true, complete: true });
      }
      console.error('[api] r1/assessment finalize failed', finalizeError);
      return NextResponse.json({ error: 'Failed to finalize assessment' }, { status: 500 });
    }
    const finalRow = Array.isArray(finalized) ? finalized[0] : finalized;
    const placement = finalRow
      ? {
          stage_number: Number(finalRow.stage_number ?? 0),
          level_number: Number(finalRow.level_number ?? 0),
          mastery_pct: Number(finalRow.mastery_pct ?? 0),
        }
      : null;

    // Deterministic diagnostic-completion XP (idempotent per attempt source).
    // Guarded: pre-migration the RPC does not exist (PGRST202) and nothing
    // breaks — the diagnostic pipeline stays the same as before.
    let xp: { new_xp: number; new_level: number; leveled_up: boolean } | null = null;
    const { data: xpResult, error: xpError } = await supabase.rpc('award_xp', {
      p_source_type: 'diagnostic_completion',
      p_amount: PROGRESSION_CONFIG.xp.diagnostic_completion,
      p_source_id: attemptId,
      p_description: 'Diagnostic assessment completed',
      p_metadata: {
        stage_number: placement?.stage_number ?? 0,
        level_number: placement?.level_number ?? 0,
        mastery_pct: placement?.mastery_pct ?? 0,
      },
    });
    if (!xpError && Array.isArray(xpResult) && xpResult[0]) {
      xp = {
        new_xp: Number(xpResult[0].new_xp ?? 0),
        new_level: Number(xpResult[0].new_level ?? 1),
        leveled_up: xpResult[0].leveled_up === true,
      };
    }

    return NextResponse.json({ ok: true, complete: true, xp });
  } catch (err) {
    return apiError(err, 'Failed to submit assessment');
  }
}