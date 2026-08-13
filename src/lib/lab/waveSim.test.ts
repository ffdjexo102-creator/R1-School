import { describe, it, expect } from 'vitest';
import {
  sinusoidalY,
  toWave1D,
  waveY,
  superpose,
  standingWaveY,
  nodePositions,
  interferenceIntensity,
  wrappedPhaseDiff,
  interferenceKind,
} from './waveSim';
import {
  COULOMB_K,
  electricField,
  forceOn,
  electricPotential,
  midpointNetField,
  stepParticle,
  traceParticle,
  type PointCharge,
} from './fieldSim';

describe('wave superposition — the rules of physics are the simulation', () => {
  const A = 0.5;
  const lambda = 1.0;
  const v = 2.0;

  it('a single wave obeys y = A·sin(kx − ωt + φ) with k = 2π/λ, ω = kv', () => {
    const w = toWave1D({ amplitude: A, wavelength: lambda, phase: 0, speed: v });
    expect(w.k).toBeCloseTo(2 * Math.PI);
    expect(w.omega).toBeCloseTo(2 * Math.PI * 2);
    expect(waveY(w, 0, 0)).toBe(0);
    // after one full period, the pattern repeats: y(x, t=T) = y(x, 0)
    const T = lambda / v;
    expect(waveY(w, 1.0, T)).toBeCloseTo(waveY(w, 1.0, 0), 12);
  });

  it('superposition: the resultant is the sum of the individual waves', () => {
    const w1 = toWave1D({ amplitude: 1, wavelength: 2, phase: 0, speed: 1 });
    const w2 = toWave1D({ amplitude: 0.5, wavelength: 2, phase: Math.PI / 2, speed: 1 });
    for (const [x, t] of [[0, 0], [1.3, 0.4], [0.7, 2.1]] as const) {
      expect(superpose([w1, w2], x, t)).toBeCloseTo(waveY(w1, x, t) + waveY(w2, x, t), 12);
    }
  });

  it('equal opposite-phase waves cancel exactly (destructive interference)', () => {
    const w1 = toWave1D({ amplitude: 1, wavelength: 1, phase: 0, speed: 1 });
    const w2 = toWave1D({ amplitude: 1, wavelength: 1, phase: Math.PI, speed: 1 });
    expect(superpose([w1, w2], 0.37, 0.91)).toBeCloseTo(0, 12);
    expect(interferenceKind(w1, w2, 0.37, 0.91)).toBe('destructive');
  });

  it('equal in-phase waves double the amplitude (constructive interference)', () => {
    const w1 = toWave1D({ amplitude: 1, wavelength: 1, phase: 0, speed: 1 });
    const w2 = toWave1D({ amplitude: 1, wavelength: 1, phase: 0, speed: 1 });
    expect(superpose([w1, w2], 0.37, 0.91)).toBeCloseTo(2 * waveY(w1, 0.37, 0.91), 12);
    expect(interferenceKind(w1, w2, 0.37, 0.91)).toBe('constructive');
  });

  it('two-source intensity follows I ∝ cos²(δ/2)', () => {
    expect(interferenceIntensity(0)).toBe(1);
    expect(interferenceIntensity(Math.PI)).toBeCloseTo(0, 12);
    expect(interferenceIntensity(Math.PI / 2)).toBeCloseTo(0.5, 10);
  });

  it('standing wave: 2A·sin(kx)·cos(ωt) with nodes at n·λ/2', () => {
    const lambdaSW = 1.0;
    const speed = 1;
    const Asw = 0.4;
    // nodes: positions where the wave is permanently zero
    const nodes = nodePositions(3, lambdaSW);
    expect(nodes).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3]);
    for (const x of nodes) {
      expect(standingWaveY(Asw, lambdaSW, x, 0.3, speed)).toBeCloseTo(0, 12);
    }
    // anti-node at λ/4: displacement = ±2A·cos(ωt)
    expect(Math.abs(standingWaveY(Asw, lambdaSW, 0.25, 0, speed))).toBeCloseTo(2 * Asw, 12);
  });

  it('verify wave rule ω = kv is respected by the phase propagation', () => {
    const w = toWave1D({ amplitude: 1, wavelength: 2, phase: 0, speed: 3 });
    const phiAtFix = wrappedPhaseDiff(w, { ...w, phi: 0 }, 1, 0);
    expect(phiAtFix).toBeCloseTo(0, 12);
    // moving with the phase speed: y(x0 + v·t, t) invariant
    const x0 = 0.2;
    for (const t of [0, 0.5, 1.3]) {
      expect(waveY(w, x0 + 3 * t, t)).toBeCloseTo(waveY(w, x0, 0), 10);
    }
  });

  it('sinusoidalY matches waveY through the physical form', () => {
    const w = { amplitude: 0.3, wavelength: 1.5, phase: 0.7, speed: 2.2 };
    expect(sinusoidalY(w, 0.8, 1.1)).toBeCloseTo(waveY(toWave1D(w), 0.8, 1.1), 12);
  });
});

