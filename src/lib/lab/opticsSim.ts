// ─── Optics simulation (pure, deterministic) ─────────────────────────────────
// The rules of physics are THE simulation:
//   sin θ₂ = (n₁/n₂)·sin θ₁          (Snell's law of refraction)
//   θc = asin(n₂/n₁) for n₁ > n₂     (critical angle → total internal reflection)
//   1/f = 1/v − 1/u (thin-lens equation with sign convention), m = v/u
// All functions are pure and unit-tested.

/** Refraction angle θ₂ via Snell's law; null ⇒ total internal reflection. */
export function snellRefractionAngle(n1: number, n2: number, theta1: number): number | null {
  if (n1 <= 0 || n2 <= 0) return null;
  const ratio = (n1 / n2) * Math.sin(theta1);
  if (Math.abs(ratio) > 1) return null; // TIR
  return Math.asin(ratio);
}

/** Critical angle for light going from n1 to n2 (requires n1 > n2). */
export function criticalAngle(n1: number, n2: number): number | null {
  if (n2 >= n1) return null;
  return Math.asin(n2 / n1);
}

/** Specular reflection angle at the interface (same plane, opposite side). */
export function reflectionAngle(theta1: number): number {
  return -theta1;
}

/** Thin-lens: object distance u, focal f (m). Returns image distance v (null = parallel beam). */
export function thinLensImageDistance(f: number, u: number): number | null {
  if (u === 0) return null;
  const invV = 1 / f - 1 / u;
  if (Math.abs(invV) < 1e-12) return null;
  return 1 / invV;
}

/** Magnification of the thin lens (signed: negative = inverted). */
export function thinLensMagnification(f: number, u: number): number | null {
  const v = thinLensImageDistance(f, u);
  if (v === null) return null;
  return v / u;
}

/** Focal length needed to place the image at distance v for object u. */
export function neededFocalLength(u: number, v: number): number {
  return (u * v) / (u + v);
}