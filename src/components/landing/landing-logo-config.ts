'use client';

/**
 * Per-section compositions for the ONE persistent R1 University logo that
 * travels through the landing page. The logo physically interpolates
 * between these states during every section transition.
 *
 * Coordinate frame: x/y are viewport percentages (vw/vh) of the logo's
 * top-left anchor point, scale is uniform, rotate is degrees (Z axis),
 * z is a translateZ in px rendered under an 800px perspective (negative =
 * farther away, positive = closer), opacity is 0..1.
 *
 * Tune freely — position, size, rotation, depth, opacity and layering
 * are all per section. `layer: 'front'` renders the logo IN FRONT of the
 * section's text; `'back'` renders it behind it.
 */

export interface SectionLogoTransform {
  /** horizontal position, vw of the logo's left edge */
  x: number;
  /** vertical position, vh of the logo's top edge */
  y: number;
  /** uniform scale */
  scale: number;
  /** rotation, degrees */
  rotate: number;
  /** translateZ under 800px perspective, px */
  z: number;
  /** opacity 0..1 */
  opacity: number;
  layer: 'front' | 'back';
}

export const SECTION_LOGO_TRANSFORMS: SectionLogoTransform[] = [
  // 0 — Hero: the logo looms in front of the headline on the right.
  {
    x: 76,
    y: 42,
    scale: 1.6,
    rotate: -8,
    z: 40,
    opacity: 1,
    layer: 'front',
  },
  // 1 — AI: the logo drifts behind the glass cards on the right.
  {
    x: 74,
    y: 45,
    scale: 1.1,
    rotate: 6,
    z: -20,
    opacity: 1,
    layer: 'back',
  },
  // 2 — Gamification: the logo steps in front of the centered copy.
  {
    x: 24,
    y: 38,
    scale: 1.2,
    rotate: 10,
    z: 30,
    opacity: 1,
    layer: 'front',
  },
  // 3 — Platform: the logo waits behind the dashboard mockup.
  {
    x: 26,
    y: 42,
    scale: 1,
    rotate: -6,
    z: -20,
    opacity: 1,
    layer: 'back',
  },
  // 4 — Creator: the logo peeks in front of the identity cards, dimmed
  // so the scrollable content stays readable.
  {
    x: 80,
    y: 60,
    scale: 0.9,
    rotate: 4,
    z: 20,
    opacity: 0.9,
    layer: 'front',
  },
  // 5 — Final: the logo settles centered behind the closing CTA.
  {
    x: 50,
    y: 42,
    scale: 1.3,
    rotate: 0,
    z: -30,
    opacity: 1,
    layer: 'back',
  },
];