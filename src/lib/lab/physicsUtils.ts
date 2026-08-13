// ─── Deterministic kinematics & energy math (ground truth for analysis/tests) ──
// These closed-form solutions are used as analytic references (and unit-test
// oracles), and by result extraction. Live measurements ALWAYS come from the
// Rapier simulation, never from these formulas.

export const G = 9.81;

export function freeFallY(t: number, y0: number, v0: number, g: number): number {
  return y0 + v0 * t - 0.5 * g * t * t;
}

export function freeFallV(t: number, v0: number, g: number): number {
  return v0 - g * t;
}

export function freeFallTime(height: number, g: number): number {
  if (height <= 0) return 0;
  return Math.sqrt((2 * height) / g);
}

export function projectileFlightTime(v0: number, angleDeg: number, g: number): number {
  const theta = (angleDeg * Math.PI) / 180;
  const v0y = v0 * Math.sin(theta);
  return v0y <= 0 ? 0 : (2 * v0y) / g;
}

export function projectileRange(v0: number, angleDeg: number, g: number): number {
  const theta = (angleDeg * Math.PI) / 180;
  return (v0 * v0 * Math.sin(2 * theta)) / g;
}

export function projectileMaxHeight(v0: number, angleDeg: number, g: number): number {
  const theta = (angleDeg * Math.PI) / 180;
  const v0y = v0 * Math.sin(theta);
  return (v0y * v0y) / (2 * g);
}

export function kineticEnergy(mass: number, speed: number): number {
  return 0.5 * mass * speed * speed;
}

export function gravitationalPE(mass: number, height: number, g: number): number {
  return mass * g * height;
}

export function springPE(stiffness: number, displacement: number): number {
  return 0.5 * stiffness * displacement * displacement;
}

export function momentum(mass: number, speed: number): number {
  return mass * speed;
}

/** Coulomb static/lowering friction force magnitude (flat surface). */
export function frictionForce(mu: number, normal: number): number {
  return mu * normal;
}

/** Harmonic oscillator period (no damping). */
export function springPeriod(mass: number, stiffness: number): number {
  if (stiffness <= 0) return Infinity;
  return 2 * Math.PI * Math.sqrt(mass / stiffness);
}

/** Simple pendulum period (small angles). */
export function pendulumPeriod(length: number, g: number): number {
  if (length <= 0) return Infinity;
  return 2 * Math.PI * Math.sqrt(length / g);
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function vecMag(v: { x: number; y: number; z: number }): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function vecAxisValue(
  v: { x: number; y: number; z: number },
  axis: 'x' | 'y' | 'z' | 'magnitude',
): number {
  if (axis === 'magnitude') return vecMag(v);
  return v[axis];
}