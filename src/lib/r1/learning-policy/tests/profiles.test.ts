import { describe, expect, it } from 'vitest';
import {
  POLICY_PROFILE_CODES,
  R1_POLICY_PROFILES,
  getPolicyProfileDef,
} from '@/lib/r1/learning-policy/profiles';
import { R1_PROFILES, getProfileDef } from '@/lib/r1/profiles/profiles';
import type { R1ProfileCode } from '@/lib/r1/types';

describe('the 14 policy profiles', () => {
  it('defines all 14 canonical profiles', () => {
    expect(R1_POLICY_PROFILES).toHaveLength(14);
    expect(POLICY_PROFILE_CODES).toHaveLength(14);
  });

  it('matches the existing R1 profile codes exactly (single source of truth)', () => {
    const existing = R1_PROFILES.map((p) => p.code).sort();
    expect([...POLICY_PROFILE_CODES].sort()).toEqual(existing);
  });

  it('reuses the existing base_strategy — no second parameter system', () => {
    for (const code of POLICY_PROFILE_CODES) {
      const def = getPolicyProfileDef(code);
      expect(def.base_strategy).toEqual(getProfileDef(code).base_strategy);
    }
  });

  it('every profile has a full policy signature', () => {
    for (const def of R1_POLICY_PROFILES) {
      expect(def.instructional_priority.length).toBeGreaterThan(10);
      expect(def.lesson_format.length).toBeGreaterThan(0);
      expect(def.retrieval_mode).toMatch(/^(recall-first|recall-after-explanation|production)$/);
      expect(def.metacognitive).toMatch(/^(none|light|predict-reflect|confidence-cycle)$/);
      expect(def.max_hints_base).toBeGreaterThanOrEqual(0);
      expect(def.max_hints_base).toBeLessThanOrEqual(4);
      expect(def.dynamic_rules.scaffold_fade_at).toBeGreaterThanOrEqual(30);
      expect(def.dynamic_rules.scaffold_fade_at).toBeLessThanOrEqual(75);
      expect(def.dynamic_rules.transfer_ramp_at).toBeGreaterThanOrEqual(30);
      expect(def.dynamic_rules.transfer_ramp_at).toBeLessThanOrEqual(80);
    }
  });

  it('produces 14 genuinely different mechanism signatures', () => {
    const signatures = new Set(
      R1_POLICY_PROFILES.map((p) => JSON.stringify(p.mechanism_deltas))
    );
    expect(signatures.size).toBe(14);
  });

  it('guided_scaffold fades support late; mastery_challenger fades immediately', () => {
    const guided = getPolicyProfileDef('guided_scaffold');
    const challenger = getPolicyProfileDef('mastery_challenger');
    expect(guided.dynamic_rules.scaffold_fade_at).toBeGreaterThan(
      challenger.dynamic_rules.scaffold_fade_at + 30
    );
    expect(guided.max_hints_base).toBeGreaterThan(challenger.max_hints_base);
  });

  it('transfer_specialist ramps transfer early; foundational_builder late', () => {
    const t = getPolicyProfileDef('transfer_specialist');
    const f = getPolicyProfileDef('foundational_builder');
    expect(t.dynamic_rules.transfer_ramp_at).toBeLessThan(f.dynamic_rules.transfer_ramp_at - 30);
  });

  it('every code resolves through getPolicyProfileDef', () => {
    for (const code of POLICY_PROFILE_CODES as R1ProfileCode[]) {
      expect(getPolicyProfileDef(code).code).toBe(code);
    }
  });
});