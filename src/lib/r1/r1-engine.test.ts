import { describe, expect, it } from 'vitest';
import { mergeProfile } from '@/lib/r1/profile';
import { computePlacement, levelFromMastery } from '@/lib/r1/placement';
import { applyMasteryObservation, isMasteryObservation, masteryLevelAfterObservation } from '@/lib/r1/adaptation';
import { buildStrategy } from '@/lib/r1/strategy';
import { buildPath } from '@/lib/r1/path';
import { computeAttemptScores, stageMastery } from '@/lib/r1/scoring';
import type { DomainConfig, R1Question, R1Response, R1Skill } from '@/lib/r1/types';

const CONFIG: DomainConfig = { stage_mastery: 70, levels_per_stage: 4 };

function question(id: string, stage: number, level: number, skill: string, dims: string[]): R1Question {
  return {
    id,
    domain_id: 'd1',
    stage_number: stage,
    level_number: level,
    skill_code: skill,
    difficulty: 1,
    question_type: 'multiple_choice',
    prompt: 'q',
    options: ['a', 'b', 'c', 'd'],
    correct_answer: 0,
    explanation: '',
    grading_mode: 'auto',
    cognitive_target: null,
    scoring_metadata: {
      time_limit_seconds: 45,
      dimensions: Object.fromEntries(dims.map((d) => [d, 1])) as R1Question['scoring_metadata']['dimensions'],
    },
  };
}

function response(qid: string, correct: boolean, opts?: Partial<R1Response>): R1Response {
  return {
    question_id: qid,
    answer: correct ? 0 : 1,
    response_time_ms: 20000,
    attempts_count: 1,
    confidence: 4,
    is_correct: correct,
    ...opts,
  };
}

const QUESTIONS = [
  question('q1', 1, 1, 's1', ['knowledge', 'accuracy']),
  question('q2', 1, 2, 's2', ['knowledge', 'reasoning']),
  question('q3', 2, 1, 's3', ['knowledge', 'accuracy']),
  question('q4', 2, 2, 's4', ['reasoning']),
  question('q5', 3, 1, 's5', ['knowledge']),
];

describe('scoring', () => {
  it('scores first-try correct answers 100 and misses 0', () => {
    const scores = computeAttemptScores(QUESTIONS, [response('q1', true)], CONFIG);
    expect(scores.find((s) => s.dimension_code === 'knowledge')?.score).toBe(100);
    const missed = computeAttemptScores(QUESTIONS, [response('q1', false)], CONFIG);
    expect(missed.find((s) => s.dimension_code === 'knowledge')?.score).toBe(0);
  });

  it('rewards corrected answers less than first-try correct', () => {
    const firstTry = computeAttemptScores(QUESTIONS, [response('q1', true)], CONFIG);
    const corrected = computeAttemptScores(
      QUESTIONS,
      [response('q1', true, { attempts_count: 2 })],
      CONFIG
    );
    expect(corrected.find((s) => s.dimension_code === 'accuracy')!.score).toBeLessThan(
      firstTry.find((s) => s.dimension_code === 'accuracy')!.score
    );
  });

  it('computes stage mastery as a percentage', () => {
    const responses = [response('q1', true), response('q2', false)];
    expect(stageMastery(QUESTIONS, responses, 1)).toBe(50);
  });

  it('omits dimensions that no question informs', () => {
    const scores = computeAttemptScores(QUESTIONS, [response('q3', true)], CONFIG);
    const codes = scores.map((s) => s.dimension_code);
    expect(codes).not.toContain('curiosity');
  });
});

describe('placement', () => {
  it('places into the first stage below the mastery threshold', () => {
    const responses = [response('q1', true), response('q2', true), response('q3', false), response('q4', false)];
    const placement = computePlacement(QUESTIONS, responses, CONFIG);
    expect(placement.stage_number).toBe(2);
  });

  it('reaches the capstone when every stage is mastered', () => {
    const responses = QUESTIONS.map((q) => response(q.id, true));
    const placement = computePlacement(QUESTIONS, responses, CONFIG);
    expect(placement.stage_number).toBe(3);
    expect(placement.mastery_pct).toBe(100);
  });

  it('derives level from stage mastery', () => {
    const responses = [response('q1', true), response('q2', true)];
    const placement = computePlacement(QUESTIONS, responses, CONFIG);
    expect(placement.stage_number).toBe(2);
    expect(placement.level_number).toBeGreaterThanOrEqual(1);
    expect(placement.level_number).toBeLessThanOrEqual(4);
  });
});

