/**
 * R1 Adaptive Learning Path System — policy layer types.
 *
 * The learning policy is a deterministic overlay on the existing R1 strategy
 * engine (R1StrategyParams + R1ProfileCode + R1Diagnostics). It converts the
 * learner's measured state (profile, stage, level, mastery, recent behaviour)
 * into EXPLICIT instructional actions that downstream lesson generation, the
 * tutor, and review scheduling EXECUTE. The LLM never decides these values.
 */

import type {
  R1ProfileClassification,
  R1ProfileCode,
  R1StrategyParamKey,
  R1StrategyParams,
} from '../types';

/** Version of the policy engine (recorded with every computed policy). */
export const R1_POLICY_VERSION = 'r1-policy-v1';

// ─── learner state (persisted, dynamic — separate from the profile) ──────────

/**
 * Short-horizon behavioural state. Deliberately separate from the R1 profile:
 * the profile is a longer-horizon instructional tendency; this state captures
 * what is happening RIGHT NOW (fatigue, recent accuracy, hint dependency,
 * calibration drift, error streaks) so the policy can respond without
 * re-classifying the learner.
 */
export interface R1LearningState {
  /** 0..1 — accumulated session fatigue estimate. */
  fatigue_level: number;
  /** 0..100 — EMA of recent mastery-bearing observations. */
  recent_accuracy: number;
  /** 0..1 — fraction of recent attempts that needed hints. */
  hint_dependency: number;
  /** 0..1 — EMA of |predicted - actual| calibration error. */
  calibration_error: number;
  /** 0..100 — EMA estimate of solved-without-support independence. */
  independence_estimate: number;
  /** Consecutive incorrect attempts (resets on a correct one). */
  error_streak: number;
  updated_at?: string;
}

export interface R1RecentPerformance {
  recent_accuracy?: number;
  hint_dependency?: number;
  error_streak?: number;
  success_streak?: number;
}

export interface R1FocusState {
  /** 0..1 — accumulated fatigue estimate. */
  fatigue: number;
}

// ─── instructional mechanics ─────────────────────────────────────────────────

/**
 * Relative weights of the core learning-science mechanisms. These are the
 * DELTAS over a balanced default that turn the strategy parameters into a
 * concrete instructional composition (how much of each mechanism appears in a
 * lesson / session). Still a single param system: the R1StrategyParams remain
 * the source of truth; mechanism weights translate them into lesson shape.
 */
export interface R1MechanismWeights {
  /** Recall-based practice (active retrieval) vs restudy. */
  retrieval: number;
  /** Distributed review (expanding intervals) vs massed practice. */
  spacing: number;
  /** Worked examples (modelling) vs pure problem generation. */
  worked_example: number;
  /** Self-explanation / justification prompts. */
  self_explanation: number;
  /** Mixing skill types vs blocked practice. */
  interleaving: number;
  /** Generation / problem-posing (productive struggle). */
  generation: number;
  /** Specificity of corrective feedback. */
  feedback_specificity: number;
}

export type R1MechanismKey = keyof R1MechanismWeights;

export type R1LessonFormat =
  | 'example-first'
  | 'concept-first'
  | 'retrieval-first'
  | 'structure-first'
  | 'exploration-first'
  | 'challenge-first';

export type R1ScaffoldingMode =
  | 'full_example'
  | 'partial_example'
  | 'completion'
  | 'hint'
  | 'independent';

export type R1RetrievalMode = 'recall-first' | 'recall-after-explanation' | 'production';

/** Ordered scaffolding ladder: earlier entries = more support. */
export const SCAFFOLDING_LADDER: readonly R1ScaffoldingMode[] = [
  'full_example',
  'partial_example',
  'completion',
  'hint',
  'independent',
] as const;

// ─── error taxonomy ──────────────────────────────────────────────────────────

export type R1ErrorType =
  | 'knowledge_gap'
  | 'misconception'
  | 'procedural_error'
  | 'careless_error'
  | 'retrieval_failure'
  | 'transfer_failure'
  | 'time_pressure'
  | 'unknown';

// ─── review scheduling ───────────────────────────────────────────────────────

export interface R1ReviewTask {
  skill_code: string;
  stage_number: number;
  level_number: number;
  /** 0..100 — current mastery estimate for the skill. */
  mastery_pct: number;
  /** 0..1 — curriculum importance of the skill. */
  importance: number;
  retrieval_count: number;
  success_streak: number;
  next_review_at: string;
  last_seen_at?: string;
  last_correct_at?: string;
}

export interface R1ReviewPlan {
  /** Number of due reviews the next session should open with. */
  due_count: number;
  /** Due tasks selected for this session (highest need first). */
  due: R1ReviewTask[];
  /** Interval in days that the next review of a mastered task is scheduled at. */
  next_interval_days: number;
}

// ─── metacognition & calibration ─────────────────────────────────────────────

export type R1MetacognitiveMode = 'none' | 'light' | 'predict-reflect' | 'confidence-cycle';

export interface R1CalibrationRecord {
  /** Self-reported confidence on the 1..5 scale. */
  confidence_rating: number;
  /** Confidence mapped to a probability (0..1). */
  calibrated_probability: number;
  correct: boolean;
}

// ─── profile transitions ─────────────────────────────────────────────────────

export type R1TransitionTrigger =
  | 'reclassification'
  | 'evidence_reversal'
  | 'mastery_shift'
  | 'reassessment';

export interface R1ProfileTransitionRecord {
  from_profile: R1ProfileCode | null;
  to_profile: R1ProfileCode;
  trigger: R1TransitionTrigger;
  reason: string;
  /** Evidence that drove the transition. */
  evidence: Record<string, unknown>;
  confidence: number;
  created_at?: string;
}

// ─── the computed policy ─────────────────────────────────────────────────────

export interface R1PolicyInput {
  domainSlug: string;
  domainCategory?: string;
  profile: R1ProfileClassification;
  stage_number: number;
  level_number: number;
  mastery_pct: number;
  /** Short-horizon state (persisted by the progress route). */
  recentPerformance?: R1RecentPerformance;
  focusState?: R1FocusState;
  /** Whether the learner solved recent items without support. */
  independence?: number;
}

export interface R1InstructionalPolicy {
  version: string;
  profile: R1ProfileCode | null;
  profile_name: string | null;
  classification_status: R1ProfileClassification['status'];
  /** Final executable parameters (base → profile → domain → stage → level →
   *  mastery → dynamic state → clamp). */
  params: R1StrategyParams;
  /** Documented reason per parameter (extended by the policy layer). */
  reasons: Record<R1StrategyParamKey, string[]>;
  mechanisms: R1MechanismWeights;
  lesson_format: R1LessonFormat;
  scaffolding: R1ScaffoldingMode;
  retrieval: R1RetrievalMode;
  metacognitive: R1MetacognitiveMode;
  /** 0..1 — fraction of the session dedicated to retrieval practice. */
  retrieval_share: number;
  /** 0..1 — fraction of exercises that are interleaved (mixed skills). */
  interleave_ratio: number;
  /** 0..3 — novel-context transfer ladder stage for the current state. */
  transfer_stage: number;
  /** Max hints offered per exercise. */
  max_hints: number;
  /** How many checkpoints a session should include (derived from chunk size). */
  checkpoints_per_session: number;
  /** Deterministic, LLM-executable summary of the whole policy. */
  execution_block: string;
}