import { describe, expect, it } from 'vitest';
import {
  MIN_TRANSITION_CONFIDENCE,
  MIN_TRANSITION_EVIDENCE,
  buildTransitionRecord,
  shouldTransition,
} from '@/lib/r1/learning-policy/profile-transitions';
import { getProfileDef } from '@/lib/r1/profiles/profiles';
import type { R1ProfileClassification } from '@/lib/r1/types';

function observed(profile: R1ProfileClassification['profile'], opts?: Partial<R1ProfileClassification>): R1ProfileClassification {
  return {
    status: 'classified',
    profile,
    name: profile ? getProfileDef(profile).name : null,
    match_score: 0.85,
    confidence: 0.75,
    measured_dimensions: 5,
    candidates: [],
    ambiguity: false,
    ...opts,
  };
}

describe('profile transitions — evidence-gated', () => {
  it('never transitions without enough evidence (no overfitting)', () => {
    expect(
      shouldTransition({ current: 'balanced_adaptive', observed: observed('retrieval_reinforcer'), evidenceCount: 1 })
    ).toBe(false);
  });

  it('never transitions to the same profile', () => {
    expect(
      shouldTransition({ current: 'retrieval_reinforcer', observed: observed('retrieval_reinforcer'), evidenceCount: 10 })
    ).toBe(false);
  });

  it('never transitions on an ambiguous classification', () => {
    expect(
      shouldTransition({
        current: 'balanced_adaptive',
        observed: observed('retrieval_reinforcer', { ambiguity: true }),
        evidenceCount: 10,
      })
    ).toBe(false);
  });

  it('never transitions on weak confidence or match', () => {
    expect(
      shouldTransition({
        current: 'balanced_adaptive',
        observed: observed('retrieval_reinforcer', { confidence: MIN_TRANSITION_CONFIDENCE - 0.05 }),
        evidenceCount: 10,
      })
    ).toBe(false);
    expect(
      shouldTransition({
        current: 'balanced_adaptive',
        observed: observed('retrieval_reinforcer', { match_score: 0.5 }),
        evidenceCount: 10,
      })
    ).toBe(false);
  });

  it('transitions only when evidence, confidence, match and clarity align', () => {
    expect(
      shouldTransition({
        current: 'balanced_adaptive',
        observed: observed('retrieval_reinforcer'),
        evidenceCount: MIN_TRANSITION_EVIDENCE,
      })
    ).toBe(true);
  });

  it('treats an unclassified observation as never transitionable', () => {
    expect(
      shouldTransition({
        current: 'retrieval_reinforcer',
        observed: {
          status: 'insufficient_evidence',
          profile: null,
          name: null,
          match_score: 0,
          confidence: 0,
          measured_dimensions: 1,
          candidates: [],
          ambiguity: false,
        },
        evidenceCount: 10,
      })
    ).toBe(false);
  });
});

describe('transition records — explainable', () => {
  it('builds a record with a human-readable reason and the evidence trace', () => {
    const record = buildTransitionRecord({
      current: 'balanced_adaptive',
      observed: observed('retrieval_reinforcer'),
      evidenceCount: 7,
    });
    expect(record.from_profile).toBe('balanced_adaptive');
    expect(record.to_profile).toBe('retrieval_reinforcer');
    expect(record.trigger).toBe('reclassification');
    expect(record.reason).toContain('7 recent observations');
    expect(record.reason).toContain('retrieval_reinforcer');
    expect(record.reason).toContain('match 0.85');
    expect(record.evidence).toHaveProperty('evidence_count');
    expect(record.confidence).toBe(0.75);
  });

  it('marks a first classification as a reassessment', () => {
    const record = buildTransitionRecord({
      current: null,
      observed: observed('deep_reasoner'),
      evidenceCount: 6,
    });
    expect(record.trigger).toBe('reassessment');
    expect(record.from_profile).toBeNull();
  });
});