describe('profile merge (EMA)', () => {
  it('takes new scores when no profile exists', () => {
    const merged = mergeProfile(null, { knowledge: 60 });
    expect(merged.knowledge).toBe(60);
  });

  it('blends new observations into the existing profile', () => {
    const merged = mergeProfile({ knowledge: 100 }, { knowledge: 40 });
    expect(merged.knowledge).toBe(82); // 100 + 0.3 * (40 - 100)
  });
});

describe('strategy', () => {
  it('emits foundation-first for a low overall profile', () => {
    const items = buildStrategy({ knowledge: 30, accuracy: 40, confidence: 30, learning_speed: 35 });
    expect(items.some((i) => i.code === 'foundation-first')).toBe(true);
  });

  it('emits fast-track for a strong profile', () => {
    const items = buildStrategy({
      knowledge: 90, reasoning: 85, accuracy: 88, learning_speed: 80, focus: 75,
      persistence: 78, confidence: 80, memory: 82, adaptability: 76, independence: 74, curiosity: 72,
    });
    expect(items.some((i) => i.code === 'fast-track')).toBe(true);
  });

  it('always returns at least one strategy item', () => {
    const items = buildStrategy({ knowledge: 60, reasoning: 60, accuracy: 60, learning_speed: 60 });
    expect(items.length).toBeGreaterThanOrEqual(1);
  });
});

describe('path', () => {
  const SKILLS: R1Skill[] = [
    { id: 's1', domain_id: 'd1', stage_number: 1, level_number: 1, code: 's1', name: 'S1', description: '' },
    { id: 's2', domain_id: 'd1', stage_number: 1, level_number: 2, code: 's2', name: 'S2', description: '' },
    { id: 's3', domain_id: 'd1', stage_number: 2, level_number: 1, code: 's3', name: 'S3', description: '' },
  ];

  it('marks earlier stages mastered and later stages recommended', () => {
    const path = buildPath(SKILLS, { stage_number: 2, level_number: 1, mastery_pct: 50, stage_scores: [60, 50] });
    expect(path[0].status).toBe('mastered');
    expect(path[1].status).toBe('mastered');
    expect(path[2].status).toBe('recommended');
  });
});

describe('continuous adaptation', () => {
  it('derives the level from mastery with the same rule as placement', () => {
    expect(levelFromMastery(0, 4)).toBe(1);
    expect(levelFromMastery(25, 4)).toBe(2);
    expect(levelFromMastery(50, 4)).toBe(3);
    expect(levelFromMastery(75, 4)).toBe(4);
    expect(levelFromMastery(100, 4)).toBe(4);
  });

  it('blends a mastery observation into the stored mastery (EMA)', () => {
    const next = applyMasteryObservation(50, 100);
    expect(next).toBe(58); // 50 + 0.15 * (100 - 50)
    const down = applyMasteryObservation(50, 0);
    expect(down).toBe(43); // 50 + 0.15 * (0 - 50)
  });

  it('moves the level only when mastery crosses a threshold', () => {
    const a = masteryLevelAfterObservation(20, 100, 4);
    expect(a.mastery_pct).toBe(32);
    expect(a.level_number).toBe(2);
    const b = masteryLevelAfterObservation(60, 100, 4);
    expect(b.mastery_pct).toBe(66);
    expect(b.level_number).toBe(3);
    const c = masteryLevelAfterObservation(90, 100, 4);
    expect(c.mastery_pct).toBe(92);
    expect(c.level_number).toBe(4);
  });

  it('only treats knowledge/accuracy events from learning sources as mastery', () => {
    expect(isMasteryObservation('knowledge', 'quiz')).toBe(true);
    expect(isMasteryObservation('accuracy', 'exercise')).toBe(true);
    expect(isMasteryObservation('focus', 'quiz')).toBe(false);
    expect(isMasteryObservation('knowledge', 'chat')).toBe(false);
  });

  it('keeps the stage fixed during adaptation (level moves within it)', () => {
    const next = masteryLevelAfterObservation(85, 55, 4);
    expect(next.mastery_pct).toBe(81); // 85 + 0.15 * (55 - 85) = 80.5 → 81
    expect(next.level_number).toBe(4);
  });
});