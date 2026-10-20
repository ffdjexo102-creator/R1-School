import type { SupabaseClient } from '@supabase/supabase-js';
import { CYCLE_TYPES, PROGRESSION_CONFIG, type CycleType } from './config';
import { isRetryableSupabaseError, SUPABASE_RETRY_DELAY_MS, sleep } from '@/lib/supabase/retry';

/**
 * Guarded reads of the learner's progression-relevant database state.
 * Every helper degrades gracefully (missing table / pending migration →
 * neutral values) so callers never break pre-migration.
 */

export interface CycleStatus {
  cycle_type: CycleType;
  cycle_key: string;
  status: 'none' | 'open' | 'completed';
  score: number | null;
  passed: boolean | null;
  attempt_id: string | null;
  completed_at: string | null;
}

export interface PlacementState {
  stage_number: number;
  level_number: number;
  mastery_pct: number;
}

export interface PathState {
  dueSkillCodes: string[];
  weakSkillCodes: string[];
  recentSkillCodes: string[];
}

const WEAK_MASTERY = PROGRESSION_CONFIG.weak_skill_mastery_max;

export async function fetchAssessmentStatuses(
  supabase: SupabaseClient,
  userId: string,
  domainId: string
): Promise<CycleStatus[]> {
  const out: CycleStatus[] = [];
  try {
    const { data } = await supabase
      .from('r1_learner_assessments')
      .select('cycle_type, cycle_key, status, score, passed, attempt_id, completed_at')
      .eq('user_id', userId)
      .eq('domain_id', domainId)
      .order('cycle_key', { ascending: false });
    for (const type of CYCLE_TYPES) {
      const latest = (data ?? []).find((r) => r.cycle_type === type);
      out.push({
        cycle_type: type,
        cycle_key: latest?.cycle_key ?? '',
        status: latest?.status ?? 'none',
        score: latest?.score ?? null,
        passed: latest?.passed ?? null,
        attempt_id: latest?.attempt_id ?? null,
        completed_at: latest?.completed_at ?? null,
      });
    }
  } catch {
    for (const type of CYCLE_TYPES) {
      out.push({ cycle_type: type, cycle_key: '', status: 'none', score: null, passed: null, attempt_id: null, completed_at: null });
    }
  }
  return out;
}

/** Passing completions of a cycle type within the lookback window. */
export async function fetchCyclePassCounts(
  supabase: SupabaseClient,
  userId: string,
  domainId: string,
  type: CycleType,
  sinceDays = 30
): Promise<number> {
  try {
    const since = new Date(Date.now() - sinceDays * 86400000).toISOString();
    const { count } = await supabase
      .from('r1_learner_assessments')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('domain_id', domainId)
      .eq('cycle_type', type)
      .eq('status', 'completed')
      .eq('passed', true)
      .gte('completed_at', since);
    return count ?? 0;
  } catch {
    return 0;
  }
}

