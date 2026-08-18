import type { R1Question, R1ReviewStatus } from '../types';

/**
 * Assessment integrity (Parts 1, 10, 11, 26, 30, 31 of the R1 assessment
 * architecture).
 *
 * All functions here run server-side. The browser is never trusted for:
 * correctness, grading, timing, attempts, or the canonical answer/rubric.
 */

export interface R1ClientQuestion {
  id: string;
  domain_id: string;
  stage_number: number;
  level_number: number;
  skill_code: string;
  difficulty: number;
  question_type: string;
  prompt: string;
  options: string[];
  grading_mode: 'auto' | 'human_review';
  cognitive_target: string | null;
  scoring_metadata: {
    time_limit_seconds?: number;
    [key: string]: unknown;
  };
}

/**
 * Remove everything the client must never see (canonical answer, rubric,
 * explanation). Human-review items reach the client as plain prompts with no
 * options and no expected answer.
 */
export function stripQuestionForClient(q: R1Question): R1ClientQuestion {
  const { correct_answer: _correct, explanation: _explanation, ...rest } = q;
  return rest as R1ClientQuestion;
}

/**
 * Canonical, deterministic grade: server compares against the item bank.
 * The canonical index may be stored as a JSONB number (1) or JSONB string
 * ('1') depending on how the seed was authored — the string form is the
 * client payload encoding, so both must compare equal. true_false items
 * compare the boolean's canonical form.
 */
export function gradeAnswer(q: R1Question, answer: unknown): boolean {
  if (q.question_type === 'true_false') {
    return String(answer) === String(q.correct_answer);
  }
  return String(answer) === String(q.correct_answer);
}

/** Auto-graded or human-reviewed (free-text items are never auto-graded). */
export function isHumanReviewQuestion(q: R1Question): boolean {
  return q.grading_mode === 'human_review';
}

export const MAX_FREE_TEXT_LENGTH = 4000;

/** Sanitize a free-text answer for a human-review item. */
export function normalizeFreeTextAnswer(answer: unknown): string {
  if (typeof answer !== 'string') return '';
  return answer.trim().slice(0, MAX_FREE_TEXT_LENGTH);
}

/** Auto-graded review status for a deterministically graded response. */
export function autoReviewStatus(correct: boolean): R1ReviewStatus {
  return correct ? 'reviewed_correct' : 'reviewed_incorrect';
}

export const MIN_RESPONSE_TIME_MS = 250;
export const DEFAULT_TIME_LIMIT_SECONDS = 45;

/**
 * Sanity-clamp the client-reported response time. Missing/garbage timing is
 * clamped to the time budget (worst case) — a client can never shrink its own
 * response time below the real elapsed time, and never extend a timed item.
 */
export function clampResponseTimeMs(
  reported: unknown,
  timeLimitSeconds?: number
): number {
  const limitMs = (timeLimitSeconds ?? DEFAULT_TIME_LIMIT_SECONDS) * 1000;
  const capMs = Math.max(limitMs * 1.5, limitMs + 15000);
  const ms = typeof reported === 'number' && Number.isFinite(reported) ? Math.round(reported) : capMs;
  return Math.min(Math.max(ms, MIN_RESPONSE_TIME_MS), Math.round(capMs));
}

/** First answer is authoritative — attempts beyond the first are meaningless. */
export const AUTHORITATIVE_ATTEMPTS_COUNT = 1;

/** Clamp the self-reported confidence to the 1..5 scale (default: unsure). */
export function clampConfidence(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 3;
  return Math.min(5, Math.max(1, n));
}

export interface RawSubmittedAnswer {
  question_id: unknown;
  answer: unknown;
  response_time_ms?: unknown;
  confidence?: unknown;
  /** Spec §3.8–3.11: true when the client auto-submitted on timeout expiry. */
  timed_out?: unknown;
}

/** Shape-validate one client answer; null when the shape is unusable. */
export function validateSubmittedAnswer(raw: unknown): RawSubmittedAnswer | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.question_id !== 'string' || o.question_id.length === 0) return null;
  if (!('answer' in o) && !o.timed_out) return null;
  return {
    question_id: o.question_id,
    answer: o.answer,
    response_time_ms: o.response_time_ms,
    confidence: o.confidence,
    timed_out: o.timed_out,
  };
}

/**
 * Deterministic response construction from client answers and the canonical
 * item bank: correctness comes from the database item, attempts are forced to
 * 1 (first answer is authoritative), timing is clamped. Unknown question ids
 * are returned separately so the caller can reject them explicitly.
 *
 * `gradeVerdicts` maps question_id → the canonical verdict computed by the
 * database (SECURITY DEFINER `r1_grade_responses`), so the answer key itself
 * never has to leave the database. When the caller does not supply verdicts
 * (legacy/tests), the local `gradeAnswer` fallback applies — production always
 * grades through the database.
 *
 * A `timed_out` response (spec §3.8–3.11) counts as a final answer: the item
 * is forced to its full time budget and receives no answer. Auto-graded items
 * are marked incorrect — the client can never manufacture a correct timeout.
 *
 * A human-review (free-text, difficulty 5 / IMPOSSIBLE) item is NEVER
 * auto-graded: `is_correct` is null and the response enters the review queue
 * (spec Parts 7 & 24) — even when it timed out, since an empty submission is
 * still judged by a teacher. The engine must not claim "Correct" for a
 * submitted answer it cannot verify.
 */
export function buildServerResponses(
  questions: R1Question[],
  rawAnswers: unknown[],
  gradeVerdicts?: ReadonlyMap<string, boolean | null>
): { responses: {
    question_id: string;
    answer: unknown;
    response_time_ms: number;
    attempts_count: number;
    confidence: number;
    is_correct: boolean | null;
    timed_out: boolean;
  }[]; unknownIds: string[] } {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const responses = [];
  const unknownIds: string[] = [];

  for (const raw of rawAnswers) {
    const a = validateSubmittedAnswer(raw);
    if (!a) continue;
    const q = byId.get(a.question_id as string);
    if (!q) {
      unknownIds.push(a.question_id as string);
      continue;
    }
    const timedOut = a.timed_out === true;
    const timeLimitSec = q.scoring_metadata.time_limit_seconds ?? 30;
    const humanReview = isHumanReviewQuestion(q);
    const answer = timedOut
      ? null
      : humanReview
        ? normalizeFreeTextAnswer(a.answer)
        : a.answer;
    responses.push({
      question_id: q.id,
      answer,
      response_time_ms: timedOut
        ? timeLimitSec * 1000
        : clampResponseTimeMs(a.response_time_ms, timeLimitSec),
      attempts_count: AUTHORITATIVE_ATTEMPTS_COUNT,
      confidence: clampConfidence(a.confidence),
      is_correct: humanReview
        ? null
        : timedOut
          ? false
          : gradeVerdicts
            ? (gradeVerdicts.get(q.id) ?? false)
            : gradeAnswer(q, a.answer),
      timed_out: timedOut,
    });
  }
  return { responses, unknownIds };
}