// ─── R1 Presentation Studio: DeckCraft-derived galleries (M11) ─────────────
// Data tables mirroring the DeckCraft 0.15.1 engine (see MECHANICS.md; values
// pulled from the live engine via `transition.list` / `animation.list`).
// R1 renders these with its own CSS keyframes in motion.ts — no DeckCraft
// assets ship or are required. Kinds that cannot be reproduced honestly in a
// browser (real object morphing, shader-style dissolves) are intentionally
// absent and documented in docs/deckcraft-integration.md.

import type { TRANSITION_KINDS, TRANSITION_SOUNDS } from './schema';

export type TransitionKind = (typeof TRANSITION_KINDS)[number];
export type TransitionSound = (typeof TRANSITION_SOUNDS)[number];

export interface DeckCraftTransitionDef {
  /** Canonical id stored in Slide.transition (legacy R1 ids keep their own meaning). */
  id: string;
  label: string;
  category: 'Subtle' | 'Exciting' | 'Dynamic Content';
  /** DeckCraft default, ms — informational (R1 stores seconds on the slide). */
  deckcraftDurationMs: number;
  /** Effect-option ids from DeckCraft (Effect Options menu), empty = none. */
  options: { value: string; label: string }[];
}

/** DeckCraft transition gallery (engine-verified via artcraft-deckcraft.transition.list).
 *  Browser-native rendering in R1 uses CSS mappings/approximations in motion.ts;
 *  3D/page-curl/shader effects render as honest approximations (never dropped). */
