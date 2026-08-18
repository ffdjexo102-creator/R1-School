import { describe, expect, it } from 'vitest';
import {
  autoReviewStatus,
  buildServerResponses,
  isHumanReviewQuestion,
  MAX_FREE_TEXT_LENGTH,
  normalizeFreeTextAnswer,
  stripQuestionForClient,
} from './integrity';
import { isCompleteDiagnosticForm, selectDiagnosticForm } from './form';
import { scoreAttempt } from './scoring';
import { extractEvidence } from './evidence';
import { classifyLearner, getProfileDef, R1_PROFILES } from '../profiles/profiles';
import { composeStrategyParams, STRATEGY_KEYS } from '../strategy/strategy-engine';
import { stageMastery, overallMastery, scoreTransfer } from '../scoring';
import { DIMENSION_LABELS } from '../dimensions';
import type { DomainConfig, R1Question, R1Response, R1StrategyParamKey } from '../types';

const CONFIG: DomainConfig = { stage_mastery: 70, levels_per_stage: 4 };

function question(
  id: string,
  stage: number,
  level: number,
  skill: string,
  difficulty: number,
  dims: Record<string, number>,
  gradingMode: 'auto' | 'human_review' = 'auto'
): R1Question {
  return {
    id,
    domain_id: 'd1',
    stage_number: stage,
    level_number: level,
    skill_code: skill,
    difficulty,
    question_type: gradingMode === 'human_review' ? 'free_text' : 'multiple_choice',
    prompt: `question ${id}`,
    options: gradingMode === 'human_review' ? [] : ['a', 'b', 'c', 'd'],
    correct_answer: gradingMode === 'human_review' ? 'Grading rubric' : 0,
    explanation: 'explanation',
    grading_mode: gradingMode,
    cognitive_target: gradingMode === 'human_review' ? 'transfer-reasoning' : null,
    scoring_metadata: { time_limit_seconds: 45, dimensions: dims },
  };
}

function response(qid: string, isCorrect: boolean | null, opts?: Partial<R1Response>): R1Response {
  return {
    question_id: qid,
    answer: isCorrect === null ? 'some free-text answer' : 0,
    response_time_ms: 20000,
    attempts_count: 1,
    confidence: 4,
    is_correct: isCorrect,
    ...opts,
  };
}

