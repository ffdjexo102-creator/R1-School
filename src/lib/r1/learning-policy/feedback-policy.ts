/**
 * Feedback policy — deterministic error classification and feedback mapping.
 *
 * The engine only classifies errors it has evidence for. Without extra
 * signals, a wrong answer is a knowledge gap; repeated attempts are
 * procedural errors; confident fast misses are careless errors; timeouts are
 * time pressure. Retrieval/transfer failures must be LABELLED by the pipeline
 * (the item's cognitive target) — the classifier never guesses them.
 *
 * Feedback depth follows the feedback_detail parameter (brief → stepwise →
 * diagnostic) and every error type maps to a concrete instructional response.
 */

import type { R1ErrorType } from './types';

export interface ErrorEvidence {
  correct: boolean;
  timedOut?: boolean;
  /** attempts_count from the answer (>= 2 means the learner already iterated). */
  attemptsCount: number;
  /** 1..5 self-reported confidence. */
  confidenceRating?: number;
  /** Pipeline knowledge: the item was a retrieval check / transfer item. */
  context?: 'retrieval' | 'transfer';
}

/** Deterministic error classification from measured evidence only. */
export function classifyError(e: ErrorEvidence): R1ErrorType {
  if (e.correct) throw new Error('classifyError expects an incorrect response');
  if (e.timedOut) return 'time_pressure';
  if (e.context === 'retrieval') return 'retrieval_failure';
  if (e.context === 'transfer') return 'transfer_failure';
  if (e.attemptsCount >= 2) return 'procedural_error';
  if (typeof e.confidenceRating === 'number' && e.confidenceRating >= 4) {
    return 'careless_error';
  }
  return 'knowledge_gap';
}

export type R1FeedbackLevel = 'brief' | 'stepwise' | 'diagnostic';

export function feedbackLevelFor(feedbackDetail: number): R1FeedbackLevel {
  if (feedbackDetail < 0.35) return 'brief';
  if (feedbackDetail < 0.7) return 'stepwise';
  return 'diagnostic';
}

/** Concrete instructional response per error type (LLM executes this verbatim). */
export const FEEDBACK_ACTIONS: Record<R1ErrorType, string> = {
  knowledge_gap:
    'Re-teach the missing concept, show one worked example, then ask for a new attempt.',
  misconception:
    'Expose the misconception directly, contrast it with the correct model, then re-attempt.',
  procedural_error:
    'Trace the procedure step by step and pinpoint the exact failing step.',
  careless_error:
    'Ask for a verification pass: re-check every line before finalising.',
  retrieval_failure:
    'Give a retrieval cue, then schedule an earlier review of this skill.',
  transfer_failure:
    'Show the same structure in a familiar context, then one near-transfer item.',
  time_pressure:
    'Lower time pressure: fewer items, more time, stopwatch off.',
  unknown:
    'Give general corrective feedback with a worked trace of the correct solution.',
};

export function feedbackAction(errorType: R1ErrorType, feedbackDetail: number): {
  level: R1FeedbackLevel;
  action: string;
} {
  return { level: feedbackLevelFor(feedbackDetail), action: FEEDBACK_ACTIONS[errorType] };
}