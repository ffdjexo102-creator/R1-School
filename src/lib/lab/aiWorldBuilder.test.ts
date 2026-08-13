import { describe, it, expect } from 'vitest';
import {
  PHYSICS_CAPABILITIES,
  getCapability,
} from './capabilityRegistry';
import {
  buildAiWorldSystemPrompt,
  buildResult,
  extractDefinitionJson,
  scanBalancedObject,
  analyzeDefinitionCapabilities,
  capabilitiesContextText,
  summarizeDefinition,
} from './aiWorldBuilder';
import { getDefinitionByPrompt, getSeed } from './experiments';

describe('capability registry integrity', () => {
  it('every capability id is unique (no duplicate map keys)', () => {
    const ids = PHYSICS_CAPABILITIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('spring-themed capabilities have distinct ids', () => {
    expect(getCapability('springs').name).toBe('Spring Joints (Hooke\'s Law)');
    expect(getCapability('springConstraints').name).toBe('Spring Constraints');
    expect(getCapability('springPotentialEnergy').name).toBe('Spring Potential Energy');
  });

  it('helpers resolve capabilities and supported set', () => {
    expect(getCapability('gravity').status).toBe('supported');
    expect(getCapability('buoyancy').status).toBe('planned');
    expect(capabilitiesContextText()).toContain('gravity: supported');
    expect(capabilitiesContextText()).toContain('buoyancy: planned');
  });
});

describe('AI world prompt builder', () => {
  it('embeds the schema hint and JSON-only rules', () => {
    const p = buildAiWorldSystemPrompt();
    expect(p).toContain('"schemaVersion": 1');
    expect(p).toContain('Reply with ONLY a single JSON object');
    expect(p).toContain('Never emit executable code');
  });

  it('tells the model exactly what the engine supports', () => {
    const p = buildAiWorldSystemPrompt();
    expect(p).toContain('Capabilities you may use');
    expect(p).toContain('revoluteJoints: supported');
    expect(p).toContain('buoyancy: planned');
  });
});

describe('extractDefinitionJson', () => {
  const valid = '{"schemaVersion":1,"id":"x","title":"T"}';
  it('parses bare JSON', () => {
    expect(extractDefinitionJson(valid)).toEqual({ schemaVersion: 1, id: 'x', title: 'T' });
  });
  it('strips markdown fences', () => {
    expect(extractDefinitionJson('```json\n' + valid + '\n```')).toEqual({ schemaVersion: 1, id: 'x', title: 'T' });
    expect(extractDefinitionJson('```\n' + valid + '\n```')).toEqual({ schemaVersion: 1, id: 'x', title: 'T' });
  });
  it('extracts JSON wrapped in prose', () => {
    const raw = 'Sure! Here is your experiment:\n' + valid + '\nHope that helps.';
    expect(extractDefinitionJson(raw)).toEqual({ schemaVersion: 1, id: 'x', title: 'T' });
  });
  it('balances braces inside string values', () => {
    const tricky = '{"id":"a","note":"a { b } c","nested":{"v":1}}';
    expect(scanBalancedObject(tricky)).toBe(tricky);
    expect(extractDefinitionJson(tricky)).toEqual({ id: 'a', note: 'a { b } c', nested: { v: 1 } });
  });
  it('returns null for garbage', () => {
    expect(extractDefinitionJson('no json here')).toBeNull();
    expect(extractDefinitionJson('{ broken')).toBeNull();
    expect(extractDefinitionJson('')).toBeNull();
  });
});

describe('analyzeDefinitionCapabilities', () => {
  it('free fall uses gravity + energy, all supported', () => {
    const def = getSeed('free_fall')!;
    const { capabilities, warnings } = analyzeDefinitionCapabilities(def);
    const ids = capabilities.map((c) => c.id);
    expect(ids).toContain('gravity');
    expect(ids).toContain('energy');
    expect(ids).toContain('conservationOfEnergy');
    expect(warnings).toEqual([]);
  });

  it('spring oscillator reports the springs capability', () => {
    const def = getSeed('spring_oscillator')!;
    const { capabilities } = analyzeDefinitionCapabilities(def);
    const ids = capabilities.map((c) => c.id);
    expect(ids).toContain('springs');
    expect(ids).toContain('periodicMotion');
  });

  it('pendulum reports revolute joint + periodic motion', () => {
    const def = getDefinitionByPrompt('pendulum')!;
    const { capabilities } = analyzeDefinitionCapabilities(def);
    const ids = capabilities.map((c) => c.id);
    expect(ids).toContain('revoluteJoints');
    expect(ids).toContain('periodicMotion');
  });

  it('friction lab reports friction; forces lab reports userForces', () => {
    const friction = analyzeDefinitionCapabilities(getDefinitionByPrompt('friction')!);
    expect(friction.capabilities.map((c) => c.id)).toContain('friction');

    const forces = analyzeDefinitionCapabilities(getDefinitionByPrompt('force-motion')!);
    expect(forces.capabilities.map((c) => c.id)).toContain('userForces');
  });

  it('projectile launch implies an initial impulse', () => {
    const def = getDefinitionByPrompt('projectile')!;
    const { capabilities } = analyzeDefinitionCapabilities(def);
    expect(capabilities.map((c) => c.id)).toContain('impulse');
  });

  it('never claims planned capabilities for supported seeds', () => {
    for (const pattern of ['free-fall', 'projectile', 'force-motion', 'spring-oscillation', 'pendulum', 'friction']) {
      const def = getDefinitionByPrompt(pattern)!;
      const { capabilities, warnings } = analyzeDefinitionCapabilities(def);
      for (const c of capabilities) {
        expect(c.status, `${pattern} claimed unsupported: ${c.id}`).not.toBe('planned');
      }
      expect(warnings).toEqual([]);
    }
  });
});

describe('summarizeDefinition', () => {
  it('labels ai vs seed sources', () => {
    const def = getSeed('free_fall')!;
    expect(summarizeDefinition(def, 'ai')).toContain('Built from your prompt');
    expect(summarizeDefinition(def, 'seed')).toContain('Offline seed fallback');
    expect(summarizeDefinition(def, 'seed')).toContain(def.description);
  });

  it('falls back to the title when a description is missing', () => {
    const def = { ...getSeed('free_fall')!, description: '' };
    expect(summarizeDefinition(def, 'seed')).toContain(def.title);
  });
});

describe('buildResult — the exact response /lab/builder consumes', () => {
  // Mirrors the route flow for the offline fallback (no NVIDIA key):
  // prompt "gravity / free fall" → fallbackDefinition → free_fall seed → buildResult.
  it('free-fall prompt yields a world whose enginePlan names the executed capabilities', () => {
    const def = getSeed('free_fall');
    expect(def).toBeDefined();
    const result = buildResult(def!, 'seed');

    // The UI contract: definition + capabilities + warnings + enginePlan.
    expect(result.definition.id).toBe('free_fall');
    expect(result.source).toBe('seed');
    expect(result.capabilities.length).toBeGreaterThan(0);
    expect(result.enginePlan).toBeDefined();
    expect(result.enginePlan.definitionId).toBe('free_fall');

    // Physics comes from the capability graph, not the prompt/AI.
    const ids = result.enginePlan.capabilityNodeIds;
    expect(ids).toContain('mech.newton2');
    expect(ids).toContain('mech.Newton-laws');
    expect(ids).toContain('mech.gravitation');
    // No horizontal launch → no projectile claim.
    expect(ids).not.toContain('mech.projectile-motion');

    // Solver selected from the registry for a constrained world.
    expect(result.enginePlan.solver.solverId).toBe('solver.constraint-pgs');
    expect(result.enginePlan.solverName.length).toBeGreaterThan(0);

    // Energy measurement in the definition → conservation expectation surfaced.
    const ruleIds = result.enginePlan.conservationExpectations.map((c) => c.ruleId);
    expect(ruleIds).toContain('conservation.energy');
  });

  it('every resolution role is one of the engine engagement roles', () => {
    const result = buildResult(getSeed('free_fall')!, 'seed');
    const roles = new Set(result.enginePlan.resolutions.map((r) => r.role));
    for (const role of roles) {
      expect(['engine-executed', 'analytic-oracle', 'boundary', 'constraint', 'conservation', 'observable', 'solver']).toContain(role);
    }
    expect(result.enginePlan.boundaryConditions.length).toBeGreaterThan(0);
    expect(result.enginePlan.initialConditions.length).toBeGreaterThan(0);
  });
});