export const DECKCRAFT_TRANSITIONS: DeckCraftTransitionDef[] = [
  { id: 'none', label: 'None', category: 'Subtle', deckcraftDurationMs: 0, options: [] },
  { id: 'fade', label: 'Fade', category: 'Subtle', deckcraftDurationMs: 700, options: [{ value: 'smoothly', label: 'Smoothly' }, { value: 'throughBlack', label: 'Through black' }] },
  { id: 'slide', label: 'Slide', category: 'Subtle', deckcraftDurationMs: 1000, options: [] },
  { id: 'push', label: 'Push', category: 'Subtle', deckcraftDurationMs: 1000, options: [{ value: 'r', label: 'From right' }, { value: 'l', label: 'From left' }, { value: 'u', label: 'From top' }, { value: 'd', label: 'From bottom' }] },
  { id: 'wipe', label: 'Wipe', category: 'Subtle', deckcraftDurationMs: 1000, options: [{ value: 'r', label: 'From right' }, { value: 'l', label: 'From left' }, { value: 'u', label: 'From top' }, { value: 'd', label: 'From bottom' }] },
  { id: 'split', label: 'Split', category: 'Subtle', deckcraftDurationMs: 1500, options: [{ value: 'vertIn', label: 'Vertical in' }, { value: 'vertOut', label: 'Vertical out' }, { value: 'horzIn', label: 'Horizontal in' }, { value: 'horzOut', label: 'Horizontal out' }] },
  { id: 'reveal', label: 'Reveal', category: 'Subtle', deckcraftDurationMs: 2000, options: [{ value: 'smoothlyLeft', label: 'Smoothly left' }, { value: 'smoothlyRight', label: 'Smoothly right' }, { value: 'blackLeft', label: 'Black left' }, { value: 'blackRight', label: 'Black right' }] },
  { id: 'cut', label: 'Cut', category: 'Subtle', deckcraftDurationMs: 0, options: [{ value: '', label: 'Instant' }, { value: 'throughBlack', label: 'Through black' }] },
  { id: 'morph', label: 'Morph', category: 'Subtle', deckcraftDurationMs: 2000, options: [{ value: 'objects', label: 'Objects' }, { value: 'words', label: 'Words' }, { value: 'characters', label: 'Characters' }] },
  { id: 'randomBar', label: 'Random Bars', category: 'Subtle', deckcraftDurationMs: 1000, options: [{ value: 'vert', label: 'Vertical' }, { value: 'horz', label: 'Horizontal' }] },
  { id: 'shape', label: 'Shape', category: 'Subtle', deckcraftDurationMs: 2000, options: [{ value: 'circle', label: 'Circle' }, { value: 'diamond', label: 'Diamond' }, { value: 'plus', label: 'Plus' }, { value: 'in', label: 'In' }, { value: 'out', label: 'Out' }] },
  { id: 'uncover', label: 'Uncover', category: 'Subtle', deckcraftDurationMs: 1000, options: [{ value: 'l', label: 'From left' }, { value: 'r', label: 'From right' }, { value: 'u', label: 'From top' }, { value: 'd', label: 'From bottom' }] },
  { id: 'cover', label: 'Cover', category: 'Subtle', deckcraftDurationMs: 1000, options: [{ value: 'l', label: 'From left' }, { value: 'r', label: 'From right' }, { value: 'u', label: 'From top' }, { value: 'd', label: 'From bottom' }] },
  { id: 'flash', label: 'Flash', category: 'Subtle', deckcraftDurationMs: 1000, options: [] },
  { id: 'fallOver', label: 'Fall Over', category: 'Exciting', deckcraftDurationMs: 2000, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }] },
  { id: 'drape', label: 'Drape', category: 'Exciting', deckcraftDurationMs: 2000, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }] },
  { id: 'curtains', label: 'Curtains', category: 'Exciting', deckcraftDurationMs: 2000, options: [] },
  { id: 'wind', label: 'Wind', category: 'Exciting', deckcraftDurationMs: 2000, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }] },
  { id: 'prestige', label: 'Prestige', category: 'Exciting', deckcraftDurationMs: 2000, options: [] },
  { id: 'fracture', label: 'Fracture', category: 'Exciting', deckcraftDurationMs: 2000, options: [] },
  { id: 'crush', label: 'Crush', category: 'Exciting', deckcraftDurationMs: 2000, options: [] },
  { id: 'peelOff', label: 'Peel Off', category: 'Exciting', deckcraftDurationMs: 1500, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }] },
  { id: 'pageCurlDouble', label: 'Page Curl', category: 'Exciting', deckcraftDurationMs: 1500, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }, { value: 'singleL', label: 'Single left' }, { value: 'singleR', label: 'Single right' }] },
  { id: 'airplane', label: 'Airplane', category: 'Exciting', deckcraftDurationMs: 2000, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }] },
  { id: 'origami', label: 'Origami', category: 'Exciting', deckcraftDurationMs: 2000, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }] },
  { id: 'dissolve', label: 'Dissolve', category: 'Exciting', deckcraftDurationMs: 1200, options: [] },
  { id: 'checker', label: 'Checkerboard', category: 'Exciting', deckcraftDurationMs: 1500, options: [{ value: 'horz', label: 'Horizontal' }, { value: 'vert', label: 'Vertical' }] },
  { id: 'blinds', label: 'Blinds', category: 'Exciting', deckcraftDurationMs: 1600, options: [{ value: 'vert', label: 'Vertical' }, { value: 'horz', label: 'Horizontal' }] },
  { id: 'clock', label: 'Clock', category: 'Exciting', deckcraftDurationMs: 2000, options: [{ value: 'clockwise', label: 'Clockwise' }, { value: 'counterClockwise', label: 'Counter-clockwise' }, { value: 'wedge', label: 'Wedge' }] },
  { id: 'ripple', label: 'Ripple', category: 'Exciting', deckcraftDurationMs: 1400, options: [{ value: 'center', label: 'Center' }, { value: 'lu', label: 'Top left' }, { value: 'ru', label: 'Top right' }, { value: 'ld', label: 'Bottom left' }, { value: 'rd', label: 'Bottom right' }] },
  { id: 'honeycomb', label: 'Honeycomb', category: 'Exciting', deckcraftDurationMs: 3000, options: [] },
  { id: 'glitter', label: 'Glitter', category: 'Exciting', deckcraftDurationMs: 2500, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }, { value: 'u', label: 'Up' }, { value: 'd', label: 'Down' }] },
  { id: 'vortex', label: 'Vortex', category: 'Exciting', deckcraftDurationMs: 3000, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }, { value: 'u', label: 'Up' }, { value: 'd', label: 'Down' }] },
  { id: 'shred', label: 'Shred', category: 'Exciting', deckcraftDurationMs: 2000, options: [{ value: 'stripsIn', label: 'Strips in' }, { value: 'stripsOut', label: 'Strips out' }, { value: 'particlesIn', label: 'Particles in' }, { value: 'particlesOut', label: 'Particles out' }] },
  { id: 'switch', label: 'Switch', category: 'Exciting', deckcraftDurationMs: 1250, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }] },
  { id: 'flip', label: 'Flip', category: 'Exciting', deckcraftDurationMs: 1250, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }] },
  { id: 'gallery', label: 'Gallery', category: 'Exciting', deckcraftDurationMs: 1500, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }] },
  { id: 'cube', label: 'Cube', category: 'Exciting', deckcraftDurationMs: 1250, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }, { value: 'u', label: 'Up' }, { value: 'd', label: 'Down' }] },
  { id: 'doors', label: 'Doors', category: 'Exciting', deckcraftDurationMs: 1400, options: [{ value: 'vert', label: 'Vertical' }, { value: 'horz', label: 'Horizontal' }] },
  { id: 'box', label: 'Box', category: 'Exciting', deckcraftDurationMs: 1250, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }, { value: 'u', label: 'Up' }, { value: 'd', label: 'Down' }] },
  { id: 'comb', label: 'Comb', category: 'Exciting', deckcraftDurationMs: 1000, options: [{ value: 'horz', label: 'Horizontal' }, { value: 'vert', label: 'Vertical' }] },
  { id: 'zoom', label: 'Zoom', category: 'Exciting', deckcraftDurationMs: 1000, options: [{ value: 'in', label: 'In' }, { value: 'out', label: 'Out' }, { value: 'rotate', label: 'Rotate' }] },
  { id: 'random', label: 'Random', category: 'Exciting', deckcraftDurationMs: 2000, options: [] },
  { id: 'pan', label: 'Pan', category: 'Dynamic Content', deckcraftDurationMs: 1000, options: [{ value: 'u', label: 'Up' }, { value: 'd', label: 'Down' }, { value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }] },
  { id: 'ferris', label: 'Ferris Wheel', category: 'Dynamic Content', deckcraftDurationMs: 2000, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }] },
  { id: 'conveyor', label: 'Conveyor', category: 'Dynamic Content', deckcraftDurationMs: 2000, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }] },
  { id: 'rotate', label: 'Rotate', category: 'Dynamic Content', deckcraftDurationMs: 2000, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }, { value: 'u', label: 'Up' }, { value: 'd', label: 'Down' }] },
  { id: 'window', label: 'Window', category: 'Dynamic Content', deckcraftDurationMs: 1250, options: [{ value: 'vert', label: 'Vertical' }, { value: 'horz', label: 'Horizontal' }] },
  { id: 'orbit', label: 'Orbit', category: 'Dynamic Content', deckcraftDurationMs: 2000, options: [{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }, { value: 'u', label: 'Up' }, { value: 'd', label: 'Down' }] },
  { id: 'flythrough', label: 'Fly Through', category: 'Dynamic Content', deckcraftDurationMs: 1000, options: [{ value: 'in', label: 'In' }, { value: 'out', label: 'Out' }, { value: 'inBounce', label: 'In (bounce)' }, { value: 'outBounce', label: 'Out (bounce)' }] },
];

