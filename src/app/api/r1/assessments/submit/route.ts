import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { requireWelcomeCompleted } from '@/lib/r1/guard-server';
import { buildServerResponses } from '@/lib/r1/assessment/integrity';
import {
  buildFinalizePayload,
  fetchAttemptQuestions,
  fetchDomainById,
  r1TablesAvailable,
} from '@/lib/r1/engine';
import { masteryLevelAfterObservation } from '@/lib/r1/adaptation';
import { getDomainPrerequisites } from '@/lib/r1/domains/registry';
import {
  buildProgressionDecision,
  cycleKey,
  nextMilestone,
  scoreAssessment,
  type CycleType,
} from '@/lib/progression';
import {
  fetchCyclePassCounts,
  fetchLatestYearly,
  fetchPlacement,
  fetchPrerequisiteMastery,
  fetchProjectScores,
} from '@/lib/progression/db';
import { projectEvidenceFromScores, xpForAction } from '@/lib/progression/xp';
import { dispatchServerNotification } from '@/lib/notifications/server-push';
import { apiError } from '@/lib/api-error';

export const runtime = 'nodejs';

const MAX_ANSWERS = 200;

/**
 * POST /api/r1/assessments/submit — grade + persist + progress the learner.
 *
 * The assessment-cycle twin of the diagnostic submit: grading happens
 * against the canonical item bank through SECURITY DEFINER RPCs
 * (`r1_grade_responses` for validation, `r1_store_responses` for
 * persistence — grades are recomputed inside against the answer key),
 * every response is forced to attempts_count = 1, duplicate/unknown
 * question ids are rejected, resubmission is idempotent, and the attempt
 * finalizes ONLY when every question is answered.
 *
 * Progression (all server-side, deterministic — academic values are
 * RE-DERIVED inside the RPCs, never taken from client claims):
 *  1. store the graded responses (r1_store_responses);
 *  2. finalize the attempt (r1_finalize_attempt — placement re-derived);
 *  3. score the assessment (auto-graded items only, cycle pass mark);
 *  4. award the deterministic XP via the idempotent award_xp RPC;
 *  5. record the cycle + progression ledger + timeline inside
 *     `r1_record_cycle_result`, which re-derives score/passed/mastery from
 *     the graded responses and validates the decision against the
 *     deterministic engine invariants before moving the placement.
 */
