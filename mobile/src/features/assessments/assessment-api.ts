/**
 * Assessment cycles — the native client for `/api/r1/assessments`.
 *
 * The server owns the item bank, grading, cycle windows and progression; this
 * module only maps the wire shape (snake_case) into the screen's camelCase
 * types. Nothing here computes a score or decides an advancement.
 */

import type { MessageKey } from '@/lib/i18n/messages';

import { r1Fetch } from '@/features/shared/r1fetch';

const BASE = '/api/r1/assessments';

export type CycleType = 'weekly' | 'monthly' | 'yearly';
export type CycleStatus = 'none' | 'open' | 'completed';

export interface AssessmentCycle {
  cycleType: CycleType;
  /** The period this row belongs to, e.g. `2026-W47`. */
  cycleKey: string;
  /** The period that is open right now. */
  currentKey: string;
  status: CycleStatus;
  score: number | null;
  passed: boolean | null;
  attemptId: string | null;
  completedAt: string | null;
}

export interface AssessmentDomain {
  id: string;
  name: string;
  slug: string;
}

export interface AssessmentOverview {
  domain: AssessmentDomain | null;
  cycles: AssessmentCycle[];
}

/** A question as the server is willing to show it — never the answer key. */
export interface ClientQuestion {
  id: string;
  questionType: string;
  prompt: string;
  options: string[];
  gradingMode: 'auto' | 'human_review';
  /** Per-item time budget, in seconds, when the item bank sets one. */
  timeLimitSeconds: number | null;
}

export interface StartedAssessment {
  resuming: boolean;
  assessmentId: string;
  attemptId: string;
  cycleType: CycleType;
  cycleKey: string;
  questions: ClientQuestion[];
  passMark: number | null;
}

export interface SubmittedAnswer {
  questionId: string;
  answer: unknown;
  responseTimeMs: number;
  attemptsCount: number;
  confidence: number;
}

export interface AssessmentResult {
  score: number;
  correct: number;
  total: number;
  passed: boolean;
  /** `none`, `level_up` or `stage_up` — the engine's verdict. */
  decision: string;
  fromLevel: number;
  toLevel: number;
  toStage: number;
  reasons: string[];
  mastery: number;
  milestone: string;
  /** New XP total, or null when no award was made. */
  xpAwarded: number | null;
}

export type SubmitOutcome =
  | { complete: false; remaining: number }
  | { complete: true; result: AssessmentResult };

interface RawCycle {
  cycle_type?: string;
  cycle_key?: string;
  current_key?: string;
  status?: string;
  score?: number | null;
  passed?: boolean | null;
  attempt_id?: string | null;
  completed_at?: string | null;
}

interface RawQuestion {
  id?: string;
  question_type?: string;
  prompt?: string;
  options?: string[] | null;
  grading_mode?: string;
  scoring_metadata?: { time_limit_seconds?: unknown } | null;
}

function toCycleType(value: unknown): CycleType {
  return value === 'monthly' || value === 'yearly' ? value : 'weekly';
}

function toCycleStatus(value: unknown): CycleStatus {
  return value === 'open' || value === 'completed' ? value : 'none';
}

function toQuestion(raw: RawQuestion): ClientQuestion | null {
  if (!raw || typeof raw.id !== 'string' || typeof raw.prompt !== 'string') return null;
  const limit = raw.scoring_metadata?.time_limit_seconds;
  return {
    id: raw.id,
    questionType: raw.question_type ?? 'multiple_choice',
    prompt: raw.prompt,
    options: Array.isArray(raw.options) ? raw.options.filter((o): o is string => typeof o === 'string') : [],
    gradingMode: raw.grading_mode === 'human_review' ? 'human_review' : 'auto',
    timeLimitSeconds: typeof limit === 'number' && Number.isFinite(limit) ? limit : null,
  };
}

/** `GET /api/r1/assessments` — the three cycle windows for this learner. */
export async function getAssessmentOverview(signal?: AbortSignal): Promise<AssessmentOverview> {
  const payload = await r1Fetch<{
    domain?: AssessmentDomain | null;
    cycles?: RawCycle[] | null;
  }>(BASE, { signal });

  return {
    domain: payload.domain ?? null,
    cycles: (payload.cycles ?? []).map((row) => ({
      cycleType: toCycleType(row.cycle_type),
      cycleKey: row.cycle_key ?? '',
      currentKey: row.current_key ?? '',
      status: toCycleStatus(row.status),
      score: typeof row.score === 'number' ? row.score : null,
      passed: typeof row.passed === 'boolean' ? row.passed : null,
      attemptId: typeof row.attempt_id === 'string' ? row.attempt_id : null,
      completedAt: typeof row.completed_at === 'string' ? row.completed_at : null,
    })),
  };
}

