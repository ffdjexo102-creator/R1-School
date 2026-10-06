import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  SIMULATIONS,
  SIMULATION_CATEGORIES,
  DISCIPLINE_GROUPS,
  categoryLabel,
  difficultyLabel,
  getCategoryById,
  getSimulationById,
  getSimulationsByCategory,
  searchSimulations,
} from './registry';

const builtSimsDir = join(process.cwd(), 'public', 'phet', 'sims');

describe('simulation registry', () => {
  it('exposes every built simulation with a matching build artifact', () => {
    const phetBuilt = readdirSync(builtSimsDir).sort();
    const registeredIds = SIMULATIONS.map((s) => s.id).sort();
    // Every registered simulation is a local PhET build and must have a built artifact
    for (const id of registeredIds) {
      expect(phetBuilt).toContain(id);
    }
    for (const sim of SIMULATIONS) {
      expect(sim.launchUrl).toBe(`/phet/sims/${sim.id}/${sim.file}`);
      expect(readdirSync(join(builtSimsDir, sim.id))).toContain(sim.file);
    }
  });

  it('has 100% verified PhET simulations with correct metadata (109/109)', () => {
    expect(SIMULATIONS.length).toBe(109);
    for (const sim of SIMULATIONS) {
      expect(sim.verified).toBe(true);
      expect(sim.isAvailable).toBe(true);
      expect(sim.isInteractive).toBe(true);
      expect(sim.phetUrl).toMatch(/^https:\/\/phet\.colorado\.edu\/en\/simulations\//);
      expect(sim.launchUrl).toBe(`/phet/sims/${sim.id}/${sim.file}`);
    }
  });

  it('assigns unique ids and valid categories', () => {
    const ids = SIMULATIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const sim of SIMULATIONS) {
      expect(getCategoryById(sim.category)).toBeDefined();
    }
  });

  it('covers every discipline with at least one simulation', () => {
    for (const group of DISCIPLINE_GROUPS) {
      const sims = SIMULATIONS.filter(s=> s.discipline===group.id);
      expect(sims.length, `discipline ${group.id} should have simulations`).toBeGreaterThan(0);
    }
    // Categories should be valid, but not every category needs a simulation (e.g., interdisciplinary is optional)
    for (const sim of SIMULATIONS) {
      expect(getCategoryById(sim.category)).toBeDefined();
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