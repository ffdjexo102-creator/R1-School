import { createServerSupabaseClient } from '@/lib/supabase/server';
import { buildAiContext } from './context';
import { isDimension, type R1Dimension } from './dimensions';
import { getDomainPrerequisites } from './domains/registry';
import { computePlacement } from './placement';
import { toProfileRecord } from './profile';
import { buildFullStrategy } from './strategy/strategy-engine';
import { sufficientScores, scoreAttempt } from './assessment/scoring';
import { classifyLearner } from './profiles/profiles';
import { buildEvidencePath } from './path/path-generator';
import { overallMastery } from './scoring';
import type {
  R1Answer,
  R1Attempt,
  R1Diagnostics,
  R1Domain,
  R1Level,
  R1Me,
  R1Question,
  R1Response,
  R1Skill,
  R1Stage,
} from './types';

let tablesChecked = false;
let tablesAvailable = true;

/**
 * Engine rule versions recorded on every diagnostic (spec §8.7, §9.9, §11.13).
 * Bump the relevant component when its rules change; old diagnostics stay
 * comparable because they carry the version that produced them.
 */
export const R1_ENGINE_VERSIONS = {
  scoring: 'r1-scoring-v1',
  placement: 'r1-placement-v1',
  path: 'r1-path-v1',
  strategy: 'r1-strategy-v1',
} as const;

/**
 * Probes once per process whether the R1 tables exist (the migration may not
 * be applied to the live database yet — the app degrades gracefully).
 */
export async function r1TablesAvailable(): Promise<boolean> {
  if (tablesChecked) return tablesAvailable;
  try {
    const supabase = createServerSupabaseClient();
    const { error } = await supabase.from('r1_domains').select('id').limit(1);
    tablesAvailable = !error;
  } catch {
    tablesAvailable = false;
  }
  tablesChecked = true;
  return tablesAvailable;
}

export async function fetchDomainBySlug(slug: string): Promise<R1Domain | null> {
  const supabase = createServerSupabaseClient();
  const { data } = await supabase.from('r1_domains').select('*').eq('slug', slug).maybeSingle();
  if (!data) return null;
  return { ...data, config: data.config ?? {} };
}

export async function fetchDomainById(domainId: string): Promise<R1Domain | null> {
  const supabase = createServerSupabaseClient();
  const { data } = await supabase.from('r1_domains').select('*').eq('id', domainId).maybeSingle();
  if (!data) return null;
  return { ...data, config: data.config ?? {} };
}

/**
 * Safe question columns readable by learner sessions (column-level grants,
 * migration 0008: correct_answer/explanation are NOT granted to
 * anon/authenticated — any `select('*')` on this table is denied with 403).
 * Grading reads the canonical answer ONLY through the SECURITY DEFINER
 * `r1_grade_responses` RPC.
 */
const QUESTION_SAFE_COLUMNS = [
  'id',
  'domain_id',
  'stage_number',
  'level_number',
  'skill_code',
  'difficulty',
  'question_type',
  'grading_mode',
  'cognitive_target',
  'prompt',
  'options',
  'scoring_metadata',
  'is_active',
  'created_at',
] as const;

export async function fetchDomainQuestions(domainId: string): Promise<R1Question[]> {
  const supabase = createServerSupabaseClient();
  const { data } = await supabase
    .from('r1_assessment_questions')
    .select(QUESTION_SAFE_COLUMNS.join(', '))
    .eq('domain_id', domainId)
    .eq('is_active', true)
    .order('stage_number', { ascending: true })
    .order('level_number', { ascending: true })
    .order('skill_code', { ascending: true })
    .order('difficulty', { ascending: true });
  return (data ?? []) as unknown as R1Question[];
}

/**
 * The attempt's own question set (the canonical five-item diagnostic form).
 * Attempts created before the form persisted `question_ids` fall back to the
 * domain's full active bank so legacy attempts still resume and finalize.
 */
