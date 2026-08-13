import { describe, it, expect } from 'vitest';
import {
  snellRefractionAngle,
  criticalAngle,
  thinLensImageDistance,
  thinLensMagnification,
  neededFocalLength,
} from './opticsSim';
import {
  solveCircuit,
  type CircuitBranch,
} from './circuitSim';
import {
  idealGasPressure,
  runThermoProcess,
  internalEnergy,
  isothermalWork,
  R_GAS,
} from './thermoSim';
import {
  lorentzFactor,
  timeDilation,
  lengthContraction,
  relativisticMomentum,
  totalEnergy,
  restEnergy,
  relativisticKineticEnergy,
  classicalKineticEnergy,
  velocityAddition,
  C,
} from './relativitySim';
import {
  photonEnergyFromWavelength,
  maxKineticEnergyJ,
  stoppingVoltage,
  thresholdWavelength,
  hydrogenLevel,
  hydrogenTransition,
  EV_TO_J,
} from './quantumSim';
import { decayCount, halfLifeFromLambda, lambdaFromHalfLife, decayByHalfLives } from './nuclearSim';

const RAD = Math.PI / 180;

describe('optics — Snell + thin lens (the rules are the simulation)', () => {
  it('snell: air → glass 45° refracts toward the normal (n₂ > n₁)', () => {
    const theta2 = snellRefractionAngle(1.0, 1.5, 45 * RAD)!;
    expect(theta2).toBeCloseTo(Math.asin(Math.sin(45 * RAD) / 1.5), 10);
    expect(theta2).toBeLessThan(45 * RAD);
  });

  it('total internal reflection occurs beyond the critical angle (glass → air)', () => {
    expect(criticalAngle(1.5, 1.0)).toBeCloseTo(Math.asin(1 / 1.5), 10);
    expect(snellRefractionAngle(1.5, 1.0, 60 * RAD)).toBeNull(); // 60° > θc ≈ 41.8°
    expect(snellRefractionAngle(1.5, 1.0, 30 * RAD)).not.toBeNull();
  });

  it('thin lens: 1/f = 1/v + 1/u and m = v/u', () => {
    const f = 0.1;
    const u = 0.3;
    const v = thinLensImageDistance(f, u)!;
    expect(1 / f).toBeCloseTo(1 / v + 1 / u, 12); // the defining equation
    expect(v).toBeCloseTo(0.15, 10);
    expect(Math.abs(thinLensMagnification(f, u)!)).toBeCloseTo(v / u, 12);
  });

  it('object at 2f ⇒ image at 2f (symmetric case)', () => {
    const f = 0.2;
    expect(thinLensImageDistance(f, 2 * f)).toBeCloseTo(2 * f, 10);
    expect(neededFocalLength(0.3, 0.15)).toBeCloseTo(0.1, 10);
  });
});

describe('circuits — Ohm + Kirchhoff (the rules are the simulation)', () => {
  const R: CircuitBranch[] = [
    { id: 'r1', resistance: 100 },
    { id: 'r2', resistance: 200 },
    { id: 'r3', resistance: 300 },
  ];
  const emf = 12;

  it('series: R = R₁+R₂, same current, voltages add to the emf', () => {
    const s = solveCircuit(emf, R, 'series');
    expect(s.totalResistance).toBe(300);
    expect(s.supplyCurrent).toBeCloseTo(0.04, 12);
    expect(s.branchCurrents.r1).toBeCloseTo(s.branchCurrents.r2, 12);
    expect(s.branchVoltages.r1 + s.branchVoltages.r2).toBeCloseTo(emf, 12);
    expect(s.loopVoltageSum).toBeCloseTo(0, 12); // ΣV = 0 ✓
    expect(s.powers.r1).toBeCloseTo(100 * 0.04 ** 2, 10);
  });

  it('parallel: 1/R = 1/R₁ + 1/R₂, junction currents conserved', () => {
    const s = solveCircuit(emf, R, 'parallel');
    expect(1 / s.totalResistance).toBeCloseTo(1 / 100 + 1 / 200, 12);
    expect(s.branchCurrents.r1).toBeCloseTo(emf / 100, 12);
    expect(s.branchCurrents.r2).toBeCloseTo(emf / 200, 12);
    expect(s.junctionError).toBe(0);
    expect(Math.abs(s.junctionError)).toBeLessThan(1e-12);
  });

  it('mixed R₁ + (R₂∥R₃): junction error = I₂+I₃−I₁ ≈ 0 (KCL)', () => {
    const s = solveCircuit(emf, R, 'mixed');
    expect(s.totalResistance).toBeCloseTo(100 + (200 * 300) / 500, 12);
    expect(Math.abs(s.junctionError)).toBeLessThan(1e-12);
    expect(s.branchVoltages.r2).toBeCloseTo(s.branchVoltages.r3, 12); // parallel = same voltage
    expect(s.loopVoltageSum).toBeCloseTo(0, 12);
  });
});

