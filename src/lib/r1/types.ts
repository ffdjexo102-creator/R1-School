/**
 * R1 Native Learning Engine — shared types.
 *
 * Everything here is deterministic and data-driven: the R1 engines compute
 * Stage / Level / profile from assessment responses; the LLM is never part of
 * this pipeline (it only teaches afterwards using the R1 context).
 */

export type R1Status = 'in_progress' | 'completed' | 'abandoned';
export type PathStatus = 'recommended' | 'in_progress' | 'mastered' | 'skipped';

/** The 12 R1 dimensions measured deterministically by the engine. */
export type R1Dimension =
  | 'knowledge'
  | 'reasoning'
  | 'accuracy'
  | 'learning_speed'
  | 'focus'
  | 'persistence'
  | 'confidence'
  | 'memory'
  | 'adaptability'
  | 'independence'
  | 'curiosity'
  | 'transfer';

export interface DomainConfig {
  /** Mastery threshold (0-100) that separates one stage from the next. */
  stage_mastery: number;
  levels_per_stage: number;
  /** Per-dimension engine weights applied when aggregating scores. */
  dimensions?: Partial<Record<R1Dimension, number>>;
  /**
   * Honest coverage flag: 'complete' when the domain has a real question bank
   * and skill graph; anything else means the registry exposes the domain but
   * the assessment is NOT available yet (no fabricated questions).
   */
  assessment_coverage?: R1AssessmentCoverage;
  /** Registry category used by the strategy engine's domain modifiers. */
  category?: string;
}

export type R1AssessmentCoverage = 'complete' | 'partial' | 'incomplete' | 'none';

export interface R1Domain {
  id: string;
  slug: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  config: DomainConfig;
}

export interface R1Stage {
  id: string;
  domain_id: string;
  stage_number: number;
  title: string;
  description: string;
}

export interface R1Level {
  id: string;
  domain_id: string;
  stage_number: number;
  level_number: number;
  title: string;
  description: string;
}

export interface R1Skill {
  id: string;
  domain_id: string;
  stage_number: number;
  level_number: number;
  code: string;
  name: string;
  description: string;
}

export interface R1Question {
  id: string;
  domain_id: string;
  stage_number: number;
  level_number: number;
  skill_code: string;
  difficulty: number; // 1..5
  question_type: string;
  prompt: string;
  options: string[];
  correct_answer: unknown; // multiple_choice: option index; true_false: boolean; free_text: rubric (server-side only)
  explanation: string;
  /** 'auto' = deterministic server grading; 'human_review' = teacher/admin verdict. */
  grading_mode: 'auto' | 'human_review';
  /** What the item is trying to observe (knowledge recall, multi-step reasoning, transfer…). */
  cognitive_target: string | null;
  scoring_metadata: {
    time_limit_seconds?: number;
    dimensions?: Partial<Record<R1Dimension, number>>;
    [key: string]: unknown;
  };
}

/**
 * Client-submitted answer for one question during the diagnostic.
 *
 * A human-review (free-text) item is NEVER auto-graded: `is_correct` stays
 * `null` (pending teacher/admin review) instead of being claimed correct.
 */
export interface R1Response extends R1Answer {
  is_correct: boolean | null;
}

export type R1ReviewStatus =
  | 'pending'
  | 'reviewed_correct'
  | 'reviewed_incorrect'
  | 'reviewed_partial';

export type R1ReviewVerdict = 'correct' | 'incorrect' | 'partial';

/** Client-submitted answer for one question during the diagnostic. */
export interface R1Answer {
  question_id: string;
  answer: unknown;
  response_time_ms: number;
  attempts_count: number;
  confidence: number; // 1..5 self-report
  /** Spec §3.8-3.11: true when the client auto-submitted on timeout expiry. */
  timed_out?: boolean;
}

export interface R1Attempt {
  id: string;
  user_id: string;
  domain_id: string;
  status: R1Status;
  started_at: string;
  completed_at: string | null;
}

export interface R1DimensionScore {
  dimension_code: string;
  score: number; // 0..100
}

