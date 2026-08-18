import type { SupabaseClient } from '@supabase/supabase-js';
import type { R1AssessmentCoverage } from '../types';

/**
 * Operational coverage — computed from ACTUAL executable records
 * (spec §5, §18.x.DOMAIN: "coverage must be calculated from actual
 * question/skill/path records, not a manually chosen boolean").
 *
 * A domain is 'complete' only when the database demonstrably holds a real
 * skill graph AND a question bank that covers the skills across at least two
 * meaningful difficulty bands. Anything less is reported honestly as
 * 'partial'/'incomplete'/'none', and the assessment routes refuse to run a
 * diagnostic on it.
 */

export interface DomainCoverage {
  status: R1AssessmentCoverage;
  skill_count: number;
  question_count: number;
  difficulty_bands: number;
  covered_skill_count: number;
  /** Every covered skill must map to ≥1 question for the bank to be usable. */
  skills_uncovered: string[];
  /** Machine-readable detail (why this status). */
  detail: string;
}

/** Minimum records for a domain to be considered operationally complete. */
export const COVERAGE_THRESHOLDS = {
  min_skills: 6,
  min_questions: 6,
  min_difficulty_bands: 2,
} as const;

/**
 * Pure coverage classifier (no I/O — unit-testable). `skills` is the domain's
 * skill code list; `questions` carries skill_code + difficulty per active
 * question. Returns the honest status and the detail line.
 */
export function classifyCoverageFromRecords(
  skills: string[],
  questions: { skill_code: string; difficulty: number }[]
): { status: R1AssessmentCoverage; detail: string } {
  const questionSkillSet = new Set(questions.map((q) => q.skill_code));
  const skillsUncovered = skills.filter((s) => !questionSkillSet.has(s));
  const difficultyBands = new Set(questions.map((q) => q.difficulty)).size;

  const skillCount = skills.length;
  const questionCount = questions.length;
  const coveredSkillCount = skills.length - skillsUncovered.length;

  if (
    skillCount >= COVERAGE_THRESHOLDS.min_skills &&
    questionCount >= COVERAGE_THRESHOLDS.min_questions &&
    difficultyBands >= COVERAGE_THRESHOLDS.min_difficulty_bands &&
    skillsUncovered.length === 0
  ) {
    return {
      status: 'complete',
      detail: `${questionCount} active questions across ${difficultyBands} difficulty bands covering ${coveredSkillCount}/${skillCount} skills.`,
    };
  }
  if (questionCount > 0) {
    return {
      status: 'partial',
      detail: `${questionCount} active questions, ${difficultyBands} difficulty bands, ${coveredSkillCount}/${skillCount} skills covered.`,
    };
  }
  if (skillCount > 0) {
    return {
      status: 'incomplete',
      detail: `${skillCount} skills registered but no active question bank.`,
    };
  }
  return {
    status: 'none',
    detail: 'No skills or questions registered for this domain.',
  };
}

export async function computeDomainCoverage(
  supabase: SupabaseClient,
  domainId: string
): Promise<DomainCoverage> {
  const [skillsRes, questionsRes] = await Promise.all([
    supabase.from('r1_domain_skills').select('code').eq('domain_id', domainId),
    supabase
      .from('r1_assessment_questions')
      .select('skill_code, difficulty')
      .eq('domain_id', domainId)
      .eq('is_active', true),
  ]);

  if (skillsRes.error) {
    return {
      status: 'none',
      skill_count: 0,
      question_count: 0,
      difficulty_bands: 0,
      covered_skill_count: 0,
      skills_uncovered: [],
      detail: `Unable to read coverage records: ${skillsRes.error.message}`,
    };
  }

  const skills = (skillsRes.data ?? []).map((s) => s.code as string);
  const questions = questionsRes.data ?? [];

  const { status, detail } = classifyCoverageFromRecords(
    skills,
    questions.map((q) => ({ skill_code: q.skill_code as string, difficulty: q.difficulty as number }))
  );

  const skillCount = skills.length;
  const questionCount = questions.length;
  const difficultyBands = new Set(questions.map((q) => q.difficulty as number)).size;
  const coveredSkillCount = skills.length - new Set(questions.map((q) => q.skill_code as string)).size;

  return {
    status,
    skill_count: skillCount,
    question_count: questionCount,
    difficulty_bands: difficultyBands,
    covered_skill_count: coveredSkillCount,
    skills_uncovered: skills.filter((s) => !new Set(questions.map((q) => q.skill_code as string)).has(s)),
    detail,
  };
}

/** A domain is runnable when its computed coverage is complete (or partial with a usable bank). */
export function coverageIsAvailable(coverage: DomainCoverage | R1AssessmentCoverage): boolean {
  if (typeof coverage === 'string') return coverage === 'complete' || coverage === 'partial';
  return coverage.status === 'complete' || coverage.status === 'partial';
}