export function transitionDef(id: string | undefined): DeckCraftTransitionDef | undefined {
  return DECKCRAFT_TRANSITIONS.find((d) => d.id === id);
}

/** DeckCraft built-in transition sounds; synthesized in-browser (transition-sound.ts). */
export const TRANSITION_SOUND_DEFS: { id: TransitionSound; label: string }[] = [
  { id: 'none', label: 'No Sound' },
  { id: 'chime', label: 'Chime' },
  { id: 'click', label: 'Click' },
  { id: 'camera', label: 'Camera' },
  { id: 'whoosh', label: 'Whoosh' },
  { id: 'drumRoll', label: 'Drum Roll' },
  { id: 'laser', label: 'Laser' },
];

export type AnimationClass = 'entrance' | 'emphasis' | 'exit';

export interface DeckCraftAnimationDef {
  id: string;
  label: string;
  class: AnimationClass;
  options: { value: string; label: string }[];
}

const dirs8 = [
  { value: 'b', label: 'Bottom' }, { value: 'lb', label: 'Left Bottom' }, { value: 'l', label: 'Left' }, { value: 'lt', label: 'Left Top' },
  { value: 't', label: 'Top' }, { value: 'rt', label: 'Right Top' }, { value: 'r', label: 'Right' }, { value: 'rb', label: 'Right Bottom' },
];
const vertHoriz = [{ value: 'vert', label: 'Vertical' }, { value: 'horz', label: 'Horizontal' }];
const upDown = [{ value: 'u', label: 'Up' }, { value: 'd', label: 'Down' }];
const inOut = [{ value: 'in', label: 'In' }, { value: 'out', label: 'Out' }];

