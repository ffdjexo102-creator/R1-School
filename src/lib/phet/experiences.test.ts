// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  generateActivitiesForSim,
  getExperienceForSim,
  getCompletionPercent,
  toggleActivityCompletion,
  saveNotesForSim,
} from './experiences';
import { SIMULATIONS, getSimulationById } from './registry';

describe('Physics Lab experience system', () => {
  const sim = getSimulationById('projectile-motion')!;
  it('generates exactly 6 activities per simulation', () => {
    const activities = generateActivitiesForSim(sim);
    expect(activities).toHaveLength(6);
    const kinds = activities.map((a) => a.kind);
    expect(new Set(kinds).size).toBe(6);
    expect(kinds).toEqual(
      expect.arrayContaining([
        'exploration',
        'guided',
        'challenge',
        'investigation',
        'questions',
        'conclusion',
      ])
    );
    for (const a of activities) {
      expect(a.simId).toBe(sim.id);
      expect(a.title).toBeTruthy();
      expect(a.instructions.length).toBeGreaterThan(0);
      expect(a.estimatedMinutes).toBeGreaterThan(0);
    }
  });

  it('returns an experience with total activities and minutes', () => {
    const exp = getExperienceForSim('projectile-motion');
    expect(exp).toBeTruthy();
    expect(exp!.totalActivities).toBe(6);
    expect(exp!.estimatedTotalMinutes).toBeGreaterThan(0);
    expect(exp!.activities.length).toBe(6);
  });

  it('returns null for unknown simulations', () => {
    expect(getExperienceForSim('does-not-exist')).toBeNull();
  });

  it('tracks completion state', () => {
    const activities = generateActivitiesForSim(sim);
    const firstId = activities[0].id;
    // Completion is localStorage-backed; in jsdom it still works
    const next = toggleActivityCompletion(sim.id, firstId);
    expect(next[sim.id].completedActivities).toContain(firstId);
    const again = toggleActivityCompletion(sim.id, firstId);
    expect(again[sim.id].completedActivities).not.toContain(firstId);
  });

  it('computes completion percent for all sims', () => {
    for (const s of SIMULATIONS.slice(0, 10)) {
      const pct = getCompletionPercent(s.id);
      expect(pct).toBeGreaterThanOrEqual(0);
      expect(pct).toBeLessThanOrEqual(100);
    }
  });

  it('every simulation has an experience with 6 activities', () => {
    for (const s of SIMULATIONS) {
      const exp = getExperienceForSim(s.id);
      expect(exp, `no experience for ${s.id}`).toBeTruthy();
      expect(exp!.totalActivities).toBe(6);
    }
  });
});