export async function fetchAttemptQuestions(attempt: {
  domain_id: string;
  question_ids?: unknown;
}): Promise<R1Question[]> {
  const supabase = createServerSupabaseClient();
  const ids = Array.isArray(attempt.question_ids)
    ? attempt.question_ids.filter((x): x is string => typeof x === 'string' && x.length > 0)
    : [];
  if (ids.length === 0) return fetchDomainQuestions(attempt.domain_id);
  const { data } = await supabase
    .from('r1_assessment_questions')
    .select(QUESTION_SAFE_COLUMNS.join(', '))
    .in('id', ids)
    .eq('is_active', true)
    .order('difficulty', { ascending: true });
  return (data ?? []) as unknown as R1Question[];
}

export async function fetchDomainSkills(domainId: string): Promise<R1Skill[]> {
  const supabase = createServerSupabaseClient();
  const { data } = await supabase
    .from('r1_domain_skills')
    .select('*')
    .eq('domain_id', domainId)
    .order('stage_number', { ascending: true })
    .order('level_number', { ascending: true });
  return (data ?? []) as unknown as R1Skill[];
}

export async function fetchDomainStages(domainId: string): Promise<R1Stage[]> {
  const supabase = createServerSupabaseClient();
  const { data } = await supabase
    .from('r1_domain_stages')
    .select('*')
    .eq('domain_id', domainId)
    .order('stage_number', { ascending: true });
  return (data ?? []) as unknown as R1Stage[];
}

export async function fetchDomainLevels(domainId: string): Promise<R1Level[]> {
  const supabase = createServerSupabaseClient();
  const { data } = await supabase
    .from('r1_domain_levels')
    .select('*')
    .eq('domain_id', domainId)
    .order('stage_number', { ascending: true })
    .order('level_number', { ascending: true });
  return (data ?? []) as unknown as R1Level[];
}

/** Validates and grades client answers against the item bank. */
export function gradeAnswers(
  questions: R1Question[],
  answers: R1Answer[]
): { responses: R1Response[]; byId: Map<string, R1Question> } {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const responses: R1Response[] = [];
  for (const a of answers) {
    const q = byId.get(a.question_id);
    if (!q) continue;
    // Human-review (free-text) items are never auto-graded (spec Parts 7, 24):
    // correctness stays unknown until a teacher/admin verdict exists.
    const correct =
      q.grading_mode === 'human_review'
        ? null
        : JSON.stringify(a.answer) === JSON.stringify(q.correct_answer);
    responses.push({
      ...a,
      is_correct: correct,
    });
  }
  return { responses, byId };
}

/**
 * Deterministic evidence payload for finalizing an attempt (scoring,
 * classification, strategy, path). PURE COMPUTATION — no database writes.
 * The academic values (dimension scores, placement stage/level/mastery) are
 * RE-DERIVED inside the SECURITY DEFINER `r1_finalize_attempt` RPC; this
 * payload only carries the display artifacts (diagnostics, strategy, path
 * rows) and the RAW classification values that the RPC merges into the
 * learner profile with the same EMA rule as `mergeProfile` (alpha 0.3).
 */
