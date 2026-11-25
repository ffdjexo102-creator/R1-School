/**
 * R1 learning-policy DB helpers (server-only).
 *
 * Builds the policy execution block for a real learner by reading the
 * persisted R1 state: current domain placement, classification, short-horizon
 * learning state and due reviews. Used by lesson generation and the tutor so
 * the deterministic policy actually reaches the lesson content.
 *
 * Every read is failure-tolerant: a policy hiccup must never break lesson
 * generation or tutoring.
 */

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { buildR1Me } from '../engine';
import type { R1Me, R1ProfileClassification } from '../types';
import { computePolicy, buildPolicyExecutionBlock } from './policy-engine';
import type { R1LearningState, R1ReviewTask } from './types';

const INSUFFICIENT_CLASSIFICATION: R1ProfileClassification = {
  status: 'insufficient_evidence',
  profile: null,
  name: null,
  match_score: 0,
  confidence: 0,
  measured_dimensions: 0,
  candidates: [],
  ambiguity: false,
};

/** Current short-horizon learning state for (user, domain). Null when none. */
export async function fetchLearningState(
  userId: string,
  domainId: string
): Promise<R1LearningState | null> {
  try {
    const supabase = createServerSupabaseClient();
    const { data } = await supabase
      .from('r1_learner_learning_state')
      .select(
        'fatigue_level, recent_accuracy, hint_dependency, calibration_error, independence_estimate, error_streak, updated_at'
      )
      .eq('user_id', userId)
      .eq('domain_id', domainId)
      .maybeSingle();
    if (!data) return null;
    return {
      fatigue_level: Number(data.fatigue_level) || 0,
      recent_accuracy: Number(data.recent_accuracy) || 0,
      hint_dependency: Number(data.hint_dependency) || 0,
      calibration_error: Number(data.calibration_error) || 0,
      independence_estimate: Number(data.independence_estimate) || 0,
      error_streak: Number(data.error_streak) || 0,
      updated_at: data.updated_at ?? undefined,
    };
  } catch (err) {
    console.warn('[r1:learning-policy] fetchLearningState failed', err);
    return null;
  }
}

/** Skills currently due for review for (user, domain), earliest first. */
export async function fetchDueReviews(
  userId: string,
  domainId: string,
  limit = 3
): Promise<R1ReviewTask[]> {
  try {
    const supabase = createServerSupabaseClient();
    const now = new Date().toISOString();
    const { data } = await supabase
      .from('r1_learning_paths')
      .select(
        'skill_code, stage_number, level_number, skill_mastery, importance, retrieval_count, success_streak, next_review_at, last_seen_at, last_correct_at'
      )
      .eq('user_id', userId)
      .eq('domain_id', domainId)
      .not('next_review_at', 'is', null)
      .lte('next_review_at', now)
      .order('next_review_at', { ascending: true })
      .limit(limit);
    return ((data ?? []) as any[]).map((row) => ({
      skill_code: String(row.skill_code ?? ''),
      stage_number: Number(row.stage_number) || 1,
      level_number: Number(row.level_number) || 1,
      mastery_pct: Number(row.skill_mastery) || 0,
      importance: Number(row.importance) || 0.5,
      retrieval_count: Number(row.retrieval_count) || 0,
      success_streak: Number(row.success_streak) || 0,
      next_review_at: String(row.next_review_at),
      last_seen_at: row.last_seen_at ? String(row.last_seen_at) : undefined,
      last_correct_at: row.last_correct_at ? String(row.last_correct_at) : undefined,
    }));
  } catch (err) {
    console.warn('[r1:learning-policy] fetchDueReviews failed', err);
    return [];
  }
}

/**
 * The policy execution block for a learner's CURRENT R1 state, or null when
 * the learner has no R1 placement (nothing to adapt) or anything fails.
 */
export async function buildLessonPolicyContext(
  userId: string,
  preloadedR1?: R1Me | null
): Promise<string | null> {
  try {
    const r1 = preloadedR1 !== undefined ? preloadedR1 : await buildR1Me(userId);
    if (!r1 || !r1.onboarded || !r1.domain || !r1.placement) return null;

    const [state, due] = await Promise.all([
      fetchLearningState(userId, r1.domain.id),
      fetchDueReviews(userId, r1.domain.id, 3),
    ]);

    const policy = computePolicy({
      domainSlug: r1.domain.slug,
      domainCategory: r1.domain.config?.category,
      profile: r1.profile_detail?.classification ?? INSUFFICIENT_CLASSIFICATION,
      stage_number: r1.placement.stage_number,
      level_number: r1.placement.level_number,
      mastery_pct: r1.placement.mastery_pct,
      recentPerformance: state
        ? {
            recent_accuracy: state.recent_accuracy,
            hint_dependency: state.hint_dependency,
            error_streak: state.error_streak,
          }
        : undefined,
      focusState: state ? { fatigue: state.fatigue_level } : undefined,
      independence: state?.independence_estimate,
    });

    return buildPolicyExecutionBlock(policy, due.map((t) => t.skill_code));
  } catch (err) {
    console.warn('[r1:learning-policy] buildLessonPolicyContext failed', err);
    return null;
  }
}