describe('thermodynamics — ideal gas + first law (the rules are the simulation)', () => {
  it('PV = nRT holds for the computed state', () => {
    const n = 1;
    const T = 300;
    const V = 0.01;
    const P = idealGasPressure(n, T, V);
    expect(P * V).toBeCloseTo(n * R_GAS * T, 8);
  });

  it('isothermal: ΔU = 0, Q = W = nRT·ln(V₂/V₁)', () => {
    const r = runThermoProcess(1, 300, 0.01, { kind: 'isothermal', V2: 0.02 });
    expect(r.dU).toBeCloseTo(0, 8);
    expect(r.heat).toBeCloseTo(r.work, 8);
    expect(r.work).toBeCloseTo(isothermalWork(1, 300, 0.01, 0.02), 10);
    expect(r.to.T).toBeCloseTo(300, 8);
    expect(Math.abs(r.firstLawError)).toBeLessThan(1e-9);
  });

  it('adiabatic: Q = 0, ΔU = −W, PV^γ = const', () => {
    const r = runThermoProcess(1, 300, 0.01, { kind: 'adiabatic', V2: 0.005 });
    expect(r.heat).toBe(0);
    expect(r.dU).toBeCloseTo(-r.work, 8);
    const gamma = 5 / 3;
    const check = r.from.P * Math.pow(r.from.V, gamma);
    expect(r.to.P * Math.pow(r.to.V, gamma)).toBeCloseTo(check, 8);
    expect(Math.abs(r.firstLawError)).toBeLessThan(1e-9);
  });

  it('isochoric: W = 0, Q = ΔU = nCvΔT', () => {
    const r = runThermoProcess(1, 300, 0.01, { kind: 'isochoric', T2: 600 });
    expect(r.work).toBe(0);
    expect(r.to.V).toBeCloseTo(r.from.V, 12);
    expect(r.heat).toBeCloseTo(internalEnergy(1, 600) - internalEnergy(1, 300), 8);
    expect(r.dU).toBeCloseTo(r.heat, 8);
    expect(Math.abs(r.firstLawError)).toBeLessThan(1e-9);
  });

  it('isobaric: W = PΔV and first law holds', () => {
    const r = runThermoProcess(1, 300, 0.01, { kind: 'isobaric', V2: 0.02 });
    expect(r.to.P).toBeCloseTo(r.from.P, 12);
    expect(r.work).toBeCloseTo(r.from.P * 0.01, 10);
    expect(Math.abs(r.firstLawError)).toBeLessThan(1e-9);
  });
});

