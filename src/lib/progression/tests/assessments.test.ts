import { describe, expect, it } from 'vitest';
import {
  buildAssessmentPlan,
  cycleKey,
  scoreAssessment,
  type AssessmentContext,
} from '../assessments';
import type { R1Question, R1Response } from '@/lib/r1/types';

let seq = 0;
function q(overrides: Partial<R1Question> = {}): R1Question {
  seq += 1;
  return {
    id: `q-${String(seq).padStart(4, '0')}`,
    domain_id: 'dom-1',
    stage_number: 2,
    level_number: 1,
    skill_code: 's-2-1',
    difficulty: 1,
    question_type: 'multiple_choice',
    grading_mode: 'auto',
    correct_answer: 0,
    explanation: 'explanation',
    cognitive_target: null,
    scoring_metadata: {},
    prompt: `Question ${seq}`,
    options: ['a', 'b', 'c'],
    is_active: true,
    ...overrides,
  } as R1Question;
}

const bank: R1Question[] = [
  // Current stage, level 1 (7 items — due + weak + others)
  q({ stage_number: 2, level_number: 1, skill_code: 's-2-1', difficulty: 1 }),
  q({ stage_number: 2, level_number: 1, skill_code: 's-2-1', difficulty: 2 }),
  q({ stage_number: 2, level_number: 1, skill_code: 's-2-1', difficulty: 3 }),
  q({ stage_number: 2, level_number: 1, skill_code: 's-2-2', difficulty: 1 }),
  q({ stage_number: 2, level_number: 1, skill_code: 's-2-2', difficulty: 2 }),
  q({ stage_number: 2, level_number: 1, skill_code: 's-2-5', difficulty: 1 }),
  q({ stage_number: 2, level_number: 1, skill_code: 's-2-5', difficulty: 2 }),
  // Current stage, level 2 (4 items)
  q({ stage_number: 2, level_number: 2, skill_code: 's-2-3', difficulty: 2 }),
  q({ stage_number: 2, level_number: 2, skill_code: 's-2-3', difficulty: 3 }),
  q({ stage_number: 2, level_number: 2, skill_code: 's-2-4', difficulty: 2 }),
  q({ stage_number: 2, level_number: 2, skill_code: 's-2-4', difficulty: 3 }),
  // Current stage, level 3 (4 items)
  q({ stage_number: 2, level_number: 3, skill_code: 's-2-6', difficulty: 2 }),
  q({ stage_number: 2, level_number: 3, skill_code: 's-2-6', difficulty: 3 }),
  q({ stage_number: 2, level_number: 3, skill_code: 's-2-7', difficulty: 2 }),
  q({ stage_number: 2, level_number: 3, skill_code: 's-2-7', difficulty: 3 }),
  // Earlier stage (8 items — transfer pool)
  q({ stage_number: 1, level_number: 1, skill_code: 's-1-1', difficulty: 1 }),
  q({ stage_number: 1, level_number: 1, skill_code: 's-1-2', difficulty: 2 }),
  q({ stage_number: 1, level_number: 1, skill_code: 's-1-3', difficulty: 1 }),
  q({ stage_number: 1, level_number: 1, skill_code: 's-1-4', difficulty: 2 }),
  q({ stage_number: 1, level_number: 1, skill_code: 's-1-5', difficulty: 1 }),
  q({ stage_number: 1, level_number: 1, skill_code: 's-1-6', difficulty: 2 }),
  q({ stage_number: 1, level_number: 2, skill_code: 's-1-7', difficulty: 2 }),
  q({ stage_number: 1, level_number: 2, skill_code: 's-1-8', difficulty: 3 }),
];

const ctx: AssessmentContext = {
  stageNumber: 2,
  levelNumber: 1,
  levelsPerStage: 4,
  dueSkillCodes: ['s-2-1'],
  weakSkillCodes: ['s-2-2'],
};

