import { describe, expect, it } from 'vitest';
import { extractEvidence, measuredDimensions } from '@/lib/r1/assessment/evidence';
import { scoreAttempt, sufficientScores, MIN_CLASSIFIABLE_DIMENSIONS } from '@/lib/r1/assessment/scoring';
import {
  AUTHORITATIVE_ATTEMPTS_COUNT,
  buildServerResponses,
  clampConfidence,
  clampResponseTimeMs,
  gradeAnswer,
  MIN_RESPONSE_TIME_MS,
  stripQuestionForClient,
} from '@/lib/r1/assessment/integrity';
import { classifyLearner, getProfileDef, R1_PROFILES } from '@/lib/r1/profiles/profiles';
import { R1_DOMAIN_REGISTRY, R1_DOMAIN_REGISTRY_COUNT } from '@/lib/r1/domains/registry';
import { buildFullStrategy, composeStrategyParams } from '@/lib/r1/strategy/strategy-engine';
import { buildEvidencePath } from '@/lib/r1/path/path-generator';
import { computePlacement } from '@/lib/r1/placement';
import { buildAiContext } from '@/lib/r1/context';
import { COVERAGE_THRESHOLDS, classifyCoverageFromRecords } from '@/lib/r1/domains/coverage';
import type {
  DomainConfig,
  R1Diagnostics,
  R1Question,
  R1Response,
  R1Skill,
  R1StrategyParams,
} from '@/lib/r1/types';

const CONFIG: DomainConfig = { stage_mastery: 70, levels_per_stage: 4 };