describe('special relativity — γ, dilation, contraction, E = γmc²', () => {
  it('γ(0) = 1 and γ grows with speed', () => {
    expect(lorentzFactor(0)).toBe(1);
    expect(lorentzFactor(0.6 * C)).toBeCloseTo(1 / Math.sqrt(1 - 0.36), 10);
    expect(lorentzFactor(0.99 * C)).toBeGreaterThan(7);
  });

  it('time dilation t′ = γt; length contraction L′ = L₀/γ', () => {
    const v = 0.8 * C;
    expect(timeDilation(v, 1)).toBeCloseTo(lorentzFactor(v), 10);
    expect(lengthContraction(v, 1)).toBeCloseTo(1 / lorentzFactor(v), 10);
  });

  it('relativistic momentum p = γmv exceeds classical mv', () => {
    const v = 0.9 * C;
    const m = 1;
    expect(relativisticMomentum(v, m)).toBeGreaterThan(m * v);
    expect(relativisticMomentum(1e-3, m)).toBeCloseTo(1e-3, 8); // classical limit
  });

  it('E = γmc² with rest energy mc² and Eₖ = (γ−1)mc²; classical limit matches ½mv²', () => {
    const v = 1000; // far below c
    const m = 1;
    // ratio form avoids catastrophic cancellation on ~9e16 magnitudes
    expect(totalEnergy(v, m) / restEnergy(m)).toBeCloseTo(1 + 0.5 * ((v / C) ** 2), 10);
    expect(Math.abs(relativisticKineticEnergy(v, m) - classicalKineticEnergy(v, m)) / classicalKineticEnergy(v, m)).toBeLessThan(1e-5);
  });

  it('velocity addition never exceeds c', () => {
    expect(velocityAddition(0.9 * C, 0.9 * C)).toBeLessThan(C);
    expect(velocityAddition(0.9 * C, 0.9 * C)).toBeCloseTo(C * (1.8 / 1.81), 6);
  });
});

describe('quantum — photoelectric + hydrogen (the rules are the simulation)', () => {
  it('E = hc/λ for red light ~ 662 nm → ≈ 1.87 eV', () => {
    const eJ = photonEnergyFromWavelength(662e-9);
    expect(eJ / EV_TO_J).toBeCloseTo(1.87, 1);
  });

  it('photoelectric: K_max = hf − Φ, zero below threshold, V₀ = K_max/e', () => {
    const phi = 2.3 * EV_TO_J; // sodium work function
    const f = 6e14; // above threshold
    const k = maxKineticEnergyJ(f, phi);
    expect(k).toBeGreaterThan(0);
    expect(stoppingVoltage(f, phi)).toBeCloseTo(k / EV_TO_J, 12);
    // below threshold → no emission
    expect(maxKineticEnergyJ(3e14, phi)).toBeLessThan(0);
    expect(stoppingVoltage(3e14, phi)).toBe(0);
    // threshold wavelength: k=0 at λ₀
    const lambda0 = thresholdWavelength(phi);
    expect(maxKineticEnergyJ((3e8 / 6e-7) * (600e-9 / lambda0), phi)).toBeGreaterThan(-1e-18);
  });

  it('hydrogen: Eₙ = −13.6/n², Balmer Hα (n=3 → n=2) ≈ 656 nm', () => {
    expect(hydrogenLevel(1)).toBeCloseTo(-13.6, 10);
    expect(hydrogenLevel(2)).toBeCloseTo(-3.4, 10);
    const hAlpha = hydrogenTransition(3, 2)!;
    expect(hAlpha.wavelengthNm).toBeCloseTo(656.4, 0.8);
    expect(hAlpha.wavelengthNm).toBeGreaterThan(620); // red, Balmer series
    expect(hydrogenTransition(2, 3)).toBeNull();
  });
});

describe('nuclear — decay law and half-life (the rules are the simulation)', () => {
  it('N(t) = N₀·e^(−λt) with t½ = ln2/λ and N(t½) = N₀/2', () => {
    const tHalf = 10;
    const lambda = lambdaFromHalfLife(tHalf);
    expect(halfLifeFromLambda(lambda)).toBeCloseTo(10, 10);
    expect(decayCount(1000, lambda, 10)).toBeCloseTo(500, 8); // half-life
    expect(decayCount(1000, lambda, 20)).toBeCloseTo(250, 8); // two half-lives
    expect(decayByHalfLives(1000, tHalf, 10)).toBeCloseTo(500, 8);
    expect(decayCount(1000, lambda, 0)).toBe(1000);
  });
});