export async function fetchLatestYearly(
  supabase: SupabaseClient,
  userId: string,
  domainId: string
): Promise<{ passed: boolean; score: number | null } | null> {
  try {
    const { data } = await supabase
      .from('r1_learner_assessments')
      .select('score, passed')
      .eq('user_id', userId)
      .eq('domain_id', domainId)
      .eq('cycle_type', 'yearly')
      .eq('status', 'completed')
      .order('completed_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!data) return null;
    return { passed: data.passed === true, score: data.score ?? null };
  } catch {
    return null;
  }
}

export async function fetchPlacement(
  supabase: SupabaseClient,
  userId: string,
  domainId: string
): Promise<PlacementState | null> {
  try {
    const { data } = await supabase
      .from('r1_learner_placements')
      .select('stage_number, level_number, mastery_pct')
      .eq('user_id', userId)
      .eq('domain_id', domainId)
      .maybeSingle();
    if (!data) return null;
    return {
      stage_number: Number(data.stage_number),
      level_number: Number(data.level_number),
      mastery_pct: Number(data.mastery_pct ?? 0),
    };
  } catch {
    return null;
  }
}

/** The learner's placement domain id (primary domain), if any. */
export async function fetchPlacementDomain(
  supabase: SupabaseClient,
  userId: string
): Promise<string | null> {
  // A transient network blip to the hosted Supabase project used to surface
  // as `{ data: null, error }` and be misread as "this learner has no
  // placement", turning a momentary outage into false 404s. Retry ONCE on
  // transient errors; a real empty result (no row) still returns null.
  const attempt = async (): Promise<string | null> => {
    const { data, error } = await supabase
      .from('r1_learner_placements')
      .select('domain_id')
      .eq('user_id', userId)
      .order('mastery_pct', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error && isRetryableSupabaseError(error)) {
      // Only retryable network failures propagate for the outer retry;
      // every other outcome keeps the graceful null contract.
      throw error;
    }
    return data ? String(data.domain_id) : null;
  };
  try {
    return await attempt();
  } catch (err) {
    if (isRetryableSupabaseError(err)) {
      await sleep(SUPABASE_RETRY_DELAY_MS);
      try {
        return await attempt();
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Which domain an assessment cycle runs against — SHARED by the GET list and
 * the POST start endpoints so the two can never disagree about the learner's
 * domain. Order: an explicit `domain_id`, then the learner's placement
 * domain, then the first domain (alphabetical). The last resort covers
 * brand-new learners: their placement row does not exist until their first
 * cycle attempt finalizes, and Postgres row order is otherwise
 * nondeterministic, which used to make Start fail (404) while the list page
 * kept showing cycles.
 */
export async function resolveAssessmentDomain(
  supabase: SupabaseClient,
  domainId: string | null
): Promise<string | null> {
  if (domainId) return domainId;
  try {
    const { data: first } = await supabase
      .from('r1_domains')
      .select('id')
      .order('name', { ascending: true })
      .limit(1)
      .maybeSingle();
    return first ? String(first.id) : null;
  } catch {
    return null;
  }
}

/** Learning-path retrieval state (spacing-policy scheduling columns). */
export async function fetchPathState(
  supabase: SupabaseClient,
  userId: string,
  domainId: string
): Promise<PathState> {
  const empty: PathState = { dueSkillCodes: [], weakSkillCodes: [], recentSkillCodes: [] };
  try {
    const { data } = await supabase
      .from('r1_learning_paths')
      .select('skill_code, skill_mastery, next_review_at, last_seen_at')
      .eq('user_id', userId)
      .eq('domain_id', domainId)
      .order('skill_mastery', { ascending: true });
    if (!data) return empty;
    const now = new Date();
    const dueSkillCodes: string[] = [];
    const weakSkillCodes: string[] = [];
    const recentSkillCodes: string[] = [];
    for (const row of data) {
      if (row.next_review_at && new Date(row.next_review_at) <= now) {
        dueSkillCodes.push(row.skill_code);
      }
      if (Number(row.skill_mastery ?? 0) < WEAK_MASTERY) {
        weakSkillCodes.push(row.skill_code);
      }
      if (row.last_seen_at && now.getTime() - new Date(row.last_seen_at).getTime() < 7 * 86400000) {
        recentSkillCodes.push(row.skill_code);
      }
    }
    return { dueSkillCodes, weakSkillCodes, recentSkillCodes };
  } catch {
    return empty;
  }
}

/** Best evaluated project score per learner (guarded). */
export async function fetchProjectScores(
  supabase: SupabaseClient,
  userId: string
): Promise<(number | null)[]> {
  try {
    const { data } = await supabase
      .from('projects')
      .select('evaluation_score')
      .eq('student_id', userId)
      .not('evaluation_score', 'is', null);
    return (data ?? []).map((r) => (r.evaluation_score == null ? null : Number(r.evaluation_score)));
  } catch {
    return [];
  }
}

/** Whether all prerequisite skills of the domain are mastered. */
export async function fetchPrerequisiteMastery(
  supabase: SupabaseClient,
  userId: string,
  domainId: string,
  prerequisiteCodes: string[]
): Promise<boolean> {
  if (prerequisiteCodes.length === 0) return true;
  try {
    const { data } = await supabase
      .from('r1_learning_paths')
      .select('skill_code, skill_mastery')
      .eq('user_id', userId)
      .eq('domain_id', domainId)
      .in('skill_code', prerequisiteCodes);
    if (!data || data.length < prerequisiteCodes.length) return false;
    return data.every((r) => Number(r.skill_mastery ?? 0) >= PROGRESSION_CONFIG.level_advance.mastery_min);
  } catch {
    return true;
  }
}