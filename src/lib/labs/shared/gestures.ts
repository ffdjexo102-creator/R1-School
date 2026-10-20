/**
 * R1 University: shared two-finger navigation maths for the engineering
 * canvases (CAD Lab, Circuit Lab, Construction Lab).
 *
 * Every lab canvas is a pan/zoom surface. On a desktop that is wheel + middle
 * drag; on a phone there is no wheel and no middle button, so the ONLY way to
 * navigate an already-built model is two fingers. Each canvas keeps its own
 * camera model (the CAD sketcher and the schematic editor both differ), so this
 * module deliberately owns nothing but the pure geometry of a two-pointer
 * gesture: where the midpoint is, how far the pointers are apart, and the
 * ratio between "then" and "now". Each canvas maps that onto its own view.
 *
 * Pure functions only — no DOM, no React — so they are unit-testable without a
 * browser and so the same maths can be reused by the pointer handlers, the
 * gesture tests, and any future canvas.
 */

/** A pointer position in client (viewport) coordinates. */
export interface PointerPoint {
  clientX: number;
  clientY: number;
}

/** A frame of a two-finger gesture, already reduced to what a camera needs. */
export interface PinchFrame {
  /** Midpoint of the two pointers, in the same coordinates as the input. */
  cx: number;
  cy: number;
  /** Distance between the two pointers. Never negative; 0 when coincident. */
  distance: number;
}

/** "Finger, not mouse" — matches the layout layer's coarse-pointer query. */
export const COARSE_POINTER_QUERY = '(pointer: coarse)';

/**
 * Reduce two active pointers to a {@link PinchFrame}.
 *
 * Returns `null` unless BOTH pointers are present, which is what makes it safe
 * to call from a `pointermove` handler on every event: a single-finger drag
 * simply yields `null` and the caller keeps its one-pointer behaviour.
 */
export function pinchFrame(a: PointerPoint | undefined, b: PointerPoint | undefined): PinchFrame | null {
  if (!a || !b) return null;
  const dx = b.clientX - a.clientX;
  const dy = b.clientY - a.clientY;
  return {
    cx: (a.clientX + b.clientX) / 2,
    cy: (a.clientY + b.clientY) / 2,
    distance: Math.hypot(dx, dy),
  };
}

/**
 * Scale ratio between two pinch frames.
 *
 * The midpoint distance can legitimately be 0 on the first frame of a gesture
 * whose two fingers landed on the same spot (rare, but real on a small phone
 * where fingers overlap). Treating that as "no zoom change" is the only safe
 * answer — dividing by zero would teleport the camera to the zoom limits.
 */
export function pinchRatio(prev: PinchFrame, next: PinchFrame): number {
  if (prev.distance <= 0) return 1;
  return next.distance / prev.distance;
}

/**
 * Translate a pinch into a camera move, keeping the world point that was under
 * the gesture midpoint pinned under the midpoint as it travels.
 *
 * `prev`/`next` midpoints are in CLIENT coordinates; `rect` is the canvas
 * bounding box, so the same maths works whether the canvas is scrolled, inset
 * in a dock, or pinned full-bleed.
 */
export function pinchCameraDelta(
  prev: PinchFrame,
  next: PinchFrame,
  rect: { left: number; top: number; width: number; height: number },
  camera: { x: number; y: number; scale: number },
  scale: number,
): { x: number; y: number; scale: number } {
  // NaN-aware floor. `Math.max(0.0001, NaN)` is NaN, which would silently poison
  // every camera coordinate downstream. Callers can only reach a NaN scale from
  // already-corrupt state, but a camera that is already wrong must not be able
  // to become *permanently* wrong — falling back to the current scale keeps the
  // gesture a pure no-op for that frame.
  const clamped = Number.isFinite(scale) ? Math.max(0.0001, scale) : camera.scale;
  // World point under the previous midpoint, then where it lands under the
  // new midpoint at the new zoom: that difference IS the camera translation.
  const worldX = camera.x + (prev.cx - rect.left) / camera.scale;
  const worldY = camera.y + (prev.cy - rect.top) / camera.scale;
  return {
    scale: clamped,
    x: worldX - (next.cx - rect.left) / clamped,
    y: worldY - (next.cy - rect.top) / clamped,
  };
}

/**
 * Touch tolerance for hit-testing, in CSS pixels.
 *
 * Desktop hit radii are tuned for a mouse cursor: 7–8px in the CAD sketcher,
 * 10 world units for a schematic pin. A fingertip's contact patch is closer to
 * 40px, so on a coarse pointer those radii make geometry literally unhittable.
 * This returns a floor that is never smaller than the desktop value, so a
 * mouse (and every desktop test) is bit-for-bit unchanged.
 */
export const TOUCH_HIT_RADIUS_PX = 22;

/** `max(desktopRadius, TOUCH_HIT_RADIUS_PX)` when the pointer is a finger. */
export function hitRadius(desktopRadius: number, coarse: boolean): number {
  return coarse ? Math.max(desktopRadius, TOUCH_HIT_RADIUS_PX) : desktopRadius;
}

/**
 * Best-effort "is this device primarily touch-driven" probe for code that
 * cannot wait for a media query — for example deciding whether to enlarge a
 * hit radius on the very first pointer event. Returns false on the server and
 * on machines with no touch hardware, so a mouse-driven desktop (including a
 * touchscreen laptop) keeps the precise desktop behaviour it has today.
 *
 * This is intentionally a one-shot read and not a subscription: hit targets are
 * read at pointer time, not render time.
 */
export function isCoarsePointerNow(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    try {
      return window.matchMedia(COARSE_POINTER_QUERY).matches;
    } catch {
      /* fall through to the capability probe */
    }
  }
  return typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0;
}