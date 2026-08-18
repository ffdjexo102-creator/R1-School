import { PROGRESSION_CONFIG, type CycleType } from './config';
import { overallMastery } from '@/lib/r1/scoring';
import type { R1Question, R1Response } from '@/lib/r1/types';

/**
 * Deterministic assessment-cycle builder (weekly / monthly / yearly).
 *
 * Every cycle:
 *  - draws ONLY from the existing active item bank (r1_assessment_questions);
 *  - is deterministic — the same state yields the same questions (stable
 *    sort keys, no randomness);
 *  - prioritises retrieval evidence: due reviews first, then weak skills,
 *    then the current stage/level, then transfer items from earlier stages;
 *  - returns a fixed size per cycle type (config.assessment).
 */

export interface AssessmentContext {
  stageNumber: number;
  levelNumber: number;
  levelsPerStage: number;
  /** skill codes whose next_review_at is due (spacing policy). */
  dueSkillCodes?: string[];
  /** skill codes with mastery below the weak threshold. */
  weakSkillCodes?: string[];
  /** skill codes seen recently (interleaving). */
  recentSkillCodes?: string[];
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Deterministic ISO week key, e.g. `2026-W33` (UTC). */
export function cycleKey(type: CycleType, date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  if (type === 'weekly') {
    const day = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - day + 3); // Thursday of this week
    const isoYear = d.getUTCFullYear();
    const jan1 = Date.UTC(isoYear, 0, 1);
    const week = Math.floor((d.getTime() - jan1) / 604800000) + 1;
    return `${isoYear}-W${String(week).padStart(2, '0')}`;
  }
  if (type === 'monthly') {
    const m = date.getUTCMonth() + 1;
    return `${date.getUTCFullYear()}-${String(m).padStart(2, '0')}`;
  }
  return String(date.getUTCFullYear());
}

export interface AssessmentPlan {
  cycleType: CycleType;
  cycleKey: string;
  questions: R1Question[];
  passMark: number;
  composition: {
    dueReview: number;
    weakSkill: number;
    currentStage: number;
    transfer: number;
  };
}

function sortKey(q: R1Question): string {
  return [q.stage_number, q.level_number, q.skill_code, q.difficulty, q.id]
    .map((v) => String(v).padStart(12, '0'))
    .join('|');
}

/**
 * Rank a question for a cycle. Lower = higher priority.
 * Buckets: 0 = due review, 1 = weak skill, 2 = current stage/level,
 * 3 = current stage, 4 = earlier stage (transfer), 5 = anything else.
 */
function rankQuestion(q: R1Question, ctx: AssessmentContext, preferEarlier: boolean): number {
  const due = ctx.dueSkillCodes?.includes(q.skill_code) ?? false;
  const weak = ctx.weakSkillCodes?.includes(q.skill_code) ?? false;
  const inStage = q.stage_number === ctx.stageNumber;
  const inLevel = inStage && q.level_number === ctx.levelNumber;
  const earlier = q.stage_number < ctx.stageNumber;

  if (due && inLevel) return 0;
  if (due && inStage) return 1;
  if (weak && inLevel) return 2;
  if (weak && inStage) return 3;
  if (inLevel) return 4;
  if (inStage) return 5;
  if (earlier && preferEarlier) return 6;
  return 7;
}

function select(
  questions: R1Question[],
  size: number,
  ctx: AssessmentContext,
  preferEarlier: boolean
): R1Question[] {
  const sorted = [...questions].sort((a, b) => {
    const ra = rankQuestion(a, ctx, preferEarlier);
    const rb = rankQuestion(b, ctx, preferEarlier);
    if (ra !== rb) return ra - rb;
    return sortKey(a) < sortKey(b) ? -1 : 1;
  });
  return sorted.slice(0, Math.min(size, sorted.length));
}

export function buildAssessmentPlan(
  cycleType: CycleType,
  questions: R1Question[],
  ctx: AssessmentContext
): AssessmentPlan {
  const { size, pass_mark } = PROGRESSION_CONFIG.assessment[cycleType];
  const active = questions.filter((q) => (q as R1Question & { is_active?: boolean }).is_active !== false);
  const key = cycleKey(cycleType);

  if (cycleType === 'weekly') {
    const picked = select(active, size, ctx, false);
    return {
      cycleType,
      cycleKey: key,
      questions: picked,
      passMark: pass_mark,
      composition: {
        dueReview: picked.filter((q) => ctx.dueSkillCodes?.includes(q.skill_code)).length,
        weakSkill: picked.filter((q) => ctx.weakSkillCodes?.includes(q.skill_code)).length,
        currentStage: picked.filter((q) => q.stage_number === ctx.stageNumber).length,
        transfer: picked.filter((q) => q.stage_number < ctx.stageNumber).length,
      },
    };
  }

  // Monthly (~60% current stage / ~40% earlier) and yearly (~50% transfer)
  // share the same two-pool strategy with different transfer targets.
  const targetTransfer =
    cycleType === 'monthly'
      ? Math.floor(size * 0.4)
      : Math.min(size, Math.floor(size * 0.5));
  const earlier = active.filter((q) => q.stage_number < ctx.stageNumber);
  const fromEarlier = select(earlier, targetTransfer, ctx, true);
  const current = active.filter((q) => q.stage_number === ctx.stageNumber);
  const fromCurrent = select(current, size - fromEarlier.length, ctx, false);
  const picked = [...fromEarlier, ...fromCurrent].sort((a, b) =>
    sortKey(a) < sortKey(b) ? -1 : 1
  );
  return {
    cycleType,
    cycleKey: key,
    questions: picked,
    passMark: pass_mark,
    composition: {
      dueReview: picked.filter((q) => ctx.dueSkillCodes?.includes(q.skill_code)).length,
      weakSkill: picked.filter((q) => ctx.weakSkillCodes?.includes(q.skill_code)).length,
      currentStage: picked.filter((q) => q.stage_number === ctx.stageNumber).length,
      transfer: picked.filter((q) => q.stage_number < ctx.stageNumber).length,
    },
  };
}

export interface AssessmentResult {
  pct: number;
  correct: number;
  total: number;
  passed: boolean;
}

/**
 * Score a completed assessment deterministically. Only auto-graded
 * (verdict non-null) responses count toward the score; human-review items
 * simply don't contribute until a teacher verdict exists.
 */
export function scoreAssessment(
  questions: R1Question[],
  responses: R1Response[],
  passMark = PROGRESSION_CONFIG.assessment.weekly.pass_mark
): AssessmentResult {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const graded = responses.filter((r) => r.is_correct != null && byId.has(r.question_id));
  const correct = graded.filter((r) => r.is_correct === true).length;
  const total = graded.length;
  const pct = total === 0 ? 0 : Math.round((correct / total) * 100);
  return {
    pct,
    correct,
    total,
    passed: total > 0 && pct >= passMark,
  };
}

/** Overall mastery observation (reuses the R1 deterministic scoring). */
export function assessmentMastery(questions: R1Question[], responses: R1Response[]): number {
  return overallMastery(questions, responses);
}

export { clamp };