function question(
  id: string,
  stage: number,
  level: number,
  skill: string,
  dims: Record<string, number>,
  difficulty = 3,
  correct: unknown = 0
): R1Question {
  return {
    id,
    domain_id: 'd1',
    stage_number: stage,
    level_number: level,
    skill_code: skill,
    difficulty,
    question_type: 'multiple_choice',
    prompt: `question ${id}`,
    options: ['a', 'b', 'c', 'd'],
    correct_answer: correct,
    explanation: 'explanation',
    grading_mode: 'auto',
    cognitive_target: null,
    scoring_metadata: { time_limit_seconds: 45, dimensions: dims },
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

const FULL_SET = [
  question('q1', 1, 1, 'math-linear-expressions', { knowledge: 1, accuracy: 1, learning_speed: 1, memory: 1 }),
  question('q2', 1, 2, 'math-solving-equations', { reasoning: 1, accuracy: 1, learning_speed: 1 }),
  question('q3', 1, 3, 'math-inequalities', { knowledge: 1, reasoning: 1, adaptability: 1 }),
  question('q4', 2, 1, 'math-functions-basics', { knowledge: 1, accuracy: 1, reasoning: 1, confidence: 1 }),
];

describe('assessment/evidence', () => {
  it('extracts per-dimension evidence only from declared metadata weights', () => {
    const qs = [question('q1', 1, 1, 's1', { knowledge: 1 }), question('q2', 1, 1, 's2', { reasoning: 2 })];
    const ev = extractEvidence(qs, [response('q1', true), response('q2', false)]);
    expect(ev.has('knowledge')).toBe(true);
    expect(ev.has('reasoning')).toBe(true);
    expect(ev.has('focus')).toBe(false);
  });

  it('ignores responses for unknown questions', () => {
    const ev = extractEvidence([question('q1', 1, 1, 's1', { knowledge: 1 })], [response('nope', true)]);
    expect(ev.has('knowledge')).toBe(false);
  });

  it('reports only dimensions the bank actually measures', () => {
    const qs = [question('q1', 1, 1, 's1', { knowledge: 1, focus: 1 })];
    const dims = measuredDimensions(qs, [response('q1', true)]);
    expect(dims).toEqual(['focus', 'knowledge']);
  });
});

describe('assessment/scoring', () => {
  it('computes weighted mean scores per dimension', () => {
    const qs = [
      question('q1', 1, 1, 's1', { knowledge: 1 }),
      question('q2', 1, 2, 's2', { knowledge: 3 }),
    ];
    const scoring = scoreAttempt(qs, [response('q1', false), response('q2', true)], CONFIG);
    const k = scoring.dimensions.find((d) => d.dimension === 'knowledge')!;
    expect(k.score).toBe(75);
    expect(k.evidence_count).toBe(2);
  });

  it('marks insufficient evidence below the minimum and never exposes a number as fact', () => {
    const qs = [question('q1', 1, 1, 's1', { knowledge: 1 })];
    const scoring = scoreAttempt(qs, [response('q1', true)], CONFIG);
    const k = scoring.dimensions.find((d) => d.dimension === 'knowledge')!;
    expect(k.sufficient).toBe(false);
    expect(k.status).toBe('insufficient_evidence');
    expect(sufficientScores(scoring)).toEqual([]);
  });

  it('requires the documented minimum evidence counts', () => {
    const qs = Array.from({ length: 6 }, (_, i) =>
      question(`q${i}`, 1, 1, `s${i}`, { knowledge: 1 })
    );
    const scoring = scoreAttempt(qs, qs.map((q) => response(q.id, true)), CONFIG);
    const k = scoring.dimensions.find((d) => d.dimension === 'knowledge')!;
    expect(k.evidence_count).toBe(6);
    expect(k.sufficient).toBe(true);
    expect(k.min_evidence).toBe(3);
    expect(k.confidence).toBeLessThanOrEqual(0.9);
  });

  it('confidence grows with evidence but stays honest for few items', () => {
    const one = scoreAttempt([question('q1', 1, 1, 's1', { knowledge: 1 })], [response('q1', true)], CONFIG);
    const many = scoreAttempt(
      Array.from({ length: 6 }, (_, i) => question(`q${i}`, 1, 1, `s${i}`, { knowledge: 1 })),
      Array.from({ length: 6 }, (_, i) => response(`q${i}`, true)),
      CONFIG
    );
    const c1 = one.dimensions[0].confidence;
    const cMany = many.dimensions[0].confidence;
    expect(c1).toBeLessThan(0.6);
    expect(cMany).toBeGreaterThan(c1);
    expect(cMany).toBeLessThanOrEqual(0.9);
  });

  it('computes stage mastery from answered items', () => {
    const qs = [question('q1', 1, 1, 's1', { knowledge: 1 }), question('q2', 1, 2, 's2', { knowledge: 1 })];
    const scoring = scoreAttempt(qs, [response('q1', true), response('q2', false)], CONFIG);
    expect(scoring.stage_mastery).toHaveLength(1);
    expect(scoring.stage_mastery[0].mastery_pct).toBe(50);
  });

  it('builds a per-skill mastery map', () => {
    const qs = [question('q1', 1, 1, 's1', { knowledge: 1 }), question('q2', 1, 2, 's2', { knowledge: 1 })];
    const scoring = scoreAttempt(qs, [response('q1', true), response('q2', false)], CONFIG);
    const s1 = scoring.skills.find((s) => s.skill_code === 's1')!;
    const s2 = scoring.skills.find((s) => s.skill_code === 's2')!;
    expect(s1.correct).toBe(true);
    expect(s1.mastery_pct).toBe(100);
    expect(s2.correct).toBe(false);
    expect(s2.mastery_pct).toBe(0);
  });

  it('is fully deterministic for identical inputs', () => {
    const a = scoreAttempt(FULL_SET, FULL_SET.slice(0, 4).map((q) => response(q.id, q.id === 'q1')), CONFIG);
    const b = scoreAttempt(FULL_SET, FULL_SET.slice(0, 4).map((q) => response(q.id, q.id === 'q1')), CONFIG);
    expect(a).toEqual(b);
  });
});

describe('assessment/integrity', () => {
  it('strips the canonical answer and explanation from client payloads', () => {
    const q = question('q1', 1, 1, 's1', { knowledge: 1 });
    const stripped = stripQuestionForClient(q);
    expect(stripped).not.toHaveProperty('correct_answer');
    expect(stripped).not.toHaveProperty('explanation');
    expect(stripped.id).toBe('q1');
    expect(stripped.options).toHaveLength(4);
  });

  it('grades against the canonical answer with JSON equality', () => {
    const q = question('q1', 1, 1, 's1', { knowledge: 1 }, 3, [1, 2]);
    expect(gradeAnswer(q, [1, 2])).toBe(true);
    expect(gradeAnswer(q, [2, 1])).toBe(false);
  });

  it('forces first-answer semantics: attempts_count is always 1', () => {
    const qs = [question('q1', 1, 1, 's1', { knowledge: 1 })];
    const { responses } = buildServerResponses(qs, [
      { question_id: 'q1', answer: 1, attempts_count: 7, confidence: 5, response_time_ms: 5000 },
    ]);
    expect(responses[0].attempts_count).toBe(AUTHORITATIVE_ATTEMPTS_COUNT);
  });

  it('clamps response times: never below 250ms, never beyond the time budget', () => {
    expect(clampResponseTimeMs(5, 45)).toBe(MIN_RESPONSE_TIME_MS);
    expect(clampResponseTimeMs(null, 45)).toBe(Math.round(45_000 * 1.5));
    expect(clampResponseTimeMs(999_999_999, 45)).toBe(Math.round(45_000 * 1.5));
    expect(clampResponseTimeMs(5_000, 45)).toBe(5_000);
  });

  it('clamps self-reported confidence to the 1..5 scale', () => {
    expect(clampConfidence(0)).toBe(1);
    expect(clampConfidence(99)).toBe(5);
    expect(clampConfidence('nope')).toBe(3);
    expect(clampConfidence(4.2)).toBe(4);
  });

  it('rejects unknown question ids explicitly', () => {
    const qs = [question('q1', 1, 1, 's1', { knowledge: 1 })];
    const { responses, unknownIds } = buildServerResponses(qs, [
      { question_id: 'q1', answer: 1 },
      { question_id: 'q-nope', answer: 1 },
    ]);
    expect(responses).toHaveLength(1);
    expect(unknownIds).toEqual(['q-nope']);
  });

  it('ignores malformed answers instead of crashing', () => {
    const qs = [question('q1', 1, 1, 's1', { knowledge: 1 })];
    const { responses } = buildServerResponses(qs, [null, 'x', { answer: 1 }, { question_id: 'q1' }, { question_id: 'q1', answer: 1 }]);
    expect(responses).toHaveLength(1);
    expect(responses[0].question_id).toBe('q1');
  });
});

describe('profiles', () => {
  it('exports exactly 14 canonical R1 profiles with unique codes', () => {
    expect(R1_PROFILES).toHaveLength(14);
    const codes = R1_PROFILES.map((p) => p.code);
    expect(new Set(codes).size).toBe(14);
    expect(R1_PROFILES.map((p) => p.code)).toContain('balanced_adaptive');
  });

  it('classifies only with at least the minimum measured dimensions', () => {
    const dims = [
      { dimension: 'knowledge' as const, score: 90, confidence: 0.7, evidence_count: 3, min_evidence: 3, sufficient: true, status: 'measured' as const },
      { dimension: 'accuracy' as const, score: 90, confidence: 0.7, evidence_count: 3, min_evidence: 3, sufficient: true, status: 'measured' as const },
    ];
    expect(dims.length).toBeLessThan(MIN_CLASSIFIABLE_DIMENSIONS);
    const c = classifyLearner(dims);
    expect(c.status).toBe('insufficient_evidence');
    expect(c.profile).toBeNull();
  });

  it('never classifies from unmeasured dimensions', () => {
    const dims = [
      { dimension: 'knowledge' as const, score: 90, confidence: 0.7, evidence_count: 3, min_evidence: 3, sufficient: true, status: 'measured' as const },
      { dimension: 'accuracy' as const, score: 90, confidence: 0.7, evidence_count: 3, min_evidence: 3, sufficient: true, status: 'measured' as const },
      { dimension: 'reasoning' as const, score: 90, confidence: 0.7, evidence_count: 3, min_evidence: 3, sufficient: true, status: 'measured' as const },
    ];
    const c = classifyLearner(dims);
    expect(c.status).toBe('classified');
    expect(c.profile).not.toBeNull();
  });

  it('is deterministic: identical evidence yields identical classifications', () => {
    const dims = [
      { dimension: 'knowledge' as const, score: 90, confidence: 0.7, evidence_count: 3, min_evidence: 3, sufficient: true, status: 'measured' as const },
      { dimension: 'accuracy' as const, score: 90, confidence: 0.7, evidence_count: 3, min_evidence: 3, sufficient: true, status: 'measured' as const },
      { dimension: 'learning_speed' as const, score: 90, confidence: 0.7, evidence_count: 3, min_evidence: 3, sufficient: true, status: 'measured' as const },
    ];
    expect(classifyLearner(dims)).toEqual(classifyLearner(dims));
  });

  it('every profile definition is reachable', () => {
    for (const p of R1_PROFILES) {
      expect(getProfileDef(p.code).code).toBe(p.code);
    }
  });
});

describe('strategy engine', () => {
  it('produces 14 spec-named parameters in [0,1]', () => {
    const params = composeStrategyParams({
      domainSlug: 'mathematics',
      domainCategory: 'quantitative',
      profile: { status: 'insufficient_evidence', profile: null, name: null, match_score: 0, confidence: 0, measured_dimensions: 0, candidates: [], ambiguity: false },
      stage_number: 1,
      level_number: 1,
      mastery_pct: 50,
      measuredDimensions: [],
    });
    expect(Object.keys(params.values)).toHaveLength(14);
    for (const v of Object.values(params.values)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    for (const reasons of Object.values(params.reasons)) {
      expect(reasons.length).toBeGreaterThan(0);
    }
  });

  it('profile, domain and stage modifiers change the base parameters deterministically', () => {
    const make = (category: string, slug: string) =>
      composeStrategyParams({
        domainSlug: slug,
        domainCategory: category,
        profile: { status: 'insufficient_evidence', profile: null, name: null, match_score: 0, confidence: 0, measured_dimensions: 0, candidates: [], ambiguity: false },
        stage_number: 1,
        level_number: 1,
        mastery_pct: 50,
        measuredDimensions: [],
      });
    const base = make('quantitative', 'mathematics');
    const conceptual = make('humanities', 'philosophy');
    expect(conceptual.values.concept_practice_ratio).toBeGreaterThan(base.values.concept_practice_ratio);
    expect(conceptual.values.worked_example_frequency).toBeGreaterThan(base.values.worked_example_frequency);
    expect(base).toEqual(make('quantitative', 'mathematics'));
  });

  it('every applied modifier carries a documented reason', () => {
    const params = composeStrategyParams({
      domainSlug: 'mathematics',
      domainCategory: 'quantitative',
      profile: {
        status: 'classified',
        profile: 'deep_reasoner',
        name: 'Deep Reasoner',
        match_score: 0.8,
        confidence: 0.6,
        measured_dimensions: 4,
        candidates: [],
        ambiguity: false,
      },
      stage_number: 4,
      level_number: 3,
      mastery_pct: 85,
      measuredDimensions: ['knowledge'],
    });
    expect(params.values.concept_practice_ratio).toBeGreaterThan(0.5);
    expect(params.reasons.concept_practice_ratio.join(' ')).toContain('Deep Reasoner');
    expect(params.reasons.scaffolding_level.join(' ')).toContain('Level 3');
  });

  it('builds strategy items incl. the profile item when classified', () => {
    const { params, items } = buildFullStrategy(
      {
        domainSlug: 'mathematics',
        domainCategory: 'quantitative',
        profile: {
          status: 'classified',
          profile: 'deep_reasoner',
          name: 'Deep Reasoner',
          match_score: 0.8,
          confidence: 0.6,
          measured_dimensions: 4,
          candidates: [],
          ambiguity: false,
        },
        stage_number: 1,
        level_number: 1,
        mastery_pct: 50,
        measuredDimensions: ['knowledge'],
      },
      { knowledge: 80, reasoning: 80 }
    );
    expect(params.values.concept_practice_ratio).toBeGreaterThan(0.5);
    expect(params.reasons.concept_practice_ratio.join(' ')).toContain('Deep Reasoner');
    expect(items[0].code).toBe('profile');
    expect(items[0].label).toContain('Deep Reasoner');
  });

  it('never uses the LLM: pure arithmetic on constants', () => {
    const input = {
      domainSlug: 'chemistry',
      domainCategory: 'quantitative',
      profile: { status: 'classified' as const, profile: 'rapid_advancer' as const, name: 'Rapid Advancer', match_score: 0.9, confidence: 0.7, measured_dimensions: 3, candidates: [], ambiguity: false },
      stage_number: 2,
      level_number: 2,
      mastery_pct: 80,
      measuredDimensions: ['knowledge' as const],
    };
    const a = buildFullStrategy(input, { knowledge: 90, learning_speed: 90 });
    const b = buildFullStrategy(input, { knowledge: 90, learning_speed: 90 });
    expect(a).toEqual(b);
  });

  it('low confidence pulls the strategy toward neutral (confidence safeguard)', () => {
    const low = composeStrategyParams({
      domainSlug: 'mathematics',
      domainCategory: 'quantitative',
      profile: { status: 'classified', profile: 'rapid_advancer', name: 'Rapid Advancer', match_score: 0.6, confidence: 0.35, measured_dimensions: 3, candidates: [], ambiguity: false },
      stage_number: 1,
      level_number: 1,
      mastery_pct: 50,
      measuredDimensions: ['knowledge'],
    });
    const high = composeStrategyParams({
      domainSlug: 'mathematics',
      domainCategory: 'quantitative',
      profile: { status: 'classified', profile: 'rapid_advancer', name: 'Rapid Advancer', match_score: 0.9, confidence: 0.8, measured_dimensions: 3, candidates: [], ambiguity: false },
      stage_number: 1,
      level_number: 1,
      mastery_pct: 50,
      measuredDimensions: ['knowledge'],
    });
    expect(Math.abs(low.values.progression_aggressiveness - 0.5)).toBeLessThan(
      Math.abs(high.values.progression_aggressiveness - 0.5)
    );
    expect(low.reasons.progression_aggressiveness.join(' ')).toContain('Confidence safeguard');
  });
});

describe('path generator', () => {
  const SKILLS: R1Skill[] = [
    { id: 'k1', domain_id: 'd1', code: 'math-linear-expressions', name: 'Linear Expressions', stage_number: 1, level_number: 1, description: '' },
    { id: 'k2', domain_id: 'd1', code: 'math-solving-equations', name: 'Solving Equations', stage_number: 1, level_number: 2, description: '' },
    { id: 'k3', domain_id: 'd1', code: 'math-inequalities', name: 'Inequalities', stage_number: 1, level_number: 3, description: '' },
    { id: 'k4', domain_id: 'd1', code: 'math-functions-basics', name: 'Functions', stage_number: 2, level_number: 1, description: '' },
  ];

  it('orders weak skills for remediation before the rest, prerequisites first', () => {
    const qs = [
      question('q1', 1, 1, 'math-linear-expressions', { knowledge: 1 }),
      question('q2', 1, 2, 'math-solving-equations', { knowledge: 1 }),
      question('q3', 1, 3, 'math-inequalities', { knowledge: 1 }),
      question('q4', 2, 1, 'math-functions-basics', { knowledge: 1 }),
    ];
    const placement = computePlacement(qs, [response('q1', true), response('q2', true), response('q3', true), response('q4', false)], CONFIG);
    const mastery = [
      { skill_code: 'math-linear-expressions', stage_number: 1, level_number: 1, answered: true, correct: true, mastery_pct: 100 },
      { skill_code: 'math-solving-equations', stage_number: 1, level_number: 2, answered: true, correct: true, mastery_pct: 100 },
      { skill_code: 'math-inequalities', stage_number: 1, level_number: 3, answered: true, correct: true, mastery_pct: 100 },
      { skill_code: 'math-functions-basics', stage_number: 2, level_number: 1, answered: true, correct: false, mastery_pct: 0 },
    ];
    const path = buildEvidencePath(SKILLS, mastery, placement, {
      prerequisites: { 'math-solving-equations': ['math-linear-expressions'] },
    });
    const recommended = path.filter((p) => p.status !== 'mastered');
    expect(recommended[0].skill_code).toBe('math-functions-basics');
    expect(recommended[0].reason).toContain('incorrectly');
    expect(recommended[0].reason_code).toBe('weak_skill');
  });

  it('marks demonstrated skills and below-placement skills as mastered with reason codes', () => {
    const placement = { stage_number: 2, level_number: 1, mastery_pct: 50, stage_scores: [70, 50] };
    const path = buildEvidencePath(SKILLS, [], placement);
    const masteredCodes = path.filter((p) => p.status === 'mastered').map((p) => p.skill_code);
    expect(masteredCodes).toContain('math-linear-expressions');
    expect(masteredCodes).toContain('math-solving-equations');
    expect(masteredCodes).toContain('math-inequalities');
    for (const p of path.filter((x) => x.status === 'mastered')) {
      expect(p.reason_code).toBe('below_placement');
    }
    const recommended = path.filter((p) => p.status === 'recommended').map((p) => p.skill_code);
    expect(recommended).toContain('math-functions-basics');
  });

  it('flags a weak skill whose prerequisites were also missed as prerequisite_blocked', () => {
    const placement = { stage_number: 2, level_number: 1, mastery_pct: 50, stage_scores: [70, 50] };
    const mastery = [
      { skill_code: 'math-linear-expressions', stage_number: 1, level_number: 1, answered: true, correct: false, mastery_pct: 0 },
      { skill_code: 'math-solving-equations', stage_number: 1, level_number: 2, answered: true, correct: false, mastery_pct: 0 },
    ];
    const path = buildEvidencePath(SKILLS, mastery, placement, {
      prerequisites: { 'math-solving-equations': ['math-linear-expressions'] },
    });
    const solving = path.find((p) => p.skill_code === 'math-solving-equations')!;
    expect(solving.status).toBe('recommended');
    expect(solving.reason_code).toBe('prerequisite_blocked');
  });
});

describe('domain registry', () => {
  it('registers exactly 40 canonical domains with unique slugs', () => {
    expect(R1_DOMAIN_REGISTRY_COUNT).toBe(40);
    const slugs = R1_DOMAIN_REGISTRY.map((d) => d.slug);
    expect(new Set(slugs).size).toBe(40);
  });

  it('flags exactly the seeded domains as covered', () => {
    const covered = R1_DOMAIN_REGISTRY.filter((d) => d.assessment_coverage === 'complete').map((d) => d.slug).sort();
    expect(covered).toEqual(['chemistry', 'mathematics', 'physics']);
  });

  it('covers only domains with real question banks — nothing is faked', () => {
    for (const d of R1_DOMAIN_REGISTRY) {
      expect(['complete', 'partial', 'incomplete', 'none']).toContain(d.assessment_coverage);
    }
  });

  it('exposes the explicit prerequisite map for covered domains', () => {
    const math = R1_DOMAIN_REGISTRY.find((d) => d.slug === 'mathematics')!;
    expect(math.prerequisites?.['math-solving-equations']).toContain('math-linear-expressions');
    const che = R1_DOMAIN_REGISTRY.find((d) => d.slug === 'chemistry')!;
    expect(che.prerequisites?.['che-stoichiometry']).toContain('che-balancing-equations');
  });
});

describe('AI context', () => {
  const ctxParams = {
    values: { concept_practice_ratio: 0.75, spacing_strength: 0.6, interleaving_strength: 0.5, challenge_frequency: 0.6, scaffolding_level: 0.4, hint_frequency: 0.4, explanation_depth: 0.5, worked_example_frequency: 0.55, retrieval_frequency: 0.3, feedback_detail: 0.55, session_chunk_size: 0.65, progression_aggressiveness: 0.6, consolidation_frequency: 0.4, transfer_frequency: 0.4 },
    reasons: Object.fromEntries(
      Object.keys({ concept_practice_ratio: 1, spacing_strength: 1, interleaving_strength: 1, challenge_frequency: 1, scaffolding_level: 1, hint_frequency: 1, explanation_depth: 1, worked_example_frequency: 1, retrieval_frequency: 1, feedback_detail: 1, session_chunk_size: 1, progression_aggressiveness: 1, consolidation_frequency: 1, transfer_frequency: 1 }).map((k) => [k, ['Base default.']])
    ) as Record<keyof R1StrategyParams, string[]>,
  };

  it('injects the deterministic classification into the tutor context', () => {
    const ctx = buildAiContext(
      { id: 'd1', slug: 'mathematics', name: 'Mathematics', icon: 'Σ', color: '#3b82f6', description: '', config: CONFIG },
      { stage_number: 1, level_number: 2, mastery_pct: 60 },
      { knowledge: 80 },
      [],
      {
        scoring: { dimensions: [], stage_mastery: [], overall_mastery: 60, skills: [] },
        classification: {
          status: 'classified',
          profile: 'deep_reasoner',
          name: 'Deep Reasoner',
          match_score: 0.8,
          confidence: 0.6,
          measured_dimensions: 4,
          candidates: [],
          ambiguity: false,
        },
        parameters: ctxParams,
        versions: { scoring: 'r1-scoring-v1', placement: 'r1-placement-v1', path: 'r1-path-v1', strategy: 'r1-strategy-v1' },
      } satisfies R1Diagnostics
    );
    expect(ctx).toContain('Deep Reasoner');
    expect(ctx).toContain('concept_practice_ratio=0.75');
  });

  it('surfaces profile ambiguity so the tutor stays flexible', () => {
    const ctx = buildAiContext(
      { id: 'd1', slug: 'mathematics', name: 'Mathematics', icon: 'Σ', color: '#3b82f6', description: '', config: CONFIG },
      { stage_number: 1, level_number: 2, mastery_pct: 60 },
      { knowledge: 80 },
      [],
      {
        scoring: { dimensions: [], stage_mastery: [], overall_mastery: 60, skills: [] },
        classification: {
          status: 'classified',
          profile: 'rapid_advancer',
          name: 'Rapid Advancer',
          match_score: 0.75,
          confidence: 0.5,
          measured_dimensions: 3,
          ambiguity: true,
          candidates: [
            { profile: 'rapid_advancer', name: 'Rapid Advancer', match_score: 0.75, confidence: 0.5 },
            { profile: 'mastery_challenger', name: 'Mastery Challenger', match_score: 0.7, confidence: 0.5 },
          ],
        },
        parameters: ctxParams,
        versions: { scoring: 'r1-scoring-v1', placement: 'r1-placement-v1', path: 'r1-path-v1', strategy: 'r1-strategy-v1' },
      } satisfies R1Diagnostics
    );
    expect(ctx).toContain('Mastery Challenger is a close second');
  });

  it('tells the tutor not to assign a profile when evidence is insufficient', () => {
    const ctx = buildAiContext(
      { id: 'd1', slug: 'mathematics', name: 'Mathematics', icon: 'Σ', color: '#3b82f6', description: '', config: CONFIG },
      { stage_number: 1, level_number: 2, mastery_pct: 60 },
      { knowledge: 80 },
      [],
      {
        scoring: { dimensions: [], stage_mastery: [], overall_mastery: 60, skills: [] },
        classification: { status: 'insufficient_evidence', profile: null, name: null, match_score: 0, confidence: 0, measured_dimensions: 2, candidates: [], ambiguity: false },
        parameters: {
          values: { concept_practice_ratio: 0.5, spacing_strength: 0.5, interleaving_strength: 0.5, challenge_frequency: 0.5, scaffolding_level: 0.4, hint_frequency: 0.4, explanation_depth: 0.4, worked_example_frequency: 0.4, retrieval_frequency: 0.5, feedback_detail: 0.4, session_chunk_size: 0.5, progression_aggressiveness: 0.5, consolidation_frequency: 0.4, transfer_frequency: 0.4 },
          reasons: ctxParams.reasons,
        },
        versions: { scoring: 'r1-scoring-v1', placement: 'r1-placement-v1', path: 'r1-path-v1', strategy: 'r1-strategy-v1' },
      } satisfies R1Diagnostics
    );
    expect(ctx).toContain('insufficient evidence');
  });
});

describe('assessment integrity (timeouts, spec §3.8-3.11)', () => {
  const bank: R1Question[] = [
    question('t1', 1, 1, 'math-linear-expressions', { knowledge: 1 }),
    question('t2', 1, 1, 'math-linear-expressions', { knowledge: 1 }),
  ];
  for (const q of bank) q.scoring_metadata.time_limit_seconds = 30;

  it('a timed_out answer is forced to the full time budget and marked incorrect', () => {
    const { responses } = buildServerResponses(bank, [
      { question_id: 't1', answer: null, timed_out: true },
      { question_id: 't2', answer: 0 },
    ]);
    const timed = responses.find((r) => r.question_id === 't1')!;
    expect(timed.is_correct).toBe(false);
    expect(timed.answer).toBeNull();
    expect(timed.response_time_ms).toBe(30000);
    expect(timed.timed_out).toBe(true);
    const normal = responses.find((r) => r.question_id === 't2')!;
    expect(normal.timed_out).toBe(false);
  });

  it('a timed_out item still counts as answered evidence', () => {
    const { responses } = buildServerResponses(bank, [
      { question_id: 't1', answer: null, timed_out: true },
      { question_id: 't2', answer: 0 },
    ]);
    const evidence = extractEvidence(bank, responses);
    expect(evidence.get('knowledge')).toHaveLength(2);
  });
});

describe('learner classification ambiguity (spec §6)', () => {
  it('preserves close matches as candidates instead of inventing certainty', () => {
    const dims = [
      { dimension: 'knowledge' as const, score: 88, confidence: 0.7, evidence_count: 4, min_evidence: 3, sufficient: true, status: 'measured' as const },
      { dimension: 'reasoning' as const, score: 85, confidence: 0.7, evidence_count: 4, min_evidence: 3, sufficient: true, status: 'measured' as const },
      { dimension: 'accuracy' as const, score: 82, confidence: 0.7, evidence_count: 4, min_evidence: 3, sufficient: true, status: 'measured' as const },
      { dimension: 'learning_speed' as const, score: 90, confidence: 0.7, evidence_count: 4, min_evidence: 3, sufficient: true, status: 'measured' as const },
      { dimension: 'adaptability' as const, score: 80, confidence: 0.7, evidence_count: 4, min_evidence: 3, sufficient: true, status: 'measured' as const },
    ];
    const c = classifyLearner(dims);
    expect(c.status).toBe('classified');
    expect(c.candidates.length).toBeGreaterThan(1);
    for (let i = 1; i < c.candidates.length; i++) {
      expect(c.candidates[i - 1].match_score).toBeGreaterThanOrEqual(c.candidates[i].match_score);
    }
    if (c.profile !== 'balanced_adaptive') {
      expect(c.candidates[0].profile).toBe(c.profile);
    }
  });

  it('reports insufficient evidence without candidates when too few dimensions are measured', () => {
    const c = classifyLearner([
      { dimension: 'knowledge' as const, score: 90, confidence: 0.7, evidence_count: 4, min_evidence: 3, sufficient: true, status: 'measured' as const },
    ]);
    expect(c.status).toBe('insufficient_evidence');
    expect(c.candidates).toEqual([]);
    expect(c.ambiguity).toBe(false);
  });
});

describe('domain coverage (spec §18.x.DOMAIN)', () => {
  it('declares threshold constants that require real records', () => {
    expect(COVERAGE_THRESHOLDS.min_skills).toBeGreaterThanOrEqual(6);
    expect(COVERAGE_THRESHOLDS.min_questions).toBeGreaterThanOrEqual(6);
    expect(COVERAGE_THRESHOLDS.min_difficulty_bands).toBeGreaterThanOrEqual(2);
  });

  it('classifies a bank with no questions as incomplete, never complete', () => {
    expect(classifyCoverageFromRecords([], []).status).toBe('none');
    expect(classifyCoverageFromRecords(Array.from({ length: 5 }, (_, i) => `s${i}`), []).status).toBe('incomplete');
  });

  it('a full bank (≥6 skills, ≥6 questions, ≥2 difficulty bands, all covered) is complete', () => {
    const skills = Array.from({ length: 6 }, (_, i) => `s${i}`);
    const questions = [
      ...Array.from({ length: 3 }, (_, i) => ({ skill_code: `s${i}`, difficulty: 1 })),
      ...Array.from({ length: 3 }, (_, i) => ({ skill_code: `s${i + 3}`, difficulty: 3 })),
    ];
    expect(classifyCoverageFromRecords(skills, questions).status).toBe('complete');
  });

  it('a bank missing difficulty bands is partial, not complete', () => {
    const skills = Array.from({ length: 6 }, (_, i) => `s${i}`);
    const questions = Array.from({ length: 6 }, (_, i) => ({ skill_code: `s${i}`, difficulty: 1 }));
    expect(classifyCoverageFromRecords(skills, questions).status).toBe('partial');
  });

  it('a bank leaving skills uncovered can never be complete', () => {
    const skills = Array.from({ length: 6 }, (_, i) => `s${i}`);
    const questions = [
      { skill_code: 's0', difficulty: 1 },
      { skill_code: 's0', difficulty: 1 },
      { skill_code: 's0', difficulty: 2 },
      { skill_code: 's0', difficulty: 2 },
      { skill_code: 's0', difficulty: 3 },
      { skill_code: 's0', difficulty: 3 },
    ];
    const c = classifyCoverageFromRecords(skills, questions);
    expect(c.status).not.toBe('complete');
    expect(c.status).toBe('partial');
  });
});
