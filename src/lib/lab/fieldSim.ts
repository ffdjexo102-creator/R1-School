// ─── Electrostatic superposition simulation (pure, deterministic) ────────────
// The rules of physics are THE simulation:
//   F = k·q₁q₂/r²                       (Coulomb's law)
//   E(r) = Σᵢ k·qᵢ·(r−rᵢ)/|r−rᵢ|³      (superposition of fields)
//   V(r) = Σᵢ k·qᵢ/|r−rᵢ|              (superposition of potentials)
//   F = q·E                              (force on a test charge)
// The test particle is integrated with a fixed-step explicit Euler scheme.
// All functions are pure and unit-tested.

export const COULOMB_K = 8.99e9; // N·m²/C²

export interface PointCharge {
  id: string;
  /** Electric charge (C). */
  q: number;
  x: number;
  y: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** E field at point p from one charge (by superposition of the vector terms). */
function fieldFromOne(q: PointCharge, p: Vec2, rMin: number): Vec2 {
  const r = Math.max(dist(q, p), rMin);
  const r3 = r * r * r;
  const s = (COULOMB_K * q.q) / r3;
  return { x: s * (p.x - q.x), y: s * (p.y - q.y) };
}

/**
 * Total electric field at p from all charges (principle of superposition).
 * rMin regularizes the singularity near a charge (finite, physical field).
 */
export function electricField(charges: PointCharge[], p: Vec2, rMin = 0.3): Vec2 {
  let ex = 0;
  let ey = 0;
  for (const q of charges) {
    const e = fieldFromOne(q, p, rMin);
    ex += e.x;
    ey += e.y;
  }
  return { x: ex, y: ey };
}

/** Magnitude of the net field. */
export function fieldMagnitude(e: Vec2): number {
  return Math.hypot(e.x, e.y);
}

/** Force on a test charge q at p (F = qE, superposition of all sources). */
export function forceOn(charges: PointCharge[], q: number, p: Vec2): Vec2 {
  const e = electricField(charges, p);
  return { x: q * e.x, y: q * e.y };
}

/** Electric potential (scalar superposition) at p. */
export function electricPotential(charges: PointCharge[], p: Vec2, rMin = 0.3): number {
  let v = 0;
  for (const q of charges) {
    v += (COULOMB_K * q.q) / Math.max(dist(q, p), rMin);
  }
  return v;
}

/**
 * Two equal charges at ±d on the x-axis: the net field at the midpoint is the
 * superposition of two equal-and-opposite contributions → zero. Returns the
 * value the UI can call the rule with (exact analytic result, 0 when equal).
 */
export function midpointNetField(q1: number, q2: number, d: number, rMin = 0.3): number {
  const e = electricField(
    [
      { id: 'a', q: q1, x: -d, y: 0 },
      { id: 'b', q: q2, x: d, y: 0 },
    ],
    { x: 0, y: 0 },
    rMin,
  );
  return e.x;
}

// ─── Test particle (charged body) in the static field ────────────────────────

export interface ChargedParticle {
  id: string;
  q: number; // C
  m: number; // kg
  x: number;
  y: number;
  vx: number; // m/s
  vy: number;
}

/** One explicit-Euler step of the particle in the net field. */
export function stepParticle(
  p: ChargedParticle,
  charges: PointCharge[],
  dt: number,
  bounds: { width: number; height: number },
): ChargedParticle {
  const f = forceOn(charges, p.q, p);
  const ax = f.x / p.m;
  const ay = f.y / p.m;
  let vx = p.vx + ax * dt;
  let vy = p.vy + ay * dt;
  let x = p.x + vx * dt;
  let y = p.y + vy * dt;

  // soft walls: reflect and damp
  const halfW = bounds.width / 2;
  const halfH = bounds.height / 2;
  if (x < -halfW || x > halfW) {
    vx *= -0.6;
    x = Math.max(-halfW, Math.min(halfW, x));
  }
  if (y < -halfH || y > halfH) {
    vy *= -0.6;
    y = Math.max(-halfH, Math.min(halfH, y));
  }
  return { ...p, x, y, vx, vy };
}

/** Run the particle for a fixed number of steps and return each position. */
export function traceParticle(
  start: ChargedParticle,
  charges: PointCharge[],
  dt: number,
  steps: number,
  bounds: { width: number; height: number },
): Vec2[] {
  const trace: Vec2[] = [{ x: start.x, y: start.y }];
  let p = start;
  for (let i = 0; i < steps; i++) {
    const step = Math.min(dt, 0.5); // stability cap
    p = stepParticle(p, charges, step, bounds);
    trace.push({ x: p.x, y: p.y });
    if (Math.abs(p.x) > bounds.width || Math.abs(p.y) > bounds.height) break;
  }
  return trace;
}