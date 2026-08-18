import { describe, expect, it } from 'vitest';
import {
  attemptScore,
  calculateFloorXp,
  climbPosition,
  stageCompletionXp,
  towerStageLevel,
  xpMultiplierFor,
} from '@/lib/tower/xp';

describe('calculateFloorXp (mirror of SQL floor_xp)', () => {
  it('matches the seeded defaults exactly', () => {
    expect(calculateFloorXp(1, 'GUIDED')).toBe(1); // 0.4 rounds to 0, clamped to 1
    expect(calculateFloorXp(10, 'MEDIUM')).toBe(8);
    expect(calculateFloorXp(1010, 'MEDIUM')).toBe(Math.round(0.8 * 1010 * 1));
    expect(calculateFloorXp(1000, 'IMPOSSIBLE')).toBe(1600);
    expect(calculateFloorXp(1, 'EASY')).toBe(1); // GREATEST(1, ...)
  });

  it('never returns 0 (SQL GREATEST(1, …) clamp)', () => {
    expect(calculateFloorXp(1, 'GUIDED')).toBeGreaterThanOrEqual(1);
  });
});

describe('towerStageLevel (mirror of SQL tower_stage_level)', () => {
  const L = 9;
  const B = 100;
  const K = (B * L * (L + 1)) / 2; // 4500

  it('stage 1 level 1 at zero XP', () => {
    expect(towerStageLevel(0)).toEqual({ stage: 1, level: 1 });
  });

  it('stage 1 completes exactly at cumulative K·1', () => {
    expect(towerStageLevel(K - 1).stage).toBe(1);
    expect(towerStageLevel(K).stage).toBe(2);
  });

  it('level resets to 1 when a stage completes', () => {
    expect(towerStageLevel(K).level).toBe(1);
  });

  it('levels are clamped to [1, L]', () => {
    expect(towerStageLevel(1).level).toBeGreaterThanOrEqual(1);
    expect(towerStageLevel(K - 1).level).toBeLessThanOrEqual(L);
  });

  it('monotonically non-decreasing in XP', () => {
    let prev = { stage: 0, level: 0 };
    for (let xp = 0; xp <= 30000; xp += 37) {
      const cur = towerStageLevel(xp);
      expect(cur.stage * 1000 + cur.level).toBeGreaterThanOrEqual(prev.stage * 1000 + prev.level);
      prev = cur;
    }
  });

  it('matches the SQL closed forms on sampled points', () => {
    const stageOf = (T: number) =>
      Math.max(1, Math.floor((Math.sqrt(1 + (8 * T) / K) + 1) / 2));
    for (const T of [0, 1, 4500, 4501, 13500, 99999]) {
      const s = stageOf(T);
      const R = T - (K * (s - 1) * s) / 2;
      const lvl = Math.min(L, Math.max(1, Math.floor((Math.sqrt(1 + (8 * R) / (B * s)) - 1) / 2)));
      expect(towerStageLevel(T)).toEqual({ stage: s, level: lvl });
    }
  });

  it('stageCompletionXp returns cumulative totals', () => {
    expect(stageCompletionXp(1)).toBe(K);
    expect(stageCompletionXp(2)).toBe(2 * K);
  });
});

describe('climb rules (mirror of tower_submit_answer gating)', () => {
  it('only floor == highest+1 is a climb', () => {
    expect(climbPosition(6, 5)).toBe('climb');
    expect(climbPosition(5, 5)).toBe('review');
    expect(climbPosition(4, 5)).toBe('review');
    expect(climbPosition(7, 5)).toBe('preview');
    expect(xpMultiplierFor(6, 5)).toBe(1);
    expect(xpMultiplierFor(5, 5)).toBe(0.25);
    expect(xpMultiplierFor(7, 5)).toBe(0);
  });

  it('first-ever floor in a tower is a climb', () => {
    expect(climbPosition(1, 0)).toBe('climb');
  });
});

describe('attemptScore (mirror of SQL scoring)', () => {
  it('perfect: 1000 − 0 hints − 0 minutes', () => {
    expect(attemptScore(0, 0)).toBe(1000);
  });

  it('each hint costs 100', () => {
    expect(attemptScore(0, 2)).toBe(800);
    expect(attemptScore(0, 3)).toBe(700);
  });

  it('each elapsed minute costs 60 (clamped to −500)', () => {
    expect(attemptScore(61_000, 0)).toBe(940);
    expect(attemptScore(3 * 60_000, 0)).toBe(820);
    expect(attemptScore(60 * 60_000, 0)).toBe(500);
  });

  it('never goes below 0', () => {
    expect(attemptScore(9999 * 60_000, 20)).toBe(0);
  });
});