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
  // 0 — Hero: the mark looms in front of the headline, right of centre.
  {
    x: 74,
    y: 33,
    scale: 1.4,
    rotate: -6,
    z: 40,
    opacity: 1,
    layer: 'front',
  },
  // 1 — Product: bottom-left corner, clear of the copy column (which
  //     starts at x≈6vw) and of the window above it.
  {
    x: -2,
    y: 88,
    scale: 0.6,
    rotate: 5,
    z: 0,
    opacity: 1,
    layer: 'back',
  },
  // 2 — Tutor: bottom-left, under the chat window's bottom edge.
  {
    x: 5,
    y: 80,
    scale: 0.7,
    rotate: -5,
    z: 0,
    opacity: 0.95,
    layer: 'back',
  },
  // 3 — Learn: bottom-right, under the lesson window; the copy column
  //     sits on the left.
  {
    x: 70,
    y: 80,
    scale: 0.7,
    rotate: 8,
    z: 0,
    opacity: 0.95,
    layer: 'back',
  },
  // 4 — Progress: bottom-left again — window left, copy right.
  {
    x: 5,
    y: 80,
    scale: 0.65,
    rotate: -10,
    z: 0,
    opacity: 0.9,
    layer: 'front',
  },
  // 5 — Creator: bottom-right corner, below the dossier plate.
  {
    x: 86,
    y: 84,
    scale: 0.6,
    rotate: 4,
    z: 0,
    opacity: 0.9,
    layer: 'front',
  },
  // 6 — Final: settles into the top-left margin, behind the register.
  {
    x: 3,
    y: 9,
    scale: 0.6,
    rotate: 0,
    z: 0,
    opacity: 1,
    layer: 'front',
  },
];