describe('diagnostic form (spec Parts 5, 6, 27)', () => {
  const bank: R1Question[] = [
    question('a1', 1, 1, 'skill-a', 1, { knowledge: 1 }),
    question('a2', 1, 2, 'skill-a', 2, { knowledge: 1 }),
    question('a3', 1, 3, 'skill-a', 3, { knowledge: 1 }),
    question('a4', 1, 4, 'skill-a', 4, { knowledge: 1 }),
    question('a5', 2, 1, 'skill-a', 5, { knowledge: 1 }),
    question('b1', 1, 1, 'skill-b', 1, { knowledge: 1 }),
    question('b2', 1, 2, 'skill-b', 2, { knowledge: 1 }),
    question('b3', 1, 3, 'skill-b', 3, { knowledge: 1 }),
    question('b4', 1, 4, 'skill-b', 4, { knowledge: 1 }),
    question('b5', 2, 1, 'skill-b', 5, { knowledge: 1 }, 'human_review'),
  ];

  it('selects EXACTLY five questions from the bounded ladder (tiers 1..4, never 5)', () => {
    const form = selectDiagnosticForm(bank);
    expect(form).toHaveLength(5);
    for (const q of form) {
      expect(q.difficulty).toBeGreaterThanOrEqual(1);
      expect(q.difficulty).toBeLessThanOrEqual(4);
    }
    expect(form.some((q) => q.difficulty === 5)).toBe(false);
    expect(isCompleteDiagnosticForm(form)).toBe(true);
  });

  it('is deterministic: identical banks produce identical forms', () => {
    expect(selectDiagnosticForm(bank)).toEqual(selectDiagnosticForm(bank));
  });

  it('never includes the IMPOSSIBLE (5) tier — no human-review capstone in the Welcome Experience', () => {
    const form = selectDiagnosticForm(bank);
    for (const q of form) {
      expect(q.grading_mode).not.toBe('human_review');
      expect(q.question_type).not.toBe('free_text');
    }
  });

  it('fills the fifth slot with the next-best stretch item (HARD first), still bounded to tier 4', () => {
    const form = selectDiagnosticForm(bank);
    expect(form.map((q) => q.difficulty).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 4]);
    expect(new Set(form.map((q) => q.id)).size).toBe(5);
  });

  it('prefers the earliest stage/level item within each tier', () => {
    const form = selectDiagnosticForm(bank);
    const tier1 = form.find((q) => q.difficulty === 1)!;
    expect(tier1.skill_code).toBe('skill-a');
  });

  it('a bank missing the HARD tier still yields a full five-item form via deterministic stretch-fill', () => {
    const partial = bank.filter((q) => q.difficulty <= 3);
    const form = selectDiagnosticForm(partial);
    expect(form).toHaveLength(5);
    expect(form.every((q) => q.difficulty >= 1 && q.difficulty <= 3)).toBe(true);
    expect(new Set(form.map((q) => q.id)).size).toBe(5);
    expect(isCompleteDiagnosticForm(form)).toBe(true);
  });

  it('a bank with too few eligible items produces a shorter, incomplete form — never a fake one', () => {
    const sparse = bank.slice(0, 3);
    const form = selectDiagnosticForm(sparse);
    expect(form).toHaveLength(3);
    expect(isCompleteDiagnosticForm(form)).toBe(false);
  });

  it('every seeded domain yields a complete bounded-ladder form, never a difficulty-5 item', () => {
    const { SEED_DOMAINS } = require('../seed/index.ts');
    for (const domain of SEED_DOMAINS) {
      const qs = domain.questions.map((q: Record<string, unknown>) =>
        question(
          `${domain.slug}/${q.skill_code as string}#${q.difficulty as number}`,
          domain.stages[0].stage_number,
          1,
          q.skill_code as string,
          q.difficulty as number,
          q.dims as Record<string, number>,
          q.question_type === 'free_text' ? 'human_review' : 'auto'
        )
      );
      const form = selectDiagnosticForm(qs);
      expect(isCompleteDiagnosticForm(form), `${domain.slug} must yield a complete form`).toBe(true);
      for (const q of form) {
        expect(q.difficulty, `${domain.slug} welcome form must never contain difficulty 5`).toBeLessThanOrEqual(4);
      }
    }
  });

  it('the declared-stage window bounds the form: content beyond the declared stage is never selected', () => {
    const advancedOnly = [
      question('h1', 4, 1, 'skill-h', 1, { knowledge: 1 }),
      question('h2', 4, 2, 'skill-h', 2, { knowledge: 1 }),
      question('h3', 4, 3, 'skill-h', 3, { knowledge: 1 }),
      question('h4', 4, 4, 'skill-h', 4, { knowledge: 1 }),
      question('h5', 4, 1, 'skill-h', 4, { knowledge: 1 }),
    ];
    // Default ceiling (stage 2): nothing is eligible — the form is empty,
    // never a fake out-of-window diagnostic.
    expect(selectDiagnosticForm(advancedOnly)).toHaveLength(0);
    // Declared stage 4: the whole ladder is eligible and stays in-window.
    const declaredForm = selectDiagnosticForm(advancedOnly, { declaredStage: 4 });
    expect(declaredForm).toHaveLength(5);
    expect(declaredForm.every((q) => q.stage_number === 4)).toBe(true);
    expect(declaredForm.some((q) => q.difficulty === 4)).toBe(true);
    // Deterministic: same bank + same options → same form.
    expect(selectDiagnosticForm(advancedOnly, { declaredStage: 4 })).toEqual(declaredForm);
  });
});

describe('human review (spec Parts 7, 24)', () => {
  const bank: R1Question[] = [
    question('auto1', 1, 1, 's1', 1, { knowledge: 1 }),
    question('human1', 2, 1, 's2', 5, { knowledge: 1, transfer: 1 }, 'human_review'),
  ];

  it('flags only free-text items as human-review', () => {
    expect(isHumanReviewQuestion(bank[0])).toBe(false);
    expect(isHumanReviewQuestion(bank[1])).toBe(true);
  });

  it('a submitted human-review answer is NEVER auto-graded: is_correct stays null', () => {
    const { responses } = buildServerResponses(bank, [
      { question_id: 'human1', answer: '  My thoughtful answer.  ' },
      { question_id: 'auto1', answer: 0 },
    ]);
    const human = responses.find((r) => r.question_id === 'human1')!;
    expect(human.is_correct).toBeNull();
    expect(human.answer).toBe('My thoughtful answer.');
    const auto = responses.find((r) => r.question_id === 'auto1')!;
    expect(auto.is_correct).toBe(true);
    expect(autoReviewStatus(true)).toBe('reviewed_correct');
    expect(autoReviewStatus(false)).toBe('reviewed_incorrect');
  });

  it('normalizes free-text answers: trim, cap at 4000 chars, empty on garbage', () => {
    expect(normalizeFreeTextAnswer('  hi  ')).toBe('hi');
    expect(normalizeFreeTextAnswer('x'.repeat(5000))).toHaveLength(MAX_FREE_TEXT_LENGTH);
    expect(normalizeFreeTextAnswer(42)).toBe('');
    expect(normalizeFreeTextAnswer(null)).toBe('');
  });

  it('the client payload never leaks the rubric or canonical answer', () => {
    const client = stripQuestionForClient(bank[1]) as R1Question;
    expect(client).not.toHaveProperty('correct_answer');
    expect(client).not.toHaveProperty('explanation');
    expect(client.prompt).toBe('question human1');
    expect(client.options).toEqual([]);
    expect(client.grading_mode).toBe('human_review');
  });

  it('a timed-out human-review item stays pending, a timed-out auto item is incorrect', () => {
    const { responses } = buildServerResponses(bank, [
      { question_id: 'human1', answer: null, timed_out: true },
      { question_id: 'auto1', answer: null, timed_out: true },
    ]);
    expect(responses.find((r) => r.question_id === 'human1')!.is_correct).toBeNull();
    expect(responses.find((r) => r.question_id === 'auto1')!.is_correct).toBe(false);
  });
});