export async function buildFinalizePayload(
  domain: R1Domain,
  questions: R1Question[],
  responses: R1Response[]
): Promise<{ ok: boolean; error?: string; payload?: FinalizePayload }> {
  try {
    const config = domain.config;

    // Deterministic evidence pipeline (Parts 3-8): scoring → classification →
    // strategy → path. Nothing here depends on randomness or the LLM.
    const scoring = scoreAttempt(questions, responses, config);
    const classification = classifyLearner(scoring.dimensions);
    const sufficient = sufficientScores(scoring);
    const profileRecord = toProfileRecord(sufficient);
    const placement = computePlacement(questions, responses, config);
    const skills = await fetchDomainSkills(domain.id);
    const path = buildEvidencePath(skills, scoring.skills, placement, {
      prerequisites: getDomainPrerequisites(domain.slug),
    });
    const fullStrategy = buildFullStrategy(
      {
        domainSlug: domain.slug,
        domainCategory: config.category,
        profile: classification,
        stage_number: placement.stage_number,
        level_number: placement.level_number,
        mastery_pct: placement.mastery_pct,
        measuredDimensions: scoring.dimensions.map((d) => d.dimension),
      },
      profileRecord
    );
    const strategy = fullStrategy.items;
    const diagnostics: R1Diagnostics = {
      scoring,
      classification,
      parameters: fullStrategy.params,
      versions: R1_ENGINE_VERSIONS,
    };

    return {
      ok: true,
      payload: {
        // RAW classification values (not EMA-merged): the RPC performs the
        // merge against the persisted profile (alpha 0.3) exactly like
        // mergeProfile.
        profile_dimensions: profileRecord,
        diagnostics,
        strategy,
        path,
        path_rows: path.map((p, i) => ({
          skill_code: p.skill_code,
          position: i + 1,
          status: p.status,
        })),
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to build finalize payload' };
  }
}

export interface FinalizePayload {
  profile_dimensions: Partial<Record<R1Dimension, number>>;
  diagnostics: R1Diagnostics;
  strategy: unknown[];
  path: unknown[];
  path_rows: { skill_code: string; position: number; status: string }[];
}

/** Assembles the full R1 snapshot for the user (GET /api/r1/me). */
export async function buildR1Me(userId: string): Promise<R1Me> {
  const supabase = createServerSupabaseClient();

  const [{ data: profileRow }, { data: placementRow }] = await Promise.all([
    supabase
      .from('profiles')
      .select('r1_onboarded, r1_onboarded_at')
      .eq('id', userId)
      .maybeSingle(),
    supabase
      .from('r1_learner_placements')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const onboarded = !!profileRow?.r1_onboarded;
  if (!onboarded) {
    return { onboarded: false, domain: null, stage: null, level: null, profile: null, placement: null, strategy: [], path: [], context: buildAiContext(null, null, null, []), profile_detail: null };
  }

  if (!placementRow) {
    return { onboarded: true, domain: null, stage: null, level: null, profile: null, placement: null, strategy: [], path: [], context: buildAiContext(null, null, null, []), profile_detail: null };
  }

  const [domain, profile, stages, levels] = await Promise.all([
    fetchDomainById(placementRow.domain_id),
    supabase.from('r1_learner_profiles').select('dimensions, diagnostics').eq('user_id', userId).eq('domain_id', placementRow.domain_id).maybeSingle(),
    fetchDomainStages(placementRow.domain_id),
    fetchDomainLevels(placementRow.domain_id),
  ]);

  const stage = stages.find((s) => s.stage_number === placementRow.stage_number) ?? null;
  const level =
    levels.find(
      (l) => l.stage_number === placementRow.stage_number && l.level_number === placementRow.level_number
    ) ?? null;

  const dims = (profile?.data?.dimensions ?? null) as Partial<Record<R1Dimension, number>> | null;
  const diagnostics = (profile?.data?.diagnostics ?? null) as R1Diagnostics | null;
  const strategy = Array.isArray(placementRow.strategy) ? placementRow.strategy : [];
  const path = Array.isArray(placementRow.path) ? placementRow.path : [];
  const context = buildAiContext(domain, {
    stage_number: placementRow.stage_number,
    level_number: placementRow.level_number,
    mastery_pct: placementRow.mastery_pct,
  }, dims, strategy, diagnostics);

  return {
    onboarded: true,
    domain,
    stage,
    level,
    profile: dims,
    placement: {
      stage_number: placementRow.stage_number,
      level_number: placementRow.level_number,
      mastery_pct: placementRow.mastery_pct,
    },
    strategy,
    path,
    context,
    profile_detail: diagnostics,
  };
}

export { isDimension };
export type { R1Attempt };
export { overallMastery };