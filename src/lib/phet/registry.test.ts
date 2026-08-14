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

describe('simulation registry', () => {
  it('exposes every built simulation with a matching build artifact', () => {
    const built = readdirSync(builtSimsDir).sort();
    const registered = SIMULATIONS.map((s) => s.id).sort();
    expect(registered).toEqual(built);
    for (const sim of SIMULATIONS) {
      expect(readdirSync(join(builtSimsDir, sim.id))).toContain(sim.file);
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
    expect(searchSimulations('pendulum')).toEqual([getSimulationById('pendulum-lab')]);
    expect(searchSimulations('kinetic theory')).toContain(getSimulationById('gas-properties'));
    expect(searchSimulations('quantum double slit')).toContain(
      getSimulationById('quantum-wave-interference')
    );
    expect(searchSimulations('zzz-no-match')).toEqual([]);
  });

  it('labels categories and difficulties', () => {
    expect(categoryLabel('mechanics')).toBe('Mechanics');
    expect(categoryLabel('nope' as never)).toBe('nope');
    expect(difficultyLabel(1)).toBe('Beginner');
    expect(difficultyLabel(2)).toBe('Intermediate');
    expect(difficultyLabel(3)).toBe('Advanced');
  });
});