describe('ungraded evidence honesty (spec Part 12)', () => {
  const bank: R1Question[] = [
    question('g1', 1, 1, 's1', 1, { knowledge: 1 }),
    question('g2', 1, 2, 's2', 5, { knowledge: 1, transfer: 1 }, 'human_review'),
  ];

  it('a pending item contributes NO evidence — the engine never pretends it graded', () => {
    const responses = [response('g1', true), response('g2', null)];
    const evidence = extractEvidence(bank, responses);
    expect(evidence.get('knowledge')).toHaveLength(1);
    expect(evidence.get('transfer')).toBeUndefined();
  });

  it('dimension scores, stage mastery and overall mastery exclude ungraded items', () => {
    const responses = [response('g1', true), response('g2', null)];
    const scoring = scoreAttempt(bank, responses, CONFIG);
    expect(scoring.dimensions.find((d) => d.dimension === 'knowledge')!.score).toBe(100);
    expect(stageMastery(bank, responses, 1)).toBe(100);
    expect(overallMastery(bank, responses)).toBe(100);
    const pendingSkill = scoring.skills.find((s) => s.skill_code === 's2')!;
    expect(pendingSkill.answered).toBe(false);
    expect(pendingSkill.mastery_pct).toBeNull();
  });

  it('transfer is a first-class dimension with its own scorer', () => {
    expect(DIMENSION_LABELS.transfer).toBeTruthy();
    expect(scoreTransfer(response('x', true), 4)).toBe(90);
    expect(scoreTransfer(response('x', false), 4)).toBe(25);
    expect(scoreTransfer(response('x', null), 4)).toBeNull();
  });
});

describe('14 canonical learning paths (spec Parts 16, 17, 18)', () => {
  const EXPECTED_CODES = [
    'foundational_builder',
    'structured_practitioner',
    'retrieval_reinforcer',
    'deep_reasoner',
    'rapid_advancer',
    'deliberate_accuracy',
    'confidence_calibrator',
    'exploratory_connector',
    'focus_sustainer',
    'independent_investigator',
    'guided_scaffold',
    'transfer_specialist',
    'mastery_challenger',
    'balanced_adaptive',
  ];

  it('exports exactly the 14 canonical paths in spec order', () => {
    expect(R1_PROFILES.map((p) => p.code)).toEqual(EXPECTED_CODES);
  });

  it('every path base-strategy key is a real R1StrategyParams key', () => {
    for (const p of R1_PROFILES) {
      for (const key of Object.keys(p.base_strategy) as R1StrategyParamKey[]) {
        expect(STRATEGY_KEYS, `${p.code} uses unknown param '${key}'`).toContain(key);
      }
    }
  });

  it('classification is deterministic and never invents certainty from weak matches', () => {
    const dims = [
      { dimension: 'knowledge' as const, score: 70, confidence: 0.6, evidence_count: 3, min_evidence: 3, sufficient: true, status: 'measured' as const },
      { dimension: 'reasoning' as const, score: 68, confidence: 0.6, evidence_count: 3, min_evidence: 3, sufficient: true, status: 'measured' as const },
      { dimension: 'accuracy' as const, score: 66, confidence: 0.6, evidence_count: 3, min_evidence: 3, sufficient: true, status: 'measured' as const },
    ];
    const a = classifyLearner(dims);
    const b = classifyLearner(dims);
    expect(a).toEqual(b);
    expect(['classified', 'insufficient_evidence']).toContain(a.status);
    if (a.status === 'classified' && a.profile) {
      expect(getProfileDef(a.profile).code).toBe(a.profile);
    }
  });

  it('strategy composition covers all 14 keys in [0,1] with documented reasons', () => {
    const params = composeStrategyParams({
      domainSlug: 'mathematics',
      domainCategory: 'quantitative',
      profile: { status: 'insufficient_evidence', profile: null, name: null, match_score: 0, confidence: 0, measured_dimensions: 0, candidates: [], ambiguity: false },
      stage_number: 1,
      level_number: 1,
      mastery_pct: 50,
      measuredDimensions: [],
    });
    expect(Object.keys(params.values).sort()).toEqual(STRATEGY_KEYS.slice().sort());
    for (const [key, value] of Object.entries(params.values)) {
      expect(value, `${key} must be in [0,1]`).toBeGreaterThanOrEqual(0);
      expect(value, `${key} must be in [0,1]`).toBeLessThanOrEqual(1);
      expect(params.reasons[key as R1StrategyParamKey].length, `${key} needs a reason`).toBeGreaterThan(0);
    }
  });
});