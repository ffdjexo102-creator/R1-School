import type { R1Dimension } from '../types.ts';

/**
 * R1 seed content types — the single source of truth for all 40 domains'
 * diagnostic content (skills, stages, question banks).
 *
 * The content is authored once here, consumed by:
 *  - the SQL migration generator (scripts/generate-r1-domain-seed.ts) so the
 *    production database actually receives it;
 *  - the seed validation suite (seed.test.ts) so every content contract is
 *    tested, not assumed.
 *
 * Authoring rules (enforced by tests):
 *  - skills must be real competencies with stable codes, never placeholders;
 *  - exactly one question per (skill, difficulty) band — bands 1..5, the
 *    schema's difficulty ladder (easy → expert); difficulty must genuinely
 *    escalate in cognitive complexity;
 *  - options are 4-answer multiple choice; `correct` is the option index;
 *  - `dims` are the R1 evidence dimensions the item can legitimately measure.
 */

export interface R1SeedSkill {
  code: string;
  name: string;
  description: string;
  stage_number: number;
  level_number: number;
}

export interface R1SeedStage {
  stage_number: number;
  title: string;
  description: string;
}

export interface R1SeedQuestion {
  skill_code: string;
  /** 1..5 — easy → expert (schema CHECK constraint ceiling). */
  difficulty: number;
  prompt: string;
  options: string[];
  /** Index into options (0-based). Never exposed to the client. */
  correct: number;
  explanation: string;
  /** R1 evidence dimensions this item can defensibly measure. */
  dims: Partial<Record<R1Dimension, number>>;
  time_limit_seconds: number;
  /** 'multiple_choice' (default) or 'free_text' (IMPOSSIBLE tier, human-graded). */
  question_type: 'multiple_choice' | 'free_text';
  /** Grading guidance for human-review items (rubric). Never exposed to the client. */
  rubric: string;
  /** What the item tries to observe (knowledge recall, multi-step reasoning, transfer…). */
  cognitive_target: string | null;
}

export interface R1SeedDomain {
  slug: string;
  stages: R1SeedStage[];
  skills: R1SeedSkill[];
  questions: R1SeedQuestion[];
}

/** Compact authoring helpers (keep the content files readable). */
export const sk = (
  code: string,
  name: string,
  description: string,
  stage_number: number,
  level_number: number
): R1SeedSkill => ({ code, name, description, stage_number, level_number });

export const st = (stage_number: number, title: string, description: string): R1SeedStage => ({
  stage_number,
  title,
  description,
});

export const q = (
  skill_code: string,
  difficulty: number,
  prompt: string,
  options: string[],
  correct: number,
  explanation: string,
  dims: Partial<Record<R1Dimension, number>>,
  time_limit_seconds = 45
): R1SeedQuestion => ({
  skill_code,
  difficulty,
  prompt,
  options,
  correct,
  explanation,
  dims,
  time_limit_seconds,
  question_type: 'multiple_choice',
  rubric: '',
  cognitive_target: null,
});

/**
 * IMPOSSIBLE-tier authoring helper (spec Parts 5, 7, 23): an open-ended,
 * extraordinarily difficult challenge that only an exceptional learner could
 * fully solve. The answer is free text; the system NEVER auto-grades it —
 * `rubric` is the grading guidance shown to teachers/admins, stored in
 * `correct_answer` and stripped from every client payload.
 */
export const impossible = (
  skill_code: string,
  prompt: string,
  rubric: string,
  cognitive_target: string,
  dims: Partial<Record<R1Dimension, number>>,
  time_limit_seconds = 600
): R1SeedQuestion => ({
  skill_code,
  difficulty: 5,
  prompt,
  options: [],
  correct: -1,
  explanation: 'Human-graded item — see rubric.',
  dims,
  time_limit_seconds,
  question_type: 'free_text',
  rubric,
  cognitive_target,
});