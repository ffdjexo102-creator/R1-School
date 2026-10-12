/**
 * R1 Circuit Lab — schematic viewport geometry.
 *
 * Single home for the circuit bounding-box → camera → SVG viewport pipeline.
 * The SVG renderer requires finite, strictly positive viewBox dimensions and
 * <rect> width/height; negative X/Y origins are legitimate, negative
 * dimensions are not. Every helper here guarantees that invariant so an
 * impossible value (NaN, ±Infinity, ≤ 0 scale, sub-pixel container) can never
 * reach the browser renderer.
 */

export type ViewSize = { width: number; height: number };
export type Camera = { x: number; y: number; scale: number };
export type ViewportPoint = { x: number; y: number };

/** Upper bound shared by fit-to-view and manual zoom. */
export const FIT_MAX_SCALE = 1.35;
/** Manual zoom limits (wheel + zoom buttons). The camera scale is only ever
 *  outside this range transiently via fit-to-view on very large circuits. */
export const ZOOM_MIN = 0.2;
export const ZOOM_MAX = 3.5;
/** Smallest viewport dimension ever rendered. Keeps a hidden (0×0) or
 *  not-yet-laid-out container on a valid `viewBox="… 1 1"` instead of a
 *  zero-area viewBox that disables rendering. */
export const MIN_VIEWPORT = 1;
/** Chrome reserved around the fitted circuit (toolbar/zoom overlays). */
const FIT_PAD_X = 100;
const FIT_PAD_Y = 105;
/** Breathing room added to the circuit bounding box before fitting. */
const FIT_MARGIN_X = 140;
const FIT_MARGIN_Y = 100;
/** Usable pixels after chrome is subtracted. A hidden panel, a narrow
 *  window, or a pre-layout flash can report a container smaller than the
 *  chrome itself — without this floor the fit quotient goes ≤ 0 and the
 *  camera scale (then every viewBox/<rect> dimension) turns negative. */
const MIN_USABLE_PX = 1;

const isUsableNumber = (value: number): boolean =>
  typeof value === "number" && Number.isFinite(value);

/**
 * Fit a camera around `points` for a container of `size`.
 * Empty input yields the default viewport (origin, unity scale).
 * The returned scale is always finite and strictly positive.
 */
export function fitCamera(
  points: readonly ViewportPoint[],
  size: ViewSize,
): Camera {
  if (!points.length) return { x: 0, y: 0, scale: 1 };
  let x1 = Infinity,
    y1 = Infinity,
    x2 = -Infinity,
    y2 = -Infinity;
  for (const p of points) {
    if (!isUsableNumber(p.x) || !isUsableNumber(p.y)) continue;
    if (p.x < x1) x1 = p.x;
    if (p.y < y1) y1 = p.y;
    if (p.x > x2) x2 = p.x;
    if (p.y > y2) y2 = p.y;
  }
  if (!isUsableNumber(x1) || !isUsableNumber(x2)) {
    return { x: 0, y: 0, scale: 1 };
  }
  const width = isUsableNumber(size.width) ? size.width : 0;
  const height = isUsableNumber(size.height) ? size.height : 0;
  const usableW = Math.max(MIN_USABLE_PX, width - FIT_PAD_X);
  const usableH = Math.max(MIN_USABLE_PX, height - FIT_PAD_Y);
  const raw = Math.min(
    FIT_MAX_SCALE,
    usableW / (x2 - x1 + FIT_MARGIN_X),
    usableH / (y2 - y1 + FIT_MARGIN_Y),
  );
  const scale = isUsableNumber(raw) && raw > 0 ? raw : 1;
  return {
    x: (x1 + x2) / 2 - width / scale / 2,
    y: (y1 + y2) / 2 - height / scale / 2,
    scale,
  };
}

/**
 * Render boundary: convert a container size + camera scale into SVG viewport
 * dimensions. Always returns finite dimensions ≥ MIN_VIEWPORT, whatever the
 * inputs (stale state, zero-size container, corrupted zoom).
 */
export function viewportDims(
  size: ViewSize,
  scale: number,
): { width: number; height: number; scale: number } {
  const safeScale = isUsableNumber(scale) && scale > 0 ? scale : 1;
  const rawW =
    isUsableNumber(size.width) && size.width >= 0
      ? size.width / safeScale
      : 0;
  const rawH =
    isUsableNumber(size.height) && size.height >= 0
      ? size.height / safeScale
      : 0;
  return {
    width:
      isUsableNumber(rawW) && rawW >= MIN_VIEWPORT ? rawW : MIN_VIEWPORT,
    height:
      isUsableNumber(rawH) && rawH >= MIN_VIEWPORT ? rawH : MIN_VIEWPORT,
    scale: safeScale,
  };
}

/** True when a rendered SVG viewport (viewBox w/h, <rect> w/h) is valid. */
export function isValidViewportSize(width: number, height: number): boolean {
  return (
    isUsableNumber(width) &&
    isUsableNumber(height) &&
    width > 0 &&
    height > 0
  );
}
