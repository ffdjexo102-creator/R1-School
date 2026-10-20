import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { getVerifiedUser } from '@/lib/auth/rbac';
import { requireWelcomeCompleted } from '@/lib/r1/guard-server';
import {
  fetchDomainById,
  fetchDomainQuestions,
  r1TablesAvailable,
} from '@/lib/r1/engine';
import { stripQuestionForClient } from '@/lib/r1/assessment/integrity';
import { buildAssessmentPlan, cycleKey, type CycleType } from '@/lib/progression';
import {
  fetchAssessmentStatuses,
  fetchPathState,
  fetchPlacement,
  fetchPlacementDomain,
  resolveAssessmentDomain,
} from '@/lib/progression/db';
import { rateLimit } from '@/lib/rate-limit';
import { apiError } from '@/lib/api-error';

export const runtime = 'nodejs';

const CYCLE_TYPES: readonly CycleType[] = ['weekly', 'monthly', 'yearly'];

// Bound cycle-start (attempt creation) so a scripted client cannot spawn
// unbounded in_progress attempts / cycles for a user.
const RATE_LIMIT_PER_WINDOW = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;

function isCycleType(v: unknown): v is CycleType {
  return typeof v === 'string' && (CYCLE_TYPES as readonly string[]).includes(v);
}

/**
 * GET /api/r1/assessments — the learner's assessment-cycle statuses.
 * POST /api/r1/assessments — start (or resume) today's cycle assessment.
 *
 * Cycle integrity:
 *  - one attempt per (user, domain, cycle_type, cycle_key) — a completed
 *    cycle cannot be retaken;
 *  - questions are selected deterministically from the ACTIVE item bank,
 *    prioritising due reviews (spacing policy) and weak skills;
 *  - the attempt is persisted (r1_assessment_attempts) so grading happens
 *    server-side against the canonical bank;
 *  - the client receives only stripped questions (no answer keys).
 */
