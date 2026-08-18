/**
 * The spec's mandated integration scenario:
 * guided_scaffold learner in Physics, Stage 3, Level 2.
 *   - mastery 0.41 → more scaffolding / hints / retrieval, less challenge;
 *   - mastery 0.87 with independence 0.81 → scaffolding and hints fade,
 *     challenge and transfer rise.
 */
import { describe, expect, it } from 'vitest';
import { computePolicy } from '@/lib/r1/learning-policy/policy-engine';
import { supportLevel } from '@/lib/r1/learning-policy/scaffolding-policy';
import { getProfileDef } from '@/lib/r1/profiles/profiles';
import type { R1ProfileClassification } from '@/lib/r1/types';

const GUIDED: R1ProfileClassification = {
  status: 'classified',
  profile: 'guided_scaffold',
  name: getProfileDef('guided_scaffold').name,
  match_score: 0.8,
  confidence: 0.7,
  measured_dimensions: 4,
  candidates: [],
  ambiguity: false,
};

const PHYSICS = {
  domainSlug: 'physics',
  domainCategory: 'sciences',
  stage_number: 3,
  level_number: 2,
};

describe('guided_scaffold — Physics Stage 3 Level 2', () => {
  it('at mastery 0.41: heavy support, hints and retrieval; low challenge', () => {
    const policy = computePolicy({ ...PHYSICS, mastery_pct: 41, profile: GUIDED });

    // Scaffolding: explicit support mode, not independence.
    expect(supportLevel(policy.scaffolding)).toBeGreaterThanOrEqual(supportLevel('completion'));
    expect(policy.scaffolding).not.toBe('independent');

    // Hints: high hint frequency and a generous hint budget.
    expect(policy.params.hint_frequency).toBeGreaterThan(0.5);
    expect(policy.max_hints).toBeGreaterThanOrEqual(2);

    // Retrieval: recall-first with a substantial recall share.
    expect(policy.retrieval).toBe('recall-first');
    expect(policy.retrieval_share).toBeGreaterThanOrEqual(0.5);

    // Worked examples: the primary instructional form.
    expect(policy.params.worked_example_frequency).toBeGreaterThan(0.5);
    expect(policy.lesson_format).toBe('example-first');

    // Challenge: held back while fundamentals solidify.
    expect(policy.params.challenge_frequency).toBeLessThan(0.45);
    expect(policy.transfer_stage).toBe(0);
  });

  it('at mastery 0.87 + independence 0.81: support fades, challenge and transfer rise', () => {
    const low = computePolicy({ ...PHYSICS, mastery_pct: 41, profile: GUIDED });
    const high = computePolicy({
      ...PHYSICS,
      mastery_pct: 87,
      profile: GUIDED,
      independence: 81,
    });

    // Scaffolding: gone — the learner solves independently.
    expect(supportLevel(high.scaffolding)).toBeLessThan(supportLevel(low.scaffolding));
    expect(high.scaffolding).toBe('independent');
    expect(high.params.scaffolding_level).toBeLessThan(low.params.scaffolding_level);

    // Hints: faded.
    expect(high.params.hint_frequency).toBeLessThan(low.params.hint_frequency);

    // Challenge + progression + transfer: ramped up.
    expect(high.params.challenge_frequency).toBeGreaterThan(low.params.challenge_frequency);
    expect(high.params.progression_aggressiveness).toBeGreaterThan(
      low.params.progression_aggressiveness
    );
    expect(high.params.transfer_frequency).toBeGreaterThan(low.params.transfer_frequency);
    expect(high.transfer_stage).toBeGreaterThan(low.transfer_stage);
  });

  it('the same learner at the same mastery, but mastery_challenger profile, gets far less support', () => {
    const challenger: R1ProfileClassification = {
      status: 'classified',
      profile: 'mastery_challenger',
      name: getProfileDef('mastery_challenger').name,
      match_score: 0.8,
      confidence: 0.7,
      measured_dimensions: 4,
      candidates: [],
      ambiguity: false,
    };
    const g = computePolicy({ ...PHYSICS, mastery_pct: 41, profile: GUIDED });
    const m = computePolicy({ ...PHYSICS, mastery_pct: 41, profile: challenger });
    expect(supportLevel(g.scaffolding)).toBeGreaterThan(supportLevel(m.scaffolding));
    expect(g.params.hint_frequency).toBeGreaterThan(m.params.hint_frequency + 0.4);
    expect(g.params.challenge_frequency).toBeLessThan(m.params.challenge_frequency);
    expect(g.params.worked_example_frequency).toBeGreaterThan(m.params.worked_example_frequency);
  });
});