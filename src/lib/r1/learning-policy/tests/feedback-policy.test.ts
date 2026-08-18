import { describe, expect, it } from 'vitest';
import {
  FEEDBACK_ACTIONS,
  classifyError,
  feedbackAction,
  feedbackLevelFor,
} from '@/lib/r1/learning-policy/feedback-policy';

describe('error classification (deterministic, evidence only)', () => {
  it('classifies a timeout as time pressure', () => {
    expect(
      classifyError({ correct: false, timedOut: true, attemptsCount: 1 })
    ).toBe('time_pressure');
  });

  it('classifies repeated attempts as procedural errors', () => {
    expect(classifyError({ correct: false, attemptsCount: 2 })).toBe('procedural_error');
  });

  it('classifies confident fast misses as careless errors', () => {
    expect(
      classifyError({ correct: false, attemptsCount: 1, confidenceRating: 5 })
    ).toBe('careless_error');
  });

  it('classifies plain misses as knowledge gaps', () => {
    expect(classifyError({ correct: false, attemptsCount: 1, confidenceRating: 2 })).toBe(
      'knowledge_gap'
    );
  });

  it('uses the pipeline label for retrieval and transfer failures', () => {
    expect(classifyError({ correct: false, attemptsCount: 1, context: 'retrieval' })).toBe(
      'retrieval_failure'
    );
    expect(classifyError({ correct: false, attemptsCount: 1, context: 'transfer' })).toBe(
      'transfer_failure'
    );
  });
});

describe('feedback mapping', () => {
  it('levels follow the feedback_detail parameter', () => {
    expect(feedbackLevelFor(0.1)).toBe('brief');
    expect(feedbackLevelFor(0.5)).toBe('stepwise');
    expect(feedbackLevelFor(0.9)).toBe('diagnostic');
  });

  it('every error type has a concrete instructional action', () => {
    for (const type of Object.keys(FEEDBACK_ACTIONS) as (keyof typeof FEEDBACK_ACTIONS)[]) {
      expect(FEEDBACK_ACTIONS[type].length).toBeGreaterThan(10);
      const mapped = feedbackAction(type, 0.6);
      expect(mapped.action).toBe(FEEDBACK_ACTIONS[type]);
      expect(mapped.level).toBe('stepwise');
    }
  });
});