export async function GET(req: NextRequest) {
  try {
    if (!(await r1TablesAvailable())) {
      return NextResponse.json({ error: 'R1 engine not configured yet.' }, { status: 503 });
    }
    const welcome = await requireWelcomeCompleted();
    if (!welcome.ok) return welcome.response;
    const supabase = createServerSupabaseClient();
    const { user, unreachable } = await getVerifiedUser(supabase);
    if (unreachable) {
      return NextResponse.json({ error: 'Service temporarily unavailable — please retry' }, { status: 503 });
    }
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const domainId = req.nextUrl.searchParams.get('domain_id');
    // Shared GET/POST policy — see resolveAssessmentDomain.
    const resolvedId = domainId ?? (await fetchPlacementDomain(supabase, user.id));
    const resolved = resolvedId ? await fetchDomainById(resolvedId) : null;
    const fallbackId = resolved ? null : await resolveAssessmentDomain(supabase, null);
    const domain = resolved ?? (fallbackId ? await fetchDomainById(fallbackId) : null);
    if (!domain) {
      return NextResponse.json({ error: 'No domain available' }, { status: 404 });
    }

    const statuses = await fetchAssessmentStatuses(supabase, user.id, domain.id);
    return NextResponse.json({
      ok: true,
      domain: { id: domain.id, name: domain.name, slug: domain.slug },
      cycles: statuses.map((c) => ({
        cycle_type: c.cycle_type,
        cycle_key: c.cycle_key,
        current_key: cycleKey(c.cycle_type),
        status: c.status,
        score: c.score,
        passed: c.passed,
        attempt_id: c.attempt_id,
        completed_at: c.completed_at,
      })),
    });
  } catch (err) {
    return apiError(err, 'Failed to load assessments');
  }
}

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
    const { user, unreachable } = await getVerifiedUser(supabase);
    if (unreachable) {
      return NextResponse.json({ error: 'Service temporarily unavailable — please retry' }, { status: 503 });
    }
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const limited = await rateLimit({
      request: req,
      namespace: 'r1-assessments-start',
      limit: RATE_LIMIT_PER_WINDOW,
      windowMs: RATE_LIMIT_WINDOW_MS,
      userId: user.id,
    });
    if (limited.response) return limited.response;

    const body = await req.json().catch(() => ({}));
    const cycleType = body.cycle_type as unknown;
    const domainId = typeof body.domain_id === 'string' && body.domain_id ? body.domain_id : null;
    if (!isCycleType(cycleType)) {
      return NextResponse.json({ error: 'Invalid cycle_type' }, { status: 400 });
    }

    // Domain resolution mirrors the GET list endpoint — see
    // resolveAssessmentDomain for the placement → first-domain policy.
    const resolvedId = domainId ?? (await fetchPlacementDomain(supabase, user.id));
    const resolved = resolvedId ? await fetchDomainById(resolvedId) : null;
    const fallbackId = resolved ? null : await resolveAssessmentDomain(supabase, null);
    const finalDomain = resolved ?? (fallbackId ? await fetchDomainById(fallbackId) : null);
    if (!finalDomain) {
      return NextResponse.json({ error: 'No domain found for this learner' }, { status: 404 });
    }

    const key = cycleKey(cycleType);
    const { error: probeError } = await supabase
      .from('r1_learner_assessments')
      .select('id')
      .limit(1);
    if (probeError && probeError.code === 'PGRST205') {
      return NextResponse.json(
        { error: 'Progression engine not applied yet (migration pending).' },
        { status: 503 }
      );
    }
    const { data: existing, error: existingError } = await supabase
      .from('r1_learner_assessments')
      .select('id, status, attempt_id')
      .eq('user_id', user.id)
      .eq('domain_id', finalDomain.id)
      .eq('cycle_type', cycleType)
      .eq('cycle_key', key)
      .maybeSingle();
    if (existingError && existingError.code === 'PGRST205') {
      return NextResponse.json(
        { error: 'Progression engine not applied yet (migration pending).' },
        { status: 503 }
      );
    }

    if (existing?.status === 'completed') {
      return NextResponse.json(
        { error: `This ${cycleType} assessment is already completed` },
        { status: 409 }
      );
    }
    if (existing?.attempt_id) {
      const questions = await fetchAttemptQuestionsById(supabase, String(existing.attempt_id));
      const { data: attempt } = await supabase
        .from('r1_assessment_attempts')
        .select('id')
        .eq('id', existing.attempt_id)
        .maybeSingle();
      return NextResponse.json({
        ok: true,
        resuming: true,
        assessment_id: existing.id,
        attempt_id: existing.attempt_id,
        cycle_type: cycleType,
        cycle_key: key,
        questions: (questions ?? []).map((q) => stripQuestionForClient(q as import('@/lib/r1/types').R1Question)),
        pass_mark: null,
      });
    }

    const [questions, placement, pathState] = await Promise.all([
      fetchDomainQuestions(finalDomain.id),
      fetchPlacement(supabase, user.id, finalDomain.id),
      fetchPathState(supabase, user.id, finalDomain.id),
    ]);
    if (questions.length === 0) {
      return NextResponse.json({ error: 'No questions available for this domain' }, { status: 404 });
    }

    const stage = placement?.stage_number ?? 1;
    const level = placement?.level_number ?? 1;
    const plan = buildAssessmentPlan(cycleType, questions, {
      stageNumber: stage,
      levelNumber: level,
      levelsPerStage: 4,
      dueSkillCodes: pathState.dueSkillCodes,
      weakSkillCodes: pathState.weakSkillCodes,
      recentSkillCodes: pathState.recentSkillCodes,
    });

    const { data: attemptId, error: attemptError } = await supabase.rpc('r1_start_attempt', {
      p_domain_id: finalDomain.id,
      p_question_ids: plan.questions.map((q) => q.id),
    });
    if (attemptError) {
      if (attemptError.code === 'PGRST202' || attemptError.code === 'PGRST205') {
        return NextResponse.json(
          { error: 'Progression engine not applied yet (migration pending).' },
          { status: 503 }
        );
      }
      console.error('[api] r1/assessments start_attempt failed', attemptError);
      return NextResponse.json(
        { error: 'Failed to create attempt' },
        { status: 500 }
      );
    }

    const { data: assessmentId, error: assessmentError } = await supabase.rpc('r1_start_cycle', {
      p_attempt_id: attemptId,
      p_cycle_type: cycleType,
      p_cycle_key: key,
    });
    if (assessmentError) {
      if (assessmentError.code === '23505') {
        return NextResponse.json(
          { error: `This ${cycleType} assessment is already completed` },
          { status: 409 }
        );
      }
      if (assessmentError.code === 'PGRST202' || assessmentError.code === 'PGRST205') {
        return NextResponse.json(
          { error: 'Progression engine not applied yet (migration pending).' },
          { status: 503 }
        );
      }
      console.error('[api] r1/assessments start_cycle failed', assessmentError);
      return NextResponse.json(
        { error: 'Failed to create assessment cycle' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      resuming: false,
      assessment_id: assessmentId,
      attempt_id: attemptId,
      cycle_type: cycleType,
      cycle_key: key,
      questions: plan.questions.map(stripQuestionForClient),
      pass_mark: plan.passMark,
      composition: plan.composition,
    });
  } catch (err) {
    return apiError(err, 'Failed to start assessment');
  }
}

async function fetchAttemptQuestionsById(
  supabase: SupabaseClient,
  attemptId: string
): Promise<unknown[] | null> {
  const { data } = await supabase
    .from('r1_assessment_attempts')
    .select('question_ids')
    .eq('id', attemptId)
    .maybeSingle();
  if (!data) return null;
  const ids = Array.isArray(data.question_ids) ? data.question_ids : [];
  if (ids.length === 0) return null;
  const { data: questions } = await supabase
    .from('r1_assessment_questions')
    .select('id, domain_id, stage_number, level_number, skill_code, difficulty, question_type, grading_mode, cognitive_target, prompt, options, scoring_metadata, is_active')
    .in('id', ids);
  return questions ?? null;
}