export interface R1Profile {
  user_id: string;
  domain_id: string;
  dimensions: Partial<Record<R1Dimension, number>>;
  updated_at?: string;
}

export interface R1Placement {
  user_id: string;
  domain_id: string;
  stage_number: number;
  level_number: number;
  mastery_pct: number;
  strategy: R1StrategyItem[];
  path: R1PathItem[];
  placed_at?: string;
}

export interface R1StrategyItem {
  code: string;
  label: string;
  description: string;
  dimensions: R1Dimension[];
}

/** Machine-readable reason for a path item's status (spec §11.10). */
export type R1PathReasonCode =
  | 'prerequisite_blocked'
  | 'weak_skill'
  | 'demonstrated'
  | 'below_placement'
  | 'next_progression'
  | 'consolidation'
  | 'transfer_challenge';

export interface R1PathItem {
  skill_code: string;
  name: string;
  stage_number: number;
  level_number: number;
  status: PathStatus;
  /** Machine-readable reason (consumed by adaptive logic, spec §11.10). */
  reason_code: R1PathReasonCode;
  /** Why this item got its status (evidence trace, shown to the learner). */
  reason?: string;
}

/**
 * Snapshot returned inside GET /api/r1/me: { configured: boolean, r1: R1Me }.
 * `configured: false` (r1: null) when the R1 migration has not been applied.
 */
export interface R1Me {
  onboarded: boolean;
  domain: R1Domain | null;
  stage: R1Stage | null;
  level: R1Level | null;
  profile: Partial<Record<R1Dimension, number>> | null;
  placement: Omit<R1Placement, 'user_id' | 'domain_id' | 'strategy' | 'path'> | null;
  strategy: R1StrategyItem[];
  path: R1PathItem[];
  context: string;
  /**
   * Full deterministic diagnostic detail (evidence, confidence, learner
   * classification, strategy parameters). Null when the diagnostic was never
   * completed or the schema predates the diagnostics column.
   */
  profile_detail: R1Diagnostics | null;
}

// ─── diagnostic evidence & scoring ───────────────────────────────────────────

export interface R1DimensionEvidence {
  question_id: string;
  skill_code: string;
  stage_number: number;
  level_number: number;
  difficulty: number;
  /** Dimension item score (0..100) for this single response. */
  item_score: number;
  /** Metadata weight of this dimension on the item. */
  weight: number;
  /** Item verdict. Null while a human-review item awaits a teacher/admin verdict. */
  correct: boolean | null;
  response_time_ms: number;
}

export interface R1DimensionResult {
  dimension: R1Dimension;
  /** Weighted mean item score (0..100). Only meaningful when sufficient. */
  score: number;
  /** 0..1 — grows with evidence count and consistency; never near 1 from one item. */
  confidence: number;
  evidence_count: number;
  min_evidence: number;
  sufficient: boolean;
  status: 'measured' | 'insufficient_evidence';
}

export interface R1StageMastery {
  stage_number: number;
  mastery_pct: number;
  answered: number;
}

export interface R1SkillMastery {
  skill_code: string;
  stage_number: number;
  level_number: number;
  answered: boolean;
  correct: boolean;
  /** 0/100 when answered, null when the diagnostic carried no item for it. */
  mastery_pct: number | null;
}

export interface R1AttemptScoring {
  dimensions: R1DimensionResult[];
  stage_mastery: R1StageMastery[];
  overall_mastery: number;
  skills: R1SkillMastery[];
}

// ─── learner classification (14 R1 learning paths) ───────────────────────────

/**
 * The 14 canonical R1 learning paths (spec Part 16). These are operational
 * learner strategy profiles derived from measured behaviour — NOT learning
 * styles and NOT personality diagnoses. Path selection is deterministic and
 * evidence-based (spec Part 17); `balanced_adaptive` is the fallback when
 * evidence does not strongly favour another path.
 */