/**
 * `POST /api/r1/assessments` — start, or resume, one cycle's attempt.
 *
 * Starting is rate-limited on the server and a completed cycle answers 409, so
 * the caller treats a rejected start as a real verdict rather than a retry.
 */
export async function startAssessment(
  cycleType: CycleType,
  signal?: AbortSignal,
): Promise<StartedAssessment> {
  const payload = await r1Fetch<{
    resuming?: boolean;
    assessment_id?: string;
    attempt_id?: string;
    cycle_type?: string;
    cycle_key?: string;
    questions?: RawQuestion[] | null;
    pass_mark?: number | null;
  }>(BASE, {
    method: 'POST',
    body: { cycle_type: cycleType },
    signal,
  });

  return {
    resuming: Boolean(payload.resuming),
    assessmentId: payload.assessment_id ?? '',
    attemptId: payload.attempt_id ?? '',
    cycleType: toCycleType(payload.cycle_type ?? cycleType),
    cycleKey: payload.cycle_key ?? '',
    questions: (payload.questions ?? [])
      .map(toQuestion)
      .filter((q): q is ClientQuestion => q !== null),
    passMark: typeof payload.pass_mark === 'number' ? payload.pass_mark : null,
  };
}

/**
 * `POST /api/r1/assessments/submit` — grade the attempt.
 *
 * `complete: false` is a normal answer, not an error: it means some responses
 * were stored but the attempt still has unanswered items. The screen sends
 * every answer in one request, so this normally only happens after a partial
 * failure; it is still surfaced honestly.
 */
export async function submitAssessment(
  attemptId: string,
  answers: SubmittedAnswer[],
  signal?: AbortSignal,
): Promise<SubmitOutcome> {
  const payload = await r1Fetch<{
    complete?: boolean;
    remaining?: number;
    result?: {
      score?: number;
      correct?: number;
      total?: number;
      passed?: boolean;
      decision?: string;
      from_level?: number;
      to_level?: number;
      to_stage?: number;
      reasons?: string[] | null;
      mastery?: number;
      milestone?: string;
      xp_awarded?: number | null;
    } | null;
  }>(`${BASE}/submit`, {
    method: 'POST',
    body: {
      attempt_id: attemptId,
      answers: answers.map((a) => ({
        question_id: a.questionId,
        answer: a.answer,
        response_time_ms: a.responseTimeMs,
        attempts_count: a.attemptsCount,
        confidence: a.confidence,
      })),
    },
    signal,
  });

  if (!payload.complete || !payload.result) {
    return { complete: false, remaining: Math.max(0, payload.remaining ?? 0) };
  }

  const r = payload.result;
  return {
    complete: true,
    result: {
      score: r.score ?? 0,
      correct: r.correct ?? 0,
      total: r.total ?? 0,
      passed: Boolean(r.passed),
      decision: r.decision ?? 'none',
      fromLevel: r.from_level ?? 1,
      toLevel: r.to_level ?? 1,
      toStage: r.to_stage ?? 1,
      reasons: Array.isArray(r.reasons) ? r.reasons.filter((x): x is string => typeof x === 'string') : [],
      mastery: r.mastery ?? 0,
      milestone: r.milestone ?? '',
      xpAwarded: typeof r.xp_awarded === 'number' ? r.xp_awarded : null,
    },
  };
}

/**
 * Cycle endpoints answer with a status the learner can act on; map the useful
 * ones to specific copy instead of the generic network message.
 */
export function assessmentErrorKey(error: {
  status?: number;
  messageKey: MessageKey;
}): MessageKey {
  switch (error.status) {
    case 409:
      return 'assessments.error.alreadyCompleted';
    case 404:
      return 'assessments.error.noQuestions';
    case 429:
      return 'assessments.error.rateLimited';
    case 503:
      return 'assessments.error.unavailable';
    default:
      return error.messageKey;
  }
}
