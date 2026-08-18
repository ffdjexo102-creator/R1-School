import { describe, expect, it } from 'vitest';
import { computePolicy, buildPolicyExecutionBlock } from '@/lib/r1/learning-policy/policy-engine';
import { supportLevel } from '@/lib/r1/learning-policy/scaffolding-policy';
import { getProfileDef } from '@/lib/r1/profiles/profiles';
import type { R1ProfileClassification, R1ProfileCode } from '@/lib/r1/types';

function classified(code: R1ProfileCode): R1ProfileClassification {
  return {
    status: 'classified',
    profile: code,
    name: getProfileDef(code).name,
    match_score: 0.8,
    confidence: 0.7,
    measured_dimensions: 4,
    candidates: [],
    ambiguity: false,
  };
}

const BASE_INPUT = {
  domainSlug: 'physics',
  domainCategory: 'sciences',
  stage_number: 1,
  level_number: 1,
  mastery_pct: 50,
};

function policyFor(code: R1ProfileCode) {
  return computePolicy({ ...BASE_INPUT, profile: classified(code) });
}

describe('R1 learning policy — determinism and honesty', () => {
  it('is fully deterministic: identical input produces identical output', () => {
    const a = computePolicy({ ...BASE_INPUT, profile: classified('guided_scaffold') });
    const b = computePolicy({ ...BASE_INPUT, profile: classified('guided_scaffold') });
    expect(a.params).toEqual(b.params);
    expect(a.mechanisms).toEqual(b.mechanisms);
    expect(a.execution_block).toBe(b.execution_block);
  });

  it('clamps every parameter into [0, 1] at any extreme', () => {
    const policy = computePolicy({
      ...BASE_INPUT,
      mastery_pct: 0,
      profile: classified('mastery_challenger'),
      recentPerformance: { recent_accuracy: 10, error_streak: 9, hint_dependency: 0.9 },
      focusState: { fatigue: 1 },
    });
    for (const v of Object.values(policy.params)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('makes no profile claims when evidence is insufficient', () => {
    const policy = computePolicy({
      ...BASE_INPUT,
      profile: {
        status: 'insufficient_evidence',
        profile: null,
        name: null,
        match_score: 0,
        confidence: 0,
        measured_dimensions: 1,
        candidates: [],
        ambiguity: false,
      },
    });
    expect(policy.profile).toBeNull();
    expect(policy.profile_name).toBeNull();
    expect(policy.lesson_format).toBe('concept-first');
    expect(policy.version).toBe('r1-policy-v1');
  });

  it('records documented policy reasons on the params', () => {
    const policy = policyFor('guided_scaffold');
    expect(
      policy.reasons.scaffolding_level.some((r) => r.startsWith('Policy: mastery'))
    ).toBe(true);
    expect(
      policy.reasons.challenge_frequency.some((r) => r.startsWith('Policy: mastery'))
    ).toBe(true);
  });
});

describe('R1 learning policy — the 14 profiles produce genuinely different policies', () => {
  it('foundational_builder scaffolds far more than mastery_challenger', () => {
    const foundational = policyFor('foundational_builder');
    const challenger = policyFor('mastery_challenger');
    expect(foundational.params.scaffolding_level).toBeGreaterThan(
      challenger.params.scaffolding_level + 0.4
    );
    expect(supportLevel(foundational.scaffolding)).toBeGreaterThan(
      supportLevel(challenger.scaffolding)
    );
  });

  it('retrieval_reinforcer retrieves far more than independent_investigator', () => {
    const r = policyFor('retrieval_reinforcer');
    const i = policyFor('independent_investigator');
    expect(r.params.retrieval_frequency).toBeGreaterThan(i.params.retrieval_frequency + 0.3);
    expect(r.retrieval_share).toBeGreaterThan(i.retrieval_share);
    expect(r.retrieval).toBe('recall-first');
  });

  it('guided_scaffold hints far more than mastery_challenger', () => {
    const g = policyFor('guided_scaffold');
    const m = policyFor('mastery_challenger');
    expect(g.params.hint_frequency).toBeGreaterThan(m.params.hint_frequency + 0.4);
    expect(g.max_hints).toBeGreaterThan(m.max_hints);
  });

  it('rapid_advancer progresses faster than focus_sustainer', () => {
    const r = policyFor('rapid_advancer');
    const f = policyFor('focus_sustainer');
    expect(r.params.progression_aggressiveness).toBeGreaterThan(
      f.params.progression_aggressiveness + 0.3
    );
  });

  it('focus_sustainer keeps chunks smaller than rapid_advancer', () => {
    const f = policyFor('focus_sustainer');
    const r = policyFor('rapid_advancer');
    expect(f.params.session_chunk_size).toBeGreaterThan(r.params.session_chunk_size + 0.2);
  });

  it('deep_reasoner explains deeper than retrieval_reinforcer', () => {
    const d = policyFor('deep_reasoner');
    const r = policyFor('retrieval_reinforcer');
    expect(d.params.explanation_depth).toBeGreaterThan(r.params.explanation_depth + 0.1);
    expect(d.lesson_format).toBe('concept-first');
  });

  it('deliberate_accuracy gives more diagnostic feedback than independent_investigator', () => {
    const d = policyFor('deliberate_accuracy');
    const i = policyFor('independent_investigator');
    expect(d.params.feedback_detail).toBeGreaterThan(i.params.feedback_detail + 0.3);
  });

  it('transfer_specialist transfers far more than focus_sustainer', () => {
    const t = policyFor('transfer_specialist');
    const f = policyFor('focus_sustainer');
    expect(t.params.transfer_frequency).toBeGreaterThan(f.params.transfer_frequency + 0.2);
    expect(t.transfer_stage).toBeGreaterThan(f.transfer_stage);
  });

  it('mastery_challenger challenges far more than foundational_builder', () => {
    const m = policyFor('mastery_challenger');
    const f = policyFor('foundational_builder');
    expect(m.params.challenge_frequency).toBeGreaterThan(f.params.challenge_frequency + 0.5);
    expect(m.lesson_format).toBe('challenge-first');
  });

  it('independent_investigator offers no hints; guided_scaffold offers many', () => {
    expect(policyFor('independent_investigator').max_hints).toBe(0);
    expect(policyFor('guided_scaffold').max_hints).toBeGreaterThanOrEqual(2);
  });

  it('confidence_calibrator runs the confidence cycle; focus_sustainer stays light', () => {
    expect(policyFor('confidence_calibrator').metacognitive).toBe('confidence-cycle');
    expect(policyFor('focus_sustainer').metacognitive).toBe('light');
  });

  it('balanced_adaptive stays neutral on every mechanism', () => {
    const b = policyFor('balanced_adaptive');
    for (const v of Object.values(b.mechanisms)) {
      expect(Math.abs(v - 0.5)).toBeLessThan(0.001);
    }
    expect(b.profile).toBe('balanced_adaptive');
  });

  it('every profile has a distinct mechanism signature', () => {
    const codes: R1ProfileCode[] = [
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
    const signatures = new Set(
      codes.map((c) => JSON.stringify(policyFor(c).mechanisms))
    );
    expect(signatures.size).toBe(codes.length);
  });
});

describe('R1 learning policy — short-horizon state responds without re-classifying', () => {
  it('error streaks restore support and back off difficulty', () => {
    const calm = policyFor('guided_scaffold');
    const stressed = computePolicy({
      ...BASE_INPUT,
      profile: classified('guided_scaffold'),
      recentPerformance: { error_streak: 4 },
    });
    expect(stressed.params.scaffolding_level).toBeGreaterThan(calm.params.scaffolding_level);
    expect(stressed.params.challenge_frequency).toBeLessThan(calm.params.challenge_frequency);
  });

  it('low recent accuracy adds consolidation and lowers challenge', () => {
    const calm = policyFor('retrieval_reinforcer');
    const shaky = computePolicy({
      ...BASE_INPUT,
      profile: classified('retrieval_reinforcer'),
      recentPerformance: { recent_accuracy: 40 },
    });
    expect(shaky.params.consolidation_frequency).toBeGreaterThan(calm.params.consolidation_frequency);
    expect(shaky.params.challenge_frequency).toBeLessThan(calm.params.challenge_frequency);
  });

  it('high fatigue shrinks chunks and eases difficulty', () => {
    const calm = policyFor('focus_sustainer');
    const tired = computePolicy({
      ...BASE_INPUT,
      profile: classified('focus_sustainer'),
      focusState: { fatigue: 0.85 },
    });
    expect(tired.params.session_chunk_size).toBeGreaterThan(calm.params.session_chunk_size);
    expect(tired.params.challenge_frequency).toBeLessThan(calm.params.challenge_frequency);
  });

  it('high independence removes hints and scaffolding', () => {
    const calm = policyFor('structured_practitioner');
    const autonomous = computePolicy({
      ...BASE_INPUT,
      profile: classified('structured_practitioner'),
      independence: 90,
    });
    expect(autonomous.params.hint_frequency).toBeLessThan(calm.params.hint_frequency);
    expect(autonomous.params.scaffolding_level).toBeLessThan(calm.params.scaffolding_level);
  });
});

describe('R1 learning policy — execution block', () => {
  it('carries the deterministic instructions the LLM must execute', () => {
    const block = buildPolicyExecutionBlock(
      computePolicy({ ...BASE_INPUT, profile: classified('guided_scaffold') })
    );
    expect(block).toContain('INSTRUCTIONAL POLICY');
    expect(block).toContain('guided_scaffold');
    expect(block).toContain('Scaffolding mode:');
    expect(block).toContain('Key parameters:');
    expect(block).toContain('Error responses');
    expect(block).toContain('Avoid:');
  });

  it('lists due reviews when provided', () => {
    const block = buildPolicyExecutionBlock(
      computePolicy({ ...BASE_INPUT, profile: classified('retrieval_reinforcer') }),
      ['kinematics', 'forces']
    );
    expect(block).toContain('kinematics, forces');
  });
});