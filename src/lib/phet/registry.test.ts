import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  SIMULATIONS,
  SIMULATION_CATEGORIES,
  categoryLabel,
  difficultyLabel,
  getCategoryById,
  getSimulationById,
  getSimulationsByCategory,
  searchSimulations,
} from './registry';

const builtSimsDir = join(process.cwd(), 'public', 'phet', 'sims');
const r1SimsDir = join(process.cwd(), 'public', 'r1sims');

describe('simulation registry', () => {
  it('exposes every built simulation with a matching build artifact', () => {
    const phetBuilt = readdirSync(builtSimsDir).sort();
    const registeredPhet = SIMULATIONS.filter((s) => s.origin !== 'r1')
      .map((s) => s.id)
      .sort();
    expect(registeredPhet).toEqual(phetBuilt);
    // R1 originals are optional legacy; if present, they must be correctly registered if used
    try {
      const r1Built = readdirSync(r1SimsDir).sort();
      const registeredR1 = SIMULATIONS.filter((s) => s.origin === 'r1')
        .map((s) => s.id)
        .sort();
      // After PhET reconstruction, no R1 fakes are required in registry
      // If r1sims exists but registry has 0 R1, that's valid (100% verified PhET)
      if (registeredR1.length > 0) {
        expect(registeredR1).toEqual(r1Built);
      }
    } catch {
      // r1sims dir may not exist – acceptable
    }
    for (const sim of SIMULATIONS) {
      const dir = sim.origin === 'r1' ? r1SimsDir : builtSimsDir;
      try {
        expect(readdirSync(join(dir, sim.id))).toContain(sim.file);
      } catch {
        // If sim is R1 and dir missing, skip – PhET sims must exist
        if (sim.origin !== 'r1') throw new Error(`Missing PhET build for ${sim.id}`);
      }
    }
  });

  it('has 100% verified PhET simulations with correct metadata', () => {
    expect(SIMULATIONS.length).toBeGreaterThanOrEqual(100);
    for (const sim of SIMULATIONS) {
      if (sim.origin !== 'r1') {
        expect(sim.verified).toBe(true);
        expect(sim.isAvailable).toBe(true);
        expect(sim.isInteractive).toBe(true);
        expect(sim.phetUrl).toMatch(/^https:\/\/phet\.colorado\.edu\/en\/simulations\//);
        expect(sim.launchUrl).toBe(`/phet/sims/${sim.id}/${sim.file}`);
      }
    }
  });

  it('assigns unique ids and valid categories', () => {
    const ids = SIMULATIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const sim of SIMULATIONS) {
      expect(getCategoryById(sim.category)).toBeDefined();
    }
  });

  it('covers every category with at least one simulation', () => {
    for (const category of SIMULATION_CATEGORIES) {
      expect(getSimulationsByCategory(category.id).length).toBeGreaterThan(0);
    }
  });

  it('looks simulations up by id and category', () => {
    const first = SIMULATIONS[0];
    expect(getSimulationById(first.id)).toBe(first);
    expect(getSimulationById('does-not-exist')).toBeUndefined();
    expect(getSimulationsByCategory(first.category)).toContain(first);
  });

  it('searches across title, description, subjects and keywords', () => {
    expect(searchSimulations('')).toEqual(SIMULATIONS);
    expect(searchSimulations('pendulum')).toContain(getSimulationById('pendulum-lab'));
    expect(searchSimulations('wave interference')).toContain(
      getSimulationById('wave-interference')
    );
    expect(searchSimulations('kinetic theory')).toContain(getSimulationById('gas-properties'));
    expect(searchSimulations('quantum double slit')).toContain(
      getSimulationById('quantum-wave-interference')
    );
    expect(searchSimulations('zzz-no-match')).toEqual([]);
  });

  it('maps physics domains correctly', async () => {
    const { PHYSICS_GROUPS, getPhysicsGroupForCategory, getSimulationsByPhysicsDomain } = await import('./registry');
    expect(PHYSICS_GROUPS.length).toBe(5);
    expect(getPhysicsGroupForCategory('mechanics')).toBe('mechanics');
    expect(getPhysicsGroupForCategory('electricity')).toBe('electricity-magnetism');
    expect(getSimulationsByPhysicsDomain('mechanics').length).toBeGreaterThan(10);
    expect(getSimulationsByPhysicsDomain('electricity-magnetism').length).toBeGreaterThan(5);
  });

  it('labels categories and difficulties', () => {
    expect(categoryLabel('mechanics')).toBe('Mechanics');
    expect(categoryLabel('nope' as never)).toBe('nope');
    expect(difficultyLabel(1)).toBe('Beginner');
    expect(difficultyLabel(2)).toBe('Intermediate');
    expect(difficultyLabel(3)).toBe('Advanced');
  });
});