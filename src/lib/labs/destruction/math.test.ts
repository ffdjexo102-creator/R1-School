/**
 * R1 Destruction Lab — math utility tests (vitest).
 * Covers vector/quaternion helpers including zero-length and
 * determinism boundaries the physics loop depends on.
 */
import { describe, expect, it } from 'vitest';
import {
  eulerQuaternion,
  length,
  multiply,
  normalize,
  rotate,
  seededRandom,
  slerp,
} from './math';

const IDENTITY = [0, 0, 0, 1];

describe('r1-destruction-lab math utilities', () => {
  it('identity quaternion leaves vectors unchanged', () => {
    expect(rotate([1, 2, 3], IDENTITY)).toEqual(
      expect.arrayContaining([expect.closeTo(1, 5), expect.closeTo(2, 5), expect.closeTo(3, 5)]),
    );
  });

  it('normalizing a zero vector yields zeros (no NaN)', () => {
    const v = normalize([0, 0, 0]);
    expect(v).toEqual([0, 0, 0]);
    expect(v.every(Number.isFinite)).toBe(true);
  });

  it('quaternion identity is the multiplicative neutral element', () => {
    const q = eulerQuaternion([0.3, -0.2, 0.9]);
    for (const v of multiply(q, IDENTITY)) expect(Number.isFinite(v)).toBe(true);
    const back = multiply(q, [0, 0, 0, 1]);
    q.forEach((c, i) => expect(back[i]).toBeCloseTo(c, 10));
  });

  it('slerp endpoints reproduce the inputs', () => {
    const a = eulerQuaternion([0, 0, 0]);
    const b = eulerQuaternion([0.6, 0.1, -0.4]);
    slerp(a, b, 0).forEach((c: number, i: number) => expect(c).toBeCloseTo(a[i], 10));
    slerp(a, b, 1).forEach((c: number, i: number) => expect(c).toBeCloseTo(b[i], 10));
    expect(length(slerp(a, b, 0.37))).toBeCloseTo(1, 6);
  });

  it('seededRandom is deterministic per seed and varies across seeds', () => {
    const run = (seed: number) => [seededRandom(seed)(), seededRandom(seed)(), seededRandom(seed)()];
    expect(run(42)).toEqual(run(42));
    expect(run(42)).not.toEqual(run(43));
    for (const v of run(7)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