export type R1ProfileCode =
  | 'foundational_builder'
  | 'structured_practitioner'
  | 'retrieval_reinforcer'
  | 'deep_reasoner'
  | 'rapid_advancer'
  | 'deliberate_accuracy'
  | 'confidence_calibrator'
  | 'exploratory_connector'
  | 'focus_sustainer'
  | 'independent_investigator'
  | 'guided_scaffold'
  | 'transfer_specialist'
  | 'mastery_challenger'
  | 'balanced_adaptive';

export interface R1ProfileClassification {
  status: 'classified' | 'insufficient_evidence';
  profile: R1ProfileCode | null;
  name: string | null;
  /** 0..1 — fraction of the profile's rule weight that the evidence satisfied. */
  match_score: number;
  /** 0..1 — aggregate confidence of the classification. */
  confidence: number;
  measured_dimensions: number;
  /** All profiles scored by the deterministic classifier (best first). */
  candidates: R1ProfileCandidate[];
  /** True when the top two candidates are close (spec §6 — preserve ambiguity). */
  ambiguity: boolean;
}

export interface R1ProfileCandidate {
  profile: R1ProfileCode;
  name: string;
  match_score: number;
  confidence: number;
}

// ─── deterministic strategy parameters ───────────────────────────────────────

/**
 * R1 executable strategy parameters (spec Part 21). Each value is 0..1 and is
 * CONSUMED by downstream lesson/path logic — never decorative. Values are
 * composed deterministically (base → profile → domain → stage → level →
 * mastery → confidence safeguards → clamp) with every modifier carrying a
 * documented reason. The LLM never decides these values.
 */
export interface R1StrategyParams {
  /** concept_practice_ratio: 0 = pure practice … 1 = pure conceptual explanation. */
  concept_practice_ratio: number;
  /** retrieval_frequency: 0 = rare retrieval … 1 = retrieval at every opportunity. */
  retrieval_frequency: number;
  /** spacing_strength: 0 = dense (frequent) review … 1 = widely spaced review. */
  spacing_strength: number;
  /** interleaving_strength: 0 = blocked practice … 1 = heavily interleaved practice. */
  interleaving_strength: number;
  /** challenge_frequency: 0 = rarely introduce harder items … 1 = very often. */
  challenge_frequency: number;
  /** scaffolding_level: 0 = no procedural support … 1 = maximal support shown. */
  scaffolding_level: number;
  /** hint_frequency: 0 = no hints … 1 = hints offered at every step. */
  hint_frequency: number;
  /** explanation_depth: 0 = brief … 0.5 = stepwise … 1 = full diagnostic explanations. */
  explanation_depth: number;
  /** session_chunk_size: 0 = largest chunks … 1 = smallest chunks before checkpoints. */
  session_chunk_size: number;
  /** transfer_frequency: 0 = never novel-context … 1 = frequent transfer tasks. */
  transfer_frequency: number;
  /** feedback_detail: 0 = brief … 0.5 = stepwise … 1 = diagnostic feedback. */
  feedback_detail: number;
  /** worked_example_frequency: 0 = rarely … 1 = most content as worked examples. */
  worked_example_frequency: number;
  /** progression_aggressiveness: 0 = very cautious … 1 = aggressive after stable mastery. */
  progression_aggressiveness: number;
  /** consolidation_frequency: 0 = never re-review mastered … 1 = frequent consolidation. */
  consolidation_frequency: number;
}

export type R1StrategyParamKey = keyof R1StrategyParams;

export interface R1StrategyVersioned {
  values: R1StrategyParams;
  /** Documented reason per parameter (spec §10: every modifier must have a documented reason). */
  reasons: Record<R1StrategyParamKey, string[]>;
}

/** Engine rule versions recorded with every diagnostic (spec §8.7, §9.9, §11.13). */
export interface R1DiagnosticVersions {
  scoring: string;
  placement: string;
  path: string;
  strategy: string;
}

export interface R1Diagnostics {
  scoring: R1AttemptScoring;
  classification: R1ProfileClassification;
  parameters: R1StrategyVersioned;
  versions: R1DiagnosticVersions;
}