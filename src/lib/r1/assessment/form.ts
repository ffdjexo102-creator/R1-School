import { isHumanReviewQuestion } from './integrity';
import type { R1Question } from '../types';

/**
 * Deterministic diagnostic form construction (spec Parts 5, 6, 27).
 *
 * Every domain's Welcome Experience diagnostic presents EXACTLY FIVE
 * questions drawn from a BOUNDED, deterministic ladder:
 *
 *   - one question per tier 1..4 (EASY, STABLE, MEDIUM, HARD);
 *   - a fifth "stretch" question — the next-best item, preferring HARD,
 *     then MEDIUM, STABLE, EASY (deterministic, never difficulty 5);
 *   - the IMPOSSIBLE (difficulty 5) tier is reserved for cycle and tower
 *     assessments and NEVER appears randomly in the Welcome Experience —
 *     a fresh student must not meet a research-level capstone in their
 *     first diagnostic, no matter what the item bank contains;
 *   - the whole form is bounded by the learner's stage window: only items
 *     whose skill sits at stage_number <= declaredStage (or <= 2 when no
 *     stage is declared) are eligible, so the diagnostic can challenge the
 *     student without ever jumping to content far beyond where they are.
 *
 * The bank may hold many more items (1,660 across the 40 domains); the form
 * is the canonical five, selected deterministically so identical databases
 * always produce identical diagnostics:
 *
 *  - per difficulty tier, the chosen item is the one whose skill sits
 *    earliest in the domain's stage/level order, tie-broken by skill code
 *    then prompt (content-derived, stable across databases);
 *  - the fifth slot is filled from the remaining eligible items sorted by
 *    descending difficulty (stretch-first), again earliest stage/level;
 *  - no Math.random(), no session state, no LLM.
 *
 * The selected question ids are persisted on the attempt
 * (`r1_assessment_attempts.question_ids`), so refresh/resume/submit always
 * use the same form even if the bank changes later.
 */

export const DIAGNOSTIC_FORM_SIZE = 5;

/** Welcome Experience tiers — the IMPOSSIBLE (5) tier is deliberately absent. */
export const DIAGNOSTIC_TIERS = [1, 2, 3, 4] as const;

/** Stage ceiling applied when the learner declared no starting stage. */
export const WELCOME_DEFAULT_STAGE_CEILING = 2;

export interface DiagnosticFormOptions {
  /** Self-declared starting stage (1..6). Only items at stages 1..declaredStage
   *  are eligible. Omit/null → the default ceiling applies. */
  declaredStage?: number | null;
}

function sortKey(q: R1Question): string {
  return [
    q.stage_number,
    q.level_number,
    q.skill_code,
    q.prompt,
    q.id,
  ].join('|');
}

/** Deterministic comparator: human-review first, then stage/level, then content. */
function compareForTier(a: R1Question, b: R1Question): number {
  const aHuman = isHumanReviewQuestion(a) ? 0 : 1;
  const bHuman = isHumanReviewQuestion(b) ? 0 : 1;
  if (aHuman !== bHuman) return aHuman - bHuman;
  return sortKey(a).localeCompare(sortKey(b));
}

/**
 * Pick the canonical five-question Welcome Experience diagnostic form from an
 * active item bank, bounded by the declared stage window.
 * Returns up to five questions; never a difficulty-5 (IMPOSSIBLE) item.
 * Deterministic: same bank + same options in → same form out.
 */
export function selectDiagnosticForm(
  questions: R1Question[],
  options: DiagnosticFormOptions = {}
): R1Question[] {
  const declared =
    typeof options.declaredStage === 'number'
      ? Math.min(Math.max(Math.round(options.declaredStage), 1), 6)
      : null;
  const ceiling = declared ?? WELCOME_DEFAULT_STAGE_CEILING;
  const eligible = questions.filter(
    (q) => q.stage_number <= ceiling && q.difficulty >= 1 && q.difficulty <= 4
  );

  const picked: R1Question[] = [];
  const pickedIds = new Set<string>();
  const pick = (q: R1Question) => {
    if (pickedIds.has(q.id)) return;
    pickedIds.add(q.id);
    picked.push(q);
  };

  // One per tier 1..4 — deterministic, earliest stage/level, tie-broken by
  // skill code then prompt. A tier with no eligible item is skipped.
  for (const tier of DIAGNOSTIC_TIERS) {
    const candidates = eligible.filter((q) => q.difficulty === tier);
    if (candidates.length === 0) continue;
    candidates.sort(compareForTier);
    pick(candidates[0]);
  }

  // Fill to exactly five with the next-best stretch items: HARD first, then
  // MEDIUM, STABLE, EASY — never a difficulty-5 item.
  if (picked.length < DIAGNOSTIC_FORM_SIZE) {
    const rest = eligible
      .filter((q) => !pickedIds.has(q.id))
      .sort((a, b) => b.difficulty - a.difficulty || compareForTier(a, b));
    for (const q of rest) {
      if (picked.length >= DIAGNOSTIC_FORM_SIZE) break;
      pick(q);
    }
  }

  return picked;
}

/** True when the form is a usable Welcome diagnostic: five items, none
 *  IMPOSSIBLE, no duplicates. */
export function isCompleteDiagnosticForm(form: R1Question[]): boolean {
  return (
    form.length === DIAGNOSTIC_FORM_SIZE &&
    form.every((q) => q.difficulty >= 1 && q.difficulty <= 4)
  );
}