describe('electrostatic superposition — Coulomb + field superposition', () => {
  const q1: PointCharge = { id: 'a', q: 1e-6, x: -1, y: 0 };
  const q2: PointCharge = { id: 'b', q: -1e-6, x: 1, y: 0 };

  it('field of one charge obeys E = k·q/r² (vector away from +q)', () => {
    const e = electricField([q1], { x: 0, y: 0 }, 0.01);
    const r = 1;
    expect(e.y).toBeCloseTo(0, 12);
    expect(e.x).toBeCloseTo((COULOMB_K * 1e-6) / (r * r), 1);
  });

  it('superposition: net field at the midpoint of an equal opposite pair', () => {
    const e = electricField([q1, q2], { x: 0, y: 0 }, 0.01);
    // E₁ = +kq (towards +x from q1), E₂ = +kq (towards −x? no: q2 negative → field points INTO q2 → −x)
    // q1 (positive, at −1) pushes a probe at 0 towards +x; q2 (negative, at +1) pulls towards −x.
    // So the contributions ADD: E = 2·kq/r².
    expect(e.y).toBeCloseTo(0, 12);
    expect(e.x).toBeCloseTo(2 * (COULOMB_K * 1e-6) / 1, 1);
  });

  it('equal same-sign charges cancel at the midpoint (net field = 0)', () => {
    const same = [
      { id: 'a', q: 1e-6, x: -1, y: 0 },
      { id: 'b', q: 1e-6, x: 1, y: 0 },
    ];
    const e = electricField(same, { x: 0, y: 0 }, 0.01);
    expect(e.x).toBeCloseTo(0, 9);
    expect(e.y).toBeCloseTo(0, 9);
    expect(midpointNetField(1e-6, 1e-6, 1, 0.01)).toBeCloseTo(0, 9);
  });

  it('potential superimposes as scalar sum V = Σ kq/r', () => {
    const p = electricPotential([q1, q2], { x: 0, y: 0 }, 0.01);
    expect(p).toBeCloseTo((COULOMB_K * 1e-6) / 1 + (COULOMB_K * -1e-6) / 1, 1);
    expect(p).toBeCloseTo(0, 9); // dipole → zero potential plane through midpoint
  });

  it('force on a test charge is q·E with direction flipping by sign of q', () => {
    const fPos = forceOn([q1], 1, { x: 0, y: 0 });
    const fNeg = forceOn([q1], -1, { x: 0, y: 0 });
    expect(fPos.x).toBeGreaterThan(0);
    expect(fNeg.x).toBeLessThan(0);
    expect(Math.abs(fNeg.x)).toBeCloseTo(Math.abs(fPos.x), 12);
  });

  it('test particle integrates under the net field and stays in bounds', () => {
    const p0 = { id: 'p', q: 1e-8, m: 1e-4, x: 0, y: -2, vx: 3, vy: 0 };
    const trace = traceParticle(p0, [q1, q2], 0.01, 400, { width: 6, height: 4 });
    expect(trace.length).toBe(401);
    for (const pt of trace) {
      expect(Math.abs(pt.x)).toBeLessThanOrEqual(6.001);
      expect(Math.abs(pt.y)).toBeLessThanOrEqual(4.001);
    }
    // the particle accelerates: more than the initial drift
    const net = stepParticle(p0, [q1, q2], 0.01, { width: 6, height: 4 });
    expect(Math.hypot(net.vx - 3, net.vy)).not.toBeCloseTo(0, 3);
  });
});