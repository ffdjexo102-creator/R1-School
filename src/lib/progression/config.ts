/**
 * R1 Progression Integration — single source of truth for all progression
 * thresholds. Values are tunable constants; the SQL side mirrors the critical
 * ones (evaluation XP tiers) and everything here is deterministic.
 */
export const PROGRESSION_CONFIG = {
  /** Levels within one academic stage (mirrors placement.ts levelsPerStage). */
  levels_per_stage: 4,

  /** Academic level advancement (inside a stage). */
  level_advance: {
    mastery_min: 70,
    weekly_assessment_passes: 1,
    monthly_assessment_passes: 0,
    yearly_assessment_passes: 0,
    prerequisites_required: true,
    pass_mark: 70,
  },

  /** Academic stage advancement (stricter than level advancement). */
  stage_advance: {
    mastery_min: 75,
    weekly_assessment_passes: 4,
    monthly_assessment_passes: 2,
    yearly_assessment_passes: 1,
    yearly_score_min: 75,
    project_evidence_min: 'acceptable' as ProjectEvidence,
    prerequisites_required: true,
    pass_mark: 75,
  },

  /** Assessment cycle sizing + pass marks. */
  assessment: {
    weekly: { size: 8, pass_mark: 70 },
    monthly: { size: 14, pass_mark: 70 },
    yearly: { size: 20, pass_mark: 75 },
  },

  /** Deterministic XP rewards per action (whitelist mirrors migration 0002). */
  xp: {
    diagnostic_completion: 30,
    weekly_assessment: 50,
    monthly_assessment: 120,
    yearly_assessment: 250,
    quiz_completion: 15,
    lesson_completion: 10,
    exercise_completion: 5,
    certification_pass: 100,
  },

  /** Skill mastery below this marks a skill as "weak" for assessment focus. */
  weak_skill_mastery_max: 60,
};

export type ProjectEvidence = 'none' | 'acceptable' | 'strong' | 'exceptional';

export const PROJECT_EVIDENCE_RANK: Record<ProjectEvidence, number> = {
  none: 0,
  acceptable: 1,
  strong: 2,
  exceptional: 3,
};

export type CycleType = 'weekly' | 'monthly' | 'yearly';

export const CYCLE_TYPES: readonly CycleType[] = ['weekly', 'monthly', 'yearly'] as const;