describe('cycleKey', () => {
  it('produces deterministic ISO week keys', () => {
    expect(cycleKey('weekly', new Date('2026-08-13T12:00:00Z'))).toBe('2026-W33');
    expect(cycleKey('weekly', new Date('2026-08-15T12:00:00Z'))).toBe('2026-W33');
  });
  it('produces monthly and yearly keys', () => {
    expect(cycleKey('monthly', new Date('2026-08-15T12:00:00Z'))).toBe('2026-08');
    expect(cycleKey('yearly', new Date('2026-08-15T12:00:00Z'))).toBe('2026');
  });
});

describe('buildAssessmentPlan — weekly', () => {
  it('selects 8 items, prioritising due reviews and weak skills in the current level', () => {
    const plan = buildAssessmentPlan('weekly', bank, ctx);
    expect(plan.questions.length).toBe(8);
    // Due (s-2-1) and weak (s-2-2) level-1 items fill the top of the plan.
    const skills = plan.questions.map((x) => x.skill_code);
    expect(skills.filter((s) => s === 's-2-1').length).toBe(3);
    expect(skills.filter((s) => s === 's-2-2').length).toBe(2);
    expect(plan.composition.dueReview).toBe(3);
    expect(plan.composition.weakSkill).toBe(2);
    expect(plan.composition.currentStage).toBe(8);
  });

  it('is deterministic — identical output on repeated calls', () => {
    const a = buildAssessmentPlan('weekly', bank, ctx).questions.map((x) => x.id);
    const b = buildAssessmentPlan('weekly', bank, ctx).questions.map((x) => x.id);
    expect(a).toEqual(b);
  });

  it('prefers current-stage items over transfers', () => {
    const plan = buildAssessmentPlan('weekly', bank, ctx);
    expect(plan.composition.transfer).toBe(0);
  });
});

describe('buildAssessmentPlan — monthly / yearly', () => {
  it('monthly mixes ~40% transfer with current-stage items', () => {
    const plan = buildAssessmentPlan('monthly', bank, ctx);
    expect(plan.questions.length).toBe(14);
    expect(plan.composition.transfer).toBe(5);
    expect(plan.composition.currentStage).toBe(9);
  });

  it('yearly spreads evidence across earlier stages', () => {
    const plan = buildAssessmentPlan('yearly', bank, ctx);
    expect(plan.questions.length).toBe(20);
    expect(plan.composition.transfer).toBe(8);
    expect(plan.composition.currentStage).toBe(12);
  });

  it('is deterministic across cycle types', () => {
    const a = buildAssessmentPlan('yearly', bank, ctx).questions.map((x) => x.id);
    const b = buildAssessmentPlan('yearly', bank, ctx).questions.map((x) => x.id);
    expect(a).toEqual(b);
  });

  it('never exceeds the available bank', () => {
    const plan = buildAssessmentPlan('yearly', bank, ctx);
    const ids = new Set(plan.questions.map((x) => x.id));
    expect(ids.size).toBe(plan.questions.length);
  });
});

describe('scoreAssessment', () => {
  const questions = [bank[0], bank[1], bank[2]];
  const responses: R1Response[] = [
    { question_id: bank[0].id, answer: 'a', is_correct: true, response_time_ms: 5000, attempts_count: 1, confidence: 4 },
    { question_id: bank[1].id, answer: 'b', is_correct: false, response_time_ms: 5000, attempts_count: 1, confidence: 3 },
    { question_id: bank[2].id, answer: 'c', is_correct: null, response_time_ms: 5000, attempts_count: 1, confidence: 2 },
  ];

  it('scores only graded items and applies the pass mark', () => {
    const r = scoreAssessment(questions, responses, 70);
    expect(r.total).toBe(2);
    expect(r.correct).toBe(1);
    expect(r.pct).toBe(50);
    expect(r.passed).toBe(false);
  });

  it('passes when above the mark', () => {
    const r = scoreAssessment(questions, [
      { ...responses[0] },
      { ...responses[1], is_correct: true },
      { ...responses[2] },
    ], 70);
    expect(r.pct).toBe(100);
    expect(r.passed).toBe(true);
  });
});