export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    if (!(await r1TablesAvailable())) {
      return NextResponse.json({ error: 'R1 engine not configured yet.' }, { status: 503 });
    }
    const welcome = await requireWelcomeCompleted();
    if (!welcome.ok) return welcome.response;
    const supabase = createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const attemptId = String(body.attempt_id || '');
    const rawAnswers = Array.isArray(body.answers) ? body.answers : [];
    if (!attemptId) return NextResponse.json({ error: 'Missing attempt_id' }, { status: 400 });
    if (rawAnswers.length === 0) return NextResponse.json({ error: 'No answers submitted' }, { status: 400 });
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

    // The cycle record links the attempt to its type + pass mark.
    const { data: cycle } = await supabase
      .from('r1_learner_assessments')
      .select('id, cycle_type, cycle_key, status, score, passed, results')
      .eq('attempt_id', attemptId)
      .maybeSingle();

    // Idempotent replay of a completed cycle (client missed the response).
    if (cycle?.status === 'completed') {
      return NextResponse.json({
        ok: true,
        complete: true,
        result: cycle?.results ?? { replay: true },
      });
    }
    if (!cycle) {
      return NextResponse.json({ error: 'No assessment cycle for this attempt' }, { status: 404 });
    }
    const cycleType = cycle.cycle_type as CycleType;

    const domain = await fetchDomainById(attempt.domain_id);
    if (!domain) return NextResponse.json({ error: 'Domain not found' }, { status: 404 });

    const questions = await fetchAttemptQuestions(attempt);

    // A retry after the attempt was finalized but the cycle record failed
    // (or the response was lost) skips the store/finalize steps — the graded
    // evidence is already persisted — and proceeds straight to the cycle
    // record. Everything below is idempotent.
    const attemptFinalized = attempt.status === 'completed';

    if (!attemptFinalized) {
      // Grading happens EXCLUSIVELY inside the SECURITY DEFINER
      // `r1_store_responses` / `r1_finalize_attempt` RPCs (the answer key
      // never leaves the database; `r1_grade_responses` is no longer directly
      // executable, so verdicts cannot be probed as an oracle).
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
      // rows are never trusted), human-review items stay ungraded
      // ('pending'), and first answer is authoritative (UNIQUE
      // attempt_id+question_id, ON CONFLICT DO NOTHING).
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
            { error: 'Progression engine not applied yet (migration pending).' },
            { status: 503 }
          );
        }
        console.error('[api] r1/assessments store failed', storeError);
        return NextResponse.json({ error: 'Failed to store responses' }, { status: 500 });
      }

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

      // Deterministic display payload (diagnostics / strategy / path rows)
      // is computed in TS; the placement (stage/level/mastery) is RE-DERIVED
      // and persisted inside the SECURITY DEFINER `r1_finalize_attempt` RPC
      // from the server-graded responses — payload values never move
      // academic state.
      const { data: allResponses } = await supabase
        .from('r1_assessment_responses')
        .select('question_id, user_answer, is_correct, response_time_ms, attempts_count, confidence')
        .eq('attempt_id', attemptId);
      const fullResponses = (allResponses ?? []).map((r) => ({
        question_id: r.question_id,
        answer: r.user_answer,
        is_correct: r.is_correct as boolean | null,
        response_time_ms: r.response_time_ms ?? 0,
        attempts_count: r.attempts_count,
        confidence: r.confidence ?? 3,
      }));

      const built = await buildFinalizePayload(domain, questions, fullResponses);
      if (!built.ok || !built.payload) {
        return NextResponse.json({ error: built.error ?? 'Failed to finalize assessment' }, { status: 500 });
      }
      const { error: finalizeError } = await supabase.rpc('r1_finalize_attempt', {
        p_attempt_id: attemptId,
        p_payload: built.payload,
      });
      if (finalizeError) {
        if (finalizeError.code === 'PGRST202' || finalizeError.code === 'PGRST205') {
          return NextResponse.json(
            { error: 'Progression engine not applied yet (migration pending).' },
            { status: 503 }
          );
        }
        console.error('[api] r1/assessments finalize failed', finalizeError);
        return NextResponse.json({ error: 'Failed to finalize assessment' }, { status: 500 });
      }
    }

    // ---- Progression: score, mastery observation, unified decision ----
    const { data: allResponses } = await supabase
      .from('r1_assessment_responses')
      .select('question_id, user_answer, is_correct, response_time_ms, attempts_count, confidence')
      .eq('attempt_id', attemptId);
    const fullResponses = (allResponses ?? []).map((r) => ({
      question_id: r.question_id,
      answer: r.user_answer,
      is_correct: r.is_correct as boolean | null,
      response_time_ms: r.response_time_ms ?? 0,
      attempts_count: r.attempts_count,
      confidence: r.confidence ?? 3,
    }));

    const passMark: number = cycleType === 'yearly' ? 75 : 70;
    const score = scoreAssessment(questions, fullResponses, passMark);

    const existingPlacement = await fetchPlacement(supabase, user.id, domain.id);
    const prev = existingPlacement ?? { stage_number: 1, level_number: 1, mastery_pct: 0 };
    const masteryObservation = Math.round(
      masteryLevelAfterObservation(prev.mastery_pct, score.pct, 4).mastery_pct
    );

    const [weeklyPasses, monthlyPasses, yearly, projectScores, prerequisitesMastered] =
      await Promise.all([
        fetchCyclePassCounts(supabase, user.id, domain.id, 'weekly'),
        fetchCyclePassCounts(supabase, user.id, domain.id, 'monthly'),
        fetchLatestYearly(supabase, user.id, domain.id),
        fetchProjectScores(supabase, user.id),
        fetchPrerequisiteMastery(
          supabase,
          user.id,
          domain.id,
          getDomainPrerequisites(domain.slug)[domain.slug] ?? []
        ),
      ]);

    const input = {
      domainId: domain.id,
      stageNumber: prev.stage_number,
      levelNumber: prev.level_number,
      levelsPerStage: 4,
      masteryPct: prev.mastery_pct,
      assessmentPct: score.pct,
      cycleType,
      weeklyPasses,
      monthlyPasses,
      yearlyPassed: yearly?.passed ?? false,
      yearlyScore: yearly?.score ?? null,
      projectEvidence: projectEvidenceFromScores(projectScores),
      prerequisitesMastered,
      xpTotal: 0,
      atStageCap: prev.level_number >= 4,
    };
    const decision = buildProgressionDecision(input);

    const progressionPayload = {
      decision: decision.decision,
      from_stage: decision.fromStage,
      from_level: decision.fromLevel,
      to_stage: decision.toStage,
      to_level: decision.toLevel,
      reasons: decision.reasons,
      mastery: masteryObservation,
      milestone: nextMilestone(input),
    };

    // Deterministic XP (idempotent per assessment source). Awarded BEFORE
    // the cycle record so the xp_awarded timeline event is written by the
    // same RPC that closes the cycle; award_xp's per-source idempotency
    // makes a later rejection safe to retry.
    const xpSource = cycleType === 'weekly' ? 'weekly_assessment' : cycleType === 'monthly' ? 'monthly_assessment' : 'yearly_assessment';
    let xpAwarded: number | null = null;
    const { data: xpResult, error: xpError } = await supabase.rpc('award_xp', {
      p_source_type: xpSource,
      p_amount: xpForAction(xpSource),
      p_source_id: cycle.id,
      p_description: `${cycleType} assessment (${cycle.cycle_key})`,
      p_metadata: { score: score.pct, passed: score.passed },
    });
    if (!xpError && Array.isArray(xpResult) && xpResult[0]) {
      xpAwarded = Number(xpResult[0].new_xp ?? 0);
    }

    // Complete the cycle + write the progression ledger + timeline INSIDE
    // the SECURITY DEFINER `r1_record_cycle_result` RPC. The score/pass
    // verdict and the placement movement are RE-DERIVED there from the
    // graded responses and validated against the deterministic engine
    // invariants — a forged/unsatisfied decision raises 22023 → 409 and the
    // cycle stays 'open' for a corrected retry.
    const timeline: { event_type: string; source_id: string; payload: Record<string, unknown> }[] = [
      {
        event_type: 'assessment_completed',
        source_id: cycle.id,
        payload: { cycle_type: cycleType, cycle_key: cycle.cycle_key, score: score.pct, passed: score.passed },
      },
    ];
    if (decision.decision === 'level_up' || decision.decision === 'stage_up') {
      timeline.push({
        event_type: decision.decision,
        source_id: cycle.id,
        payload: { from_level: decision.fromLevel, to_level: decision.toLevel, to_stage: decision.toStage },
      });
    }
    if (xpAwarded != null) {
      timeline.push({
        event_type: 'xp_awarded',
        source_id: cycle.id,
        payload: { amount: xpForAction(xpSource), source: cycleType },
      });
    }

    const { data: cycleResult, error: cycleError } = await supabase.rpc('r1_record_cycle_result', {
      p_cycle_id: cycle.id,
      p_payload: {
        decision: decision.decision,
        evidence: decision.evidence,
        reasons: decision.reasons,
        progression: progressionPayload,
        timeline,
      },
    });
    if (cycleError) {
      if (cycleError.code === '22023') {
        console.error('[api] r1/assessments cycle result rejected', cycleError);
        return NextResponse.json({ error: 'Cycle result rejected.' }, { status: 409 });
      }
      if (cycleError.code === 'PGRST202' || cycleError.code === 'PGRST205') {
        return NextResponse.json(
          { error: 'Progression engine not applied yet (migration pending).' },
          { status: 503 }
        );
      }
      console.error('[api] r1/assessments cycle result failed', cycleError);
      return NextResponse.json({ error: 'Failed to record cycle result' }, { status: 500 });
    }
    const cycleRow = Array.isArray(cycleResult) ? cycleResult[0] : cycleResult;
    const finalScore = cycleRow ? Number(cycleRow.pct ?? score.pct) : score.pct;
    const finalPassed = cycleRow ? cycleRow.passed === true : score.passed;
    const domainLabel = domain.name || domain.slug || 'Assessment';

    void dispatchServerNotification({
      userId: user.id,
      title: finalPassed ? `${domainLabel} assessment passed` : `${domainLabel} assessment completed`,
      body: `Score: ${Math.round(finalScore)}% (${score.correct}/${score.total})${xpAwarded != null ? ` \u00b7 ${xpAwarded} total XP` : ''}`,
      type: 'assessment',
      data: {
        assessment_id: cycle.id,
        score: finalScore,
        passed: finalPassed,
      },
    }).catch(() => undefined);

    return NextResponse.json({
      ok: true,
      complete: true,
      result: {
        score: finalScore,
        correct: score.correct,
        total: score.total,
        passed: finalPassed,
        decision: decision.decision,
        from_level: decision.fromLevel,
        to_level: decision.toLevel,
        to_stage: decision.toStage,
        reasons: decision.reasons,
        mastery: cycleRow ? Number(cycleRow.mastery_pct ?? masteryObservation) : masteryObservation,
        milestone: progressionPayload.milestone,
        xp_awarded: xpAwarded,
      },
    });
  } catch (err) {
    return apiError(err, 'Failed to submit assessment');
  }
}
