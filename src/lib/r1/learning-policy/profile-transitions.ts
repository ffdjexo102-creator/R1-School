/**
 * Profile transitions — evidence-gated, explainable learner profile changes.
 *
 * A profile is a dynamic estimate, never a label: transitions happen only
 * when a NEW classification has enough evidence (minimum number of progress
 * events since the last classification), decent match and confidence, and no
 * ambiguity. Every transition records WHY — the learner and teacher can read
 * the reason. No overfitting: a single quiz result never flips a profile.
 */

import type { R1ProfileClassification, R1ProfileCode } from '../types';
import type { R1ProfileTransitionRecord, R1TransitionTrigger } from './types';

/** Minimum progress events between two classifications. */
export const MIN_TRANSITION_EVIDENCE = 3;
/** Minimum confidence for a transition-driving classification. */
export const MIN_TRANSITION_CONFIDENCE = 0.5;
/** Minimum match score for a transition-driving classification. */
export const MIN_TRANSITION_MATCH = 0.6;

export interface TransitionInput {
  current: R1ProfileCode | null;
  observed: R1ProfileClassification;
  /** Number of progress events since the previous classification. */
  evidenceCount: number;
}

export function shouldTransition(input: TransitionInput): boolean {
  const { current, observed, evidenceCount } = input;
  if (observed.status !== 'classified' || !observed.profile) return false;
  if (observed.profile === current) return false;
  if (evidenceCount < MIN_TRANSITION_EVIDENCE) return false;
  if (observed.ambiguity) return false;
  if (observed.confidence < MIN_TRANSITION_CONFIDENCE) return false;
  if (observed.match_score < MIN_TRANSITION_MATCH) return false;
  return true;
}

export function buildTransitionRecord(input: TransitionInput): R1ProfileTransitionRecord {
  const observed = input.observed;
  if (observed.status !== 'classified' || !observed.profile) {
    throw new Error('Cannot build a transition from an unclassified observation');
  }
  const trigger: R1TransitionTrigger = input.current ? 'reclassification' : 'reassessment';
  const from = input.current ? input.current : null;
  const candidateLine = observed.candidates
    .slice(0, 3)
    .map((c) => `${c.profile} (match ${c.match_score})`)
    .join(', ');
  const reason = `${input.evidenceCount} recent observations reclassified the learner` +
    ` from ${from ?? 'none'} to ${observed.profile}: match ${observed.match_score}, ` +
    `confidence ${observed.confidence}${observed.ambiguity ? ' (ambiguous)' : ''}. ` +
    `Candidates: ${candidateLine}.`;
  return {
    from_profile: from,
    to_profile: observed.profile,
    trigger,
    reason,
    evidence: {
      evidence_count: input.evidenceCount,
      match_score: observed.match_score,
      confidence: observed.confidence,
      measured_dimensions: observed.measured_dimensions,
      candidates: observed.candidates,
    },
    confidence: observed.confidence,
  };
}