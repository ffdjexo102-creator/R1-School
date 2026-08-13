// ─── Wave superposition simulation (pure, deterministic) ─────────────────────
// The rules of physics are THE simulation here: every pixel is computed from
//   y(x,t) = A·sin(kx − ωt + φ)            (sinusoidal traveling wave)
//   y(x,t) = Σᵢ yᵢ(x,t)                   (principle of superposition)
//   y(x,t) = 2A·sin(kx)·cos(ωt)           (standing wave from incident +
//                                          reflected waves, nodes at n·λ/2)
//   I(δ) ∝ cos²(δ/2)                       (two-source interference)
// All functions are pure and unit-tested.

export interface SinusoidalWave {
  /** Amplitude (m). */
  amplitude: number;
  /** Wavelength (m). */
  wavelength: number;
  /** Phase offset φ (rad). */
  phase: number;
  /** Wave speed (m/s), determines ω = kv. */
  speed: number;
}

export interface Wave1D {
  A: number;
  k: number;
  omega: number;
  phi: number;
}

/** Convert physical params (A, λ, v, φ) into the angular form. */
export function toWave1D(w: SinusoidalWave): Wave1D {
  const k = (2 * Math.PI) / w.wavelength;
  return { A: w.amplitude, k, omega: k * w.speed, phi: w.phase };
}

/** Value of one traveling wave at (x, t). */
export function waveY(w: Wave1D, x: number, t: number): number {
  return w.A * Math.sin(w.k * x - w.omega * t + w.phi);
}

/** Physical-form convenience wrapper. */
export function sinusoidalY(w: SinusoidalWave, x: number, t: number): number {
  return waveY(toWave1D(w), x, t);
}

/** Principle of superposition: total displacement = sum of all waves. */
export function superpose(waves: Wave1D[], x: number, t: number): number {
  let y = 0;
  for (const w of waves) y += waveY(w, x, t);
  return y;
}

/**
 * Standing wave: incident wave + reflected wave (same A, opposite direction,
 * reflection at a fixed end). Exact result: 2A·sin(kx)·cos(ωt).
 */
export function standingWaveY(A: number, wavelength: number, x: number, t: number, speed: number): number {
  const k = (2 * Math.PI) / wavelength;
  const omega = k * speed;
  return 2 * A * Math.sin(k * x) * Math.cos(omega * t);
}

/** Node positions (fixed points, y ≡ 0) between 0 and L: x = n·λ/2. */
export function nodePositions(length: number, wavelength: number): number[] {
  const out: number[] = [];
  const spacing = wavelength / 2;
  for (let x = 0; x <= length + 1e-9; x += spacing) out.push(x);
  return out;
}

/**
 * Two-source interference intensity factor (equal amplitudes):
 * I ∝ cos²(δ/2) where δ is the phase difference at the point.
 * Returns a value in [0, 1].
 */
export function interferenceIntensity(phaseDifference: number): number {
  return Math.cos(phaseDifference / 2) ** 2;
}

/** Normalized phase difference between two waves, wrapped to [−π, π]. */
export function wrappedPhaseDiff(a: Wave1D, b: Wave1D, x: number, t: number): number {
  const raw = b.k * x - b.omega * t + b.phi - (a.k * x - a.omega * t + a.phi);
  return ((raw + Math.PI) % (2 * Math.PI)) - Math.PI;
}

/** Classification of the interference at a point: constructive / destructive / partial. */
export function interferenceKind(a: Wave1D, b: Wave1D, x: number, t: number): 'constructive' | 'destructive' | 'partial' {
  const d = wrappedPhaseDiff(a, b, x, t);
  if (Math.abs(d) < 0.15) return 'constructive';
  if (Math.abs(Math.abs(d) - Math.PI) < 0.15) return 'destructive';
  return 'partial';
}