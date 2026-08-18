import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { apiError } from '@/lib/api-error';
import { requireWelcomeCompleted } from '@/lib/r1/guard-server';
import { r1TablesAvailable } from '@/lib/r1/engine';
import { cycleKey, nextMilestone, type CycleType } from '@/lib/progression';
import {
  fetchAssessmentStatuses,
  fetchCyclePassCounts,
  fetchLatestYearly,
  fetchPathState,
  fetchPlacement,
  fetchPlacementDomain,
  fetchPrerequisiteMastery,
  fetchProjectScores,
} from '@/lib/progression/db';
import { projectEvidenceFromScores } from '@/lib/progression/xp';
import { buildProgressionDecision } from '@/lib/progression/engine';
import { getDomainPrerequisites } from '@/lib/r1/domains/registry';

export const runtime = 'nodejs';

/**
 * GET /api/r1/progression — the unified progression snapshot.
 *
 * Learner view (default): own snapshot. Teacher/admin view (?userId=...):
 * any learner's snapshot — RLS on the tables permits staff reads; XP totals
 * come from profiles (own-row policy protects learners from each other).
 *
 * The snapshot separates the three "levels" a user might confuse:
 *  - academic stage/level  (r1_learner_placements — the learning path)
 *  - XP level              (profiles.current_level — gamification only)
 *  - declared stage        (profiles.declared_stage — self-declared intent)
 */
export async function GET(req: NextRequest) {
  try {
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

    const targetId = req.nextUrl.searchParams.get('userId') ?? user.id;
    if (targetId !== user.id) {
      let staff = false;
      try {
        const { data } = await supabase.rpc('is_teacher');
        staff = data === true;
      } catch {
        staff = false;
      }
      if (!staff) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('id, display_name, xp_total, current_level')
      .eq('id', targetId)
      .maybeSingle();
    if (!profile) return NextResponse.json({ error: 'Profile not found' }, { status: 404 });

    // declared_stage columns arrive with migration 0002 — read them guarded
    // so the snapshot still serves pre-migration (declared = null).
    let declaredStage: number | null = null;
    let declaredStageAt: string | null = null;
    try {
      const { data: declared } = await supabase
        .from('profiles')
        .select('declared_stage, declared_stage_at')
        .eq('id', targetId)
        .maybeSingle();
      if (declared) {
        declaredStage = declared.declared_stage ?? null;
        declaredStageAt = declared.declared_stage_at ?? null;
      }
    } catch {
      declaredStage = null;
      declaredStageAt = null;
    }

    const domainId = await fetchPlacementDomain(supabase, targetId);
    const domain = domainId
      ? await supabase.from('r1_domains').select('id, name, slug, config').eq('id', domainId).maybeSingle().then((r) => r.data ?? null)
      : null;

    const placement = domain ? await fetchPlacement(supabase, targetId, domain.id) : null;
    const pathState = domain ? await fetchPathState(supabase, targetId, domain.id) : null;
    const statuses = domain ? await fetchAssessmentStatuses(supabase, targetId, domain.id) : [];
    const [weeklyPasses, monthlyPasses, yearly, projectScores, prerequisitesMastered] = await Promise.all([
      domain ? fetchCyclePassCounts(supabase, targetId, domain.id, 'weekly') : Promise.resolve(0),
      domain ? fetchCyclePassCounts(supabase, targetId, domain.id, 'monthly') : Promise.resolve(0),
      domain ? fetchLatestYearly(supabase, targetId, domain.id) : Promise.resolve(null),
      fetchProjectScores(supabase, targetId),
      domain
        ? fetchPrerequisiteMastery(
            supabase,
            targetId,
            domain.id,
            getDomainPrerequisites(domain.slug)[domain.slug] ?? []
          )
        : Promise.resolve(true),
    ]);

    let milestone = 'Complete your diagnostic to get a placement';
    let nextDecision: string | null = null;
    if (placement) {
      const input = {
        domainId: domain?.id ?? '',
        stageNumber: placement.stage_number,
        levelNumber: placement.level_number,
        levelsPerStage: 4,
        masteryPct: placement.mastery_pct,
        assessmentPct: 0,
        cycleType: 'weekly' as CycleType,
        weeklyPasses,
        monthlyPasses,
        yearlyPassed: yearly?.passed ?? false,
        yearlyScore: yearly?.score ?? null,
        projectEvidence: projectEvidenceFromScores(projectScores),
        prerequisitesMastered,
        xpTotal: Number(profile.xp_total ?? 0),
        atStageCap: placement.level_number >= 4,
      };
      milestone = nextMilestone(input);
      nextDecision = buildProgressionDecision(input).decision;
    }

    let decisions: unknown[] = [];
    let timeline: unknown[] = [];
    try {
      const { data: d } = await supabase
        .from('r1_progression_decisions')
        .select('*')
        .eq('user_id', targetId)
        .order('created_at', { ascending: false })
        .limit(10);
      decisions = d ?? [];
    } catch {
      decisions = [];
    }
    try {
      const { data: t } = await supabase
        .from('r1_progression_timeline')
        .select('*')
        .eq('user_id', targetId)
        .order('created_at', { ascending: false })
        .limit(20);
      timeline = t ?? [];
    } catch {
      timeline = [];
    }

    return NextResponse.json({
      ok: true,
      learner: {
        id: profile.id,
        full_name: profile.display_name ?? null,
      },
      stages: {
        declared_stage: declaredStage,
        declared_stage_at: declaredStageAt,
        academic: placement
          ? { stage_number: placement.stage_number, level_number: placement.level_number, mastery_pct: placement.mastery_pct }
          : null,
      },
      xp: {
        xp_total: Number(profile.xp_total ?? 0),
        xp_level: Number(profile.current_level ?? 1),
        note: 'XP level is engagement/gamification — it never drives academic advancement',
      },
      domain: domain
        ? { id: domain.id, name: domain.name, slug: domain.slug }
        : null,
      learning_path: pathState
        ? {
            due_reviews: pathState.dueSkillCodes.length,
            weak_skills: pathState.weakSkillCodes.length,
          }
        : null,
      assessments: {
        statuses: statuses.map((s) => ({
          cycle_type: s.cycle_type,
          cycle_key: s.cycle_key,
          current_key: cycleKey(s.cycle_type),
          status: s.status,
          score: s.score,
          passed: s.passed,
          completed_at: s.completed_at,
        })),
        weekly_passes_30d: weeklyPasses,
        monthly_passes_30d: monthlyPasses,
        yearly: yearly,
      },
      next_milestone: milestone,
      next_decision: nextDecision,
      decisions: decisions ?? [],
      timeline: timeline ?? [],
    });
  } catch (err) {
    return apiError(err, 'Failed to load progression');
  }
}