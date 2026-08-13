import { describe, it, expect } from 'vitest';
import {
  buildRuleVerdicts,
  buildLabReportMarkdown,
  captureTrial,
  type RuleVerdict,
} from './labNotebook';
import { getSeed } from './experiments';
import type { MeasurementReading } from './types';

function emptyReadings(def: { measurements: { id: string }[] }): Record<string, MeasurementReading> {
  const out: Record<string, MeasurementReading> = {};
  for (const m of def.measurements) {
    out[m.id] = {
      config: { id: m.id, kind: 'position', objectId: '', axis: 'y', label: m.id, unit: '' },
      latest: null,
      min: 0,
      max: 0,
      mean: 0,
      count: 0,
    };
  }
  return out;
}

function setReading(
  readings: Record<string, MeasurementReading>,
  id: string,
  latest: number,
  min: number,
  max: number,
): void {
  readings[id] = {
    ...readings[id],
    latest: { t: 1, v: latest },
    min,
    max,
    count: 10,
  };
}

describe('lab notebook — free fall: measured vs syllabus rule', () => {
  const def = getSeed('free_fall')!; // h = 5.0 m, g = 9.81 → t_pred = 1.0095 s

  it('verifies the fall-time oracle from recorded trials', () => {
    const r = emptyReadings(def);
    setReading(r, 't_clock', 1.01, 1.0, 1.02);
    setReading(r, 'e_ball', 49.05, 48.9, 49.05);

    const trials = [
      captureTrial(def, 1.01, r, 1),
      captureTrial(def, 1.0, r, 2),
      captureTrial(def, 1.02, r, 3),
    ];
    const verdicts = buildRuleVerdicts(def, trials, r);

    const fallTime = verdicts.find((v) => v.ruleId === 'mech.uniform-accel');
    expect(fallTime).toBeDefined();
    expect(fallTime!.predicted).toBeCloseTo(1.0095, 2);
    expect(fallTime!.measured).toBeCloseTo(1.01, 3);
    expect(fallTime!.diffPct).toBeLessThan(0.2);
    expect(fallTime!.verdict).toBe('verified');

    const g = verdicts.find((v) => v.ruleId === 'mech.gravitation');
    expect(g).toBeDefined();
    expect(g!.measured).toBeCloseTo(9.80, 1);
    expect(g!.predicted).toBe(9.81);
    expect(g!.verdict).toBe('verified');
  });

  it('flags a deviation when the student data disagrees with the rule', () => {
    const r = emptyReadings(def);
    setReading(r, 't_clock', 1.4, 1.38, 1.42);
    setReading(r, 'e_ball', 49.05, 40, 49.05);
    const trials = [captureTrial(def, 1.4, r, 1)];
    const verdicts = buildRuleVerdicts(def, trials, r);
    const fallTime = verdicts.find((v) => v.ruleId === 'mech.uniform-accel');
    expect(fallTime!.diffPct).toBeGreaterThan(30);
    expect(fallTime!.verdict).toBe('deviation');
  });

  it('reports insufficient data before any run is recorded', () => {
    const r = emptyReadings(def);
    const verdicts = buildRuleVerdicts(def, [], r);
    const energy = verdicts.find((v) => v.ruleId === 'conservation.energy');
    expect(energy!.verdict).toBe('insufficient-data');
  });
});

describe('lab notebook — projectile range oracle', () => {
  const def = getSeed('projectile')!;

  it('matches the range prediction when data agrees', () => {
    const r = emptyReadings(def);
    const ball = def.objects.find((o) => o.type === 'ball')!;
    const v0 = Math.hypot(ball.velocity.x, ball.velocity.z);
    const h = ball.position.y;
    const tPred = Math.sqrt((2 * h) / def.world.gravity);
    const rangePred = v0 * tPred;

    setReading(r, 't_clock', tPred, tPred - 0.01, tPred + 0.01);
    setReading(r, 'range_ball', rangePred, rangePred - 0.02, rangePred + 0.02);

    const trials = [captureTrial(def, tPred, r, 1)];
    const verdicts = buildRuleVerdicts(def, trials, r);

    const range = verdicts.find((v) => v.ruleId === 'mech.projectile-motion');
    expect(range).toBeDefined();
    expect(range!.measured).toBeCloseTo(rangePred, 2);
    expect(range!.verdict).toBe('verified');
  });
});

describe('lab notebook — energy conservation from live readings', () => {
  it('reports drift when energy is lost across the run', () => {
    const def = getSeed('free_fall')!;
    const r = emptyReadings(def);
    setReading(r, 't_clock', 1.01, 1.0, 1.02);
    setReading(r, 'e_ball', 44.5, 40, 49.05); // 18.4% drift
    const verdicts = buildRuleVerdicts(def, [captureTrial(def, 1.01, r, 1)], r);
    const energy = verdicts.find((v) => v.ruleId === 'conservation.energy')!;
    expect(energy.measured).toBeCloseTo((49.05 - 40) / 49.05 * 100, 1);
    expect(energy.verdict).toBe('deviation');
  });
});

describe('lab notebook — markdown report', () => {
  it('produces a complete report with data table and verdicts', () => {
    const def = getSeed('free_fall')!;
    const r = emptyReadings(def);
    setReading(r, 't_clock', 1.01, 1.0, 1.02);
    setReading(r, 'e_ball', 49.05, 48.9, 49.05);
    const trials = [captureTrial(def, 1.01, r, 1), captureTrial(def, 1.0, r, 2)];
    const verdicts: RuleVerdict[] = buildRuleVerdicts(def, trials, r);

    const md = buildLabReportMarkdown(def, trials, verdicts);
    expect(md).toContain('# Lab report — Free Fall & Time');
    expect(md).toContain('## Aim');
    expect(md).toContain('## Data');
    expect(md).toContain('| 1 |');
    expect(md).toContain('## Analysis — measured vs. the syllabus rule');
    expect(md).toContain('VERIFIED');
    expect(md).toContain('## Conclusion');
    expect(md).toContain('confirms');
  });
});