/** Shipped entrance/emphasis/exit gallery (DeckCraft ids; CSS approximations in motion.ts). */
export const DECKCRAFT_ANIMATIONS: DeckCraftAnimationDef[] = [
  // Entrance
  { id: 'appear', label: 'Appear', class: 'entrance', options: [] },
  { id: 'fade', label: 'Fade', class: 'entrance', options: [] },
  { id: 'fly', label: 'Fly In', class: 'entrance', options: dirs8 },
  { id: 'float', label: 'Float In', class: 'entrance', options: upDown },
  { id: 'split', label: 'Split', class: 'entrance', options: [{ value: 'vertIn', label: 'Vertical In' }, { value: 'vertOut', label: 'Vertical Out' }, { value: 'horzIn', label: 'Horizontal In' }, { value: 'horzOut', label: 'Horizontal Out' }] },
  { id: 'wipe', label: 'Wipe', class: 'entrance', options: [{ value: 'b', label: 'From Bottom' }, { value: 'l', label: 'From Left' }, { value: 't', label: 'From Top' }, { value: 'r', label: 'From Right' }] },
  { id: 'zoom', label: 'Zoom', class: 'entrance', options: inOut },
  { id: 'grow', label: 'Grow & Turn', class: 'entrance', options: [] },
  { id: 'spinner', label: 'Spinner', class: 'entrance', options: [] },
  { id: 'swivel', label: 'Swivel', class: 'entrance', options: vertHoriz },
  { id: 'bounce', label: 'Bounce', class: 'entrance', options: [] },
  { id: 'blinds', label: 'Blinds', class: 'entrance', options: vertHoriz },
  { id: 'box', label: 'Box', class: 'entrance', options: inOut },
  { id: 'checkerboard', label: 'Checkerboard', class: 'entrance', options: [{ value: 'across', label: 'Across' }, { value: 'down', label: 'Down' }] },
  { id: 'circle', label: 'Circle', class: 'entrance', options: inOut },
  { id: 'diamond', label: 'Diamond', class: 'entrance', options: inOut },
  { id: 'dissolve', label: 'Dissolve In', class: 'entrance', options: [] },
  { id: 'rise', label: 'Rise Up', class: 'entrance', options: [] },
  { id: 'expand', label: 'Expand', class: 'entrance', options: [] },
  // Emphasis
  { id: 'pulse', label: 'Pulse', class: 'emphasis', options: [] },
  { id: 'colorPulse', label: 'Color Pulse', class: 'emphasis', options: [] },
  { id: 'teeter', label: 'Teeter', class: 'emphasis', options: [] },
  { id: 'spin', label: 'Spin', class: 'emphasis', options: [{ value: 'clockwise', label: 'Clockwise' }, { value: 'counterClockwise', label: 'Counter-clockwise' }] },
  { id: 'growShrink', label: 'Grow/Shrink', class: 'emphasis', options: [{ value: 'both', label: 'Both' }, { value: 'horz', label: 'Horizontal' }, { value: 'vert', label: 'Vertical' }] },
  { id: 'wave', label: 'Wave', class: 'emphasis', options: [] },
  { id: 'darken', label: 'Darken', class: 'emphasis', options: [] },
  { id: 'lighten', label: 'Lighten', class: 'emphasis', options: [] },
  { id: 'desaturate', label: 'Desaturate', class: 'emphasis', options: [] },
  // Exit
  { id: 'disappear', label: 'Disappear', class: 'exit', options: [] },
  { id: 'fadeOut', label: 'Fade', class: 'exit', options: [] },
  { id: 'flyOut', label: 'Fly Out', class: 'exit', options: dirs8 },
  { id: 'floatOut', label: 'Float Out', class: 'exit', options: upDown },
  { id: 'splitOut', label: 'Split', class: 'exit', options: [{ value: 'vertIn', label: 'Vertical In' }, { value: 'vertOut', label: 'Vertical Out' }, { value: 'horzIn', label: 'Horizontal In' }, { value: 'horzOut', label: 'Horizontal Out' }] },
  { id: 'wipeOut', label: 'Wipe', class: 'exit', options: [{ value: 'b', label: 'To Bottom' }, { value: 'l', label: 'To Left' }, { value: 't', label: 'To Top' }, { value: 'r', label: 'To Right' }] },
  { id: 'zoomOut', label: 'Zoom', class: 'exit', options: inOut },
  { id: 'shrinkTurn', label: 'Shrink & Turn', class: 'exit', options: [] },
  { id: 'swivelOut', label: 'Swivel', class: 'exit', options: vertHoriz },
  { id: 'bounceOut', label: 'Bounce', class: 'exit', options: [] },
  { id: 'dissolveOut', label: 'Dissolve Out', class: 'exit', options: [] },
  { id: 'sinkDown', label: 'Sink Down', class: 'exit', options: [] },
  { id: 'contract', label: 'Contract', class: 'exit', options: [] },
];

export function animationsFor(cls: AnimationClass): DeckCraftAnimationDef[] {
  return DECKCRAFT_ANIMATIONS.filter((a) => a.class === cls);
}

export function animationDef(id: string | undefined): DeckCraftAnimationDef | undefined {
  return DECKCRAFT_ANIMATIONS.find((a) => a.id === id);
}

export const ANIMATION_STARTS_LABELS: { value: 'onClick' | 'withPrevious' | 'afterPrevious'; label: string }[] = [
  { value: 'onClick', label: 'On Click' },
  { value: 'withPrevious', label: 'With Previous' },
  { value: 'afterPrevious', label: 'After Previous' },
];

export const TEXT_BUILD_LABELS: { value: 'asOne' | 'byParagraph' | 'byWord' | 'byLetter'; label: string }[] = [
  { value: 'asOne', label: 'All at once' },
  { value: 'byParagraph', label: 'By paragraph' },
  { value: 'byWord', label: 'By word' },
  { value: 'byLetter', label: 'By letter' },
];
