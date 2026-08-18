import { PROGRESSION_CONFIG, type ProjectEvidence } from './config';

/**
 * Deterministic evaluation → XP mapping.
 *
 * MUST mirror `public.evaluation_xp` in migration 20260815000002 — keep in
 * sync. Base XP = FLOOR(score / 10), plus a tier bonus:
 *   score 50-79  → +5   (passing work)
 *   score 80-94  → +15  (strong work)
 *   score 95-100 → +30  (exceptional work)
 */
export function evaluationXp(score: number): number {
  const clamped = Math.max(0, Math.min(100, Math.floor(score)));
  const base = Math.floor(clamped / 10);
  const bonus =
    clamped >= 95 ? 30 : clamped >= 80 ? 15 : clamped >= 50 ? 5 : 0;
  return Math.max(0, base + bonus);
}

/** XP ledger source types that award_xp accepts (whitelist mirror). */
export const XP_SOURCE_TYPES = [
  'diagnostic_completion',
  'weekly_assessment',
  'monthly_assessment',
  'yearly_assessment',
  'quiz_completion',
  'lesson_completion',
  'exercise_completion',
  'certification_pass',
] as const;

export type XpSourceType = (typeof XP_SOURCE_TYPES)[number];

export function isXpSourceType(value: string): value is XpSourceType {
  return (XP_SOURCE_TYPES as readonly string[]).includes(value);
}

/** Deterministic reward for an action (mirrors PROGRESSION_CONFIG.xp). */
export function xpForAction(sourceType: XpSourceType): number {
  return PROGRESSION_CONFIG.xp[sourceType];
}

/**
 * Classify the strength of a project's evaluated evidence from its scores.
 * The highest evaluation wins; no evaluation → 'none'.
 */
export function projectEvidenceFromScores(scores: (number | null | undefined)[]): ProjectEvidence {
  const evaluated = (scores ?? []).filter((s): s is number => typeof s === 'number' && s >= 0);
  if (evaluated.length === 0) return 'none';
  const best = Math.max(...evaluated);
  if (best >= 95) return 'exceptional';
  if (best >= 85) return 'strong';
  if (best >= 70) return 'acceptable';
  return 'none';
}