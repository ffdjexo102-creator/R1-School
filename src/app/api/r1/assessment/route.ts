import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { stripQuestionForClient } from '@/lib/r1/assessment/integrity';
import { selectDiagnosticForm } from '@/lib/r1/assessment/form';
import { coverageIsAvailable, computeDomainCoverage } from '@/lib/r1/domains/coverage';
import { fetchAttemptQuestions, fetchDomainById, fetchDomainQuestions, r1TablesAvailable } from '@/lib/r1/engine';
import { apiError } from '@/lib/api-error';

export const runtime = 'nodejs';

/**
 * POST /api/r1/assessment — create or resume a server-owned attempt
 * (spec §12.8: refreshing during an active assessment must recover the
 * persisted attempt rather than silently create a new one).
 *
 * The diagnostic is the canonical FIVE-question form (spec Part 5): one
 * question per tier — EASY, STABLE, MEDIUM, HARD — plus a stretch item. The
 * IMPOSSIBLE (difficulty 5) tier never appears in the Welcome Experience.
 * The selected question ids are persisted on the attempt so refresh/resume
 * and submit always use the same form.
 *
 * Integrity rules:
 *  - the domain must have a real, active question bank (coverage is computed
 *    from actual records; unseeded domains → 422, never a fake diagnostic);
 *  - an existing in_progress attempt for the same user+domain is RESUMED:
 *    its attempt id and the still-unanswered questions are returned;
 *  - the client never receives correct_answer/rubric/explanation.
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

    const body = await req.json().catch(() => ({}));
    const domainId = String(body.domain_id || '');
    const domain = await fetchDomainById(domainId);
    if (!domain) return NextResponse.json({ error: 'Domain not found' }, { status: 404 });

    const coverage = await computeDomainCoverage(supabase, domainId);
    if (!coverageIsAvailable(coverage)) {
      return NextResponse.json(
        { error: `The ${domain.name} diagnostic is not available yet.`, coverage },
        { status: 422 }
      );
    }

    const bank = await fetchDomainQuestions(domainId);
    // The Welcome Experience ladder is bounded by the learner's declared
    // stage window: never a difficulty-5 (IMPOSSIBLE) item, never content
    // far beyond the declared stage (default: stages 1-2).
    const { data: profileRow } = await supabase
      .from('profiles')
      .select('declared_stage')
      .eq('id', user.id)
      .maybeSingle();
    const form = selectDiagnosticForm(bank, {
      declaredStage:
        typeof profileRow?.declared_stage === 'number' ? profileRow.declared_stage : null,
    });
    if (form.length === 0) {
      return NextResponse.json(
        { error: `The ${domain.name} diagnostic has no active questions.`, coverage },
        { status: 422 }
      );
    }
    const formIds = form.map((q) => q.id);

    // Resume a persisted in-progress attempt if one exists (refresh-safe).
    const { data: existingAttempt, error: resumeError } = await supabase
      .from('r1_assessment_attempts')
      .select('*')
      .eq('user_id', user.id)
      .eq('domain_id', domainId)
      .eq('status', 'in_progress')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (resumeError) {
      console.error('[api] r1/assessment resume failed', resumeError);
      return NextResponse.json({ error: 'Failed to resume assessment' }, { status: 500 });
    }

    if (existingAttempt) {
      // Pre-0002 legacy attempts have no persisted form (question_ids). Their
      // question_ids can no longer be backfilled (writes on the attempt are
      // server-side only), so the learner starts a fresh attempt; the orphan
      // stays in_progress forever and the latest-attempt resume below always
      // wins.
      if (!Array.isArray(existingAttempt.question_ids) || existingAttempt.question_ids.length === 0) {
        return NextResponse.json(
          { error: 'This attempt has no persisted form. Please start a new assessment.' },
          { status: 422 }
        );
      }
      const { data: answered } = await supabase
        .from('r1_assessment_responses')
        .select('question_id')
        .eq('attempt_id', existingAttempt.id);
      const answeredIds = new Set((answered ?? []).map((r) => r.question_id));
      // Resume uses the ATTEMPT's persisted question set (never a freshly
      // recomputed form): refresh/resume always returns the same questions,
      // even if the bank or declared stage changed since the attempt began.
      const attemptQuestions = await fetchAttemptQuestions(existingAttempt);
      const remaining = attemptQuestions
        .filter((q) => !answeredIds.has(q.id))
        .map(stripQuestionForClient);
      return NextResponse.json({ attempt: existingAttempt, questions: remaining });
    }

    // Create the attempt server-side (SECURITY DEFINER): the RPC binds the
    // user to the persisted form and stores the question_ids.
    const { data: attemptId, error: startError } = await supabase.rpc('r1_start_attempt', {
      p_domain_id: domainId,
      p_question_ids: formIds,
    });
    if (startError) {
      if (startError.code === 'PGRST202' || startError.code === 'PGRST205') {
        return NextResponse.json(
          { error: 'R1 engine not applied yet (migration pending).' },
          { status: 503 }
        );
      }
      console.error('[api] r1/assessment start failed', startError);
      return NextResponse.json(
        { error: 'Failed to start assessment' },
        { status: 500 }
      );
    }
    const attempt = { id: attemptId, domain_id: domainId, status: 'in_progress', question_ids: formIds };

    return NextResponse.json({ attempt, questions: form.map(stripQuestionForClient) });
  } catch (err) {
    return apiError(err, 'Failed to start assessment');
  }
}