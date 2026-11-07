// ─── R1 Presentation Studio: deterministic motion mapping (M4/M11) ─────────
// Pure functions: MotionStep/slide transition → CSS. Renderers (present mode,
// HTML export) consume these; canonical state stays the authority. No JS
// animation runtime — CSS keyframes only, with reduced-motion respected by
// callers (media query / prop).
//
// M11 (DeckCraft parity): the galleries mirror DeckCraft 0.15.1's entrance/
// emphasis/exit lists (see lib/presentations/deckcraft.ts). Kinds that cannot
// be reproduced with honest CSS are approximated and documented as such in
// docs/deckcraft-integration.md.

import type { ElementMotion, MotionStep } from './schema';
import type { Slide } from './schema';

/** Closed keyframe vocabulary. Unknown model/editor types map to 'fade'. */
export const ENTRANCE_KEYFRAMES: Record<string, string> = {
  // R1 legacy ids (kept working forever)
  fade: 'r1-mo-fade',
  'slide-up': 'r1-mo-slide-up',
  'slide-left': 'r1-mo-slide-left',
  zoom: 'r1-mo-zoom',
  wipe: 'r1-mo-wipe',
  // DeckCraft ids (M11)
  appear: 'r1-mo-fade',
  fly: 'r1-mo-slide-left',
  float: 'r1-mo-slide-up',
  split: 'r1-mo-split-in',
  shape: 'r1-mo-shape-in',
  wheel: 'r1-mo-spin-in',
  randomBars: 'r1-mo-flash-in',
  grow: 'r1-mo-grow-turn',
  swivel: 'r1-mo-swivel',
  bounce: 'r1-mo-bounce',
  blinds: 'r1-mo-blinds-in',
  box: 'r1-mo-shape-in',
  checkerboard: 'r1-mo-flash-in',
  circle: 'r1-mo-shape-in',
  diamond: 'r1-mo-diamond-in',
  dissolve: 'r1-mo-fade',
  peek: 'r1-mo-slide-left',
  strips: 'r1-mo-blinds-in',
  expand: 'r1-mo-zoom',
  rise: 'r1-mo-rise',
  spinner: 'r1-mo-spin-in',
};

export const EMPHASIS_KEYFRAMES: Record<string, string> = {
  // R1 legacy ids
  pulse: 'r1-mo-pulse',
  highlight: 'r1-mo-highlight',
  // DeckCraft ids (M11)
  colorPulse: 'r1-mo-pulse',
  teeter: 'r1-mo-teeter',
  spin: 'r1-mo-spin',
  growShrink: 'r1-mo-pulse',
  desaturate: 'r1-mo-desaturate',
  darken: 'r1-mo-darken',
  lighten: 'r1-mo-highlight',
  transparency: 'r1-mo-highlight',
  objectColor: 'r1-mo-highlight',
  complementaryColor: 'r1-mo-highlight',
  lineColor: 'r1-mo-highlight',
  fillColor: 'r1-mo-highlight',
  fontColor: 'r1-mo-highlight',
  underline: 'r1-mo-highlight',
  boldFlash: 'r1-mo-highlight',
  wave: 'r1-mo-teeter',
};

export const EXIT_KEYFRAMES: Record<string, string> = {
  // R1 legacy ids
  fade: 'r1-mo-fade-out',
  // DeckCraft ids (M11)
  disappear: 'r1-mo-disappear',
  fadeOut: 'r1-mo-fade-out',
  flyOut: 'r1-mo-fly-out',
  floatOut: 'r1-mo-float-out',
  splitOut: 'r1-mo-fade-out',
  wipeOut: 'r1-mo-wipe-out',
  shapeOut: 'r1-mo-fade-out',
  wheelOut: 'r1-mo-fade-out',
  randomBarsOut: 'r1-mo-flash-out',
  shrinkTurn: 'r1-mo-zoom-out',
  zoomOut: 'r1-mo-zoom-out',
  swivelOut: 'r1-mo-fade-out',
  bounceOut: 'r1-mo-fade-out',
  dissolveOut: 'r1-mo-fade-out',
  blindsOut: 'r1-mo-fade-out',
  boxOut: 'r1-mo-fade-out',
  checkerboardOut: 'r1-mo-fade-out',
  diamondOut: 'r1-mo-fade-out',
  peekOut: 'r1-mo-fly-out',
  stripsOut: 'r1-mo-fade-out',
  sinkDown: 'r1-mo-sink',
  spinnerOut: 'r1-mo-fade-out',
  contract: 'r1-mo-zoom-out',
};

export const SLIDE_TRANSITIONS: Record<string, string> = {
  none: 'none',
  fade: 'r1-present-fade',
  slide: 'r1-present-slide',
  push: 'r1-present-push',
  zoom: 'r1-present-zoom',
  wipe: 'r1-present-wipe',
  // M11 DeckCraft ids (verified)
  cut: 'none',
  morph: 'r1-present-morph',
  split: 'r1-present-split-vert',
  reveal: 'r1-present-reveal-l',
  dissolve: 'r1-present-dissolve',
  blinds: 'r1-present-blinds-vert',
  uncover: 'r1-present-uncover-l',
  cover: 'r1-present-cover-l',
  randomBar: 'r1-present-randombar',
  shape: 'r1-present-shape',
  flash: 'r1-present-flash',
  // Exciting/Dynamic (browser-native approximations; graceful fallbacks)
  checker: 'r1-present-blinds-vert',
  clock: 'r1-present-wipe',
  ripple: 'r1-present-dissolve',
  comb: 'r1-present-blinds-vert',
  doors: 'r1-present-split-vert',
  box: 'r1-present-shape',
  window: 'r1-present-split-vert',
  pan: 'r1-present-push',
  ferris: 'r1-present-push',
  conveyor: 'r1-present-push',
  rotate: 'r1-present-zoom',
  orbit: 'r1-present-zoom',
  gallery: 'r1-present-slide',
  flythrough: 'r1-present-zoom',
  switch: 'r1-present-slide',
  flip: 'r1-present-morph',
  cube: 'r1-present-morph',
  fallOver: 'r1-present-morph',
  drape: 'r1-present-fade',
  curtains: 'r1-present-split-vert',
  wind: 'r1-present-dissolve',
  prestige: 'r1-present-morph',
  fracture: 'r1-present-dissolve',
  crush: 'r1-present-zoom',
  peelOff: 'r1-present-wipe',
  pageCurlDouble: 'r1-present-wipe',
  airplane: 'r1-present-slide',
  origami: 'r1-present-morph',
  honeycomb: 'r1-present-dissolve',
  glitter: 'r1-present-flash',
  vortex: 'r1-present-zoom',
  shred: 'r1-present-dissolve',
  random: 'r1-present-fade',
  // RTL mirrors: forward motion travels leftward.
  'slide-rtl': 'r1-present-slide-rtl',
  'push-rtl': 'r1-present-push-rtl',
  'wipe-rtl': 'r1-present-wipe-rtl',
};

const EASING_FALLBACK = 'ease-out';

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export interface MotionCss {
  /** Value for the CSS `animation` shorthand, or null when no motion. */
  animation: string | null;
  /** Keyframe name used (for export embedding decisions). */
  keyframe: string | null;
}

function stepToCss(step: MotionStep | undefined, table: Record<string, string>, fallback: string, extraDelay = 0): MotionCss {
  if (!step) return { animation: null, keyframe: null };
  const keyframe = table[step.type] ?? fallback;
  const duration = clamp(step.duration ?? 0.4, 0, 10);
  if (duration <= 0) return { animation: null, keyframe: null };
  const delay = clamp(clamp(step.delay ?? 0, 0, 30) + Math.max(0, extraDelay), 0, 300);
  const easing = step.easing ?? EASING_FALLBACK;
  const iterations = clamp(Math.floor(step.repeat ?? 1), 1, 20);
  const iter = iterations === 1 ? '' : ` ${iterations}`;
  return { animation: `${keyframe} ${duration}s ${easing} ${delay}s${iter} both`, keyframe };
}

/** Entrance CSS for an element (present mode + export). `extraDelay` accumulates group offsets for afterPrevious steps. */
export function entranceCss(motion: ElementMotion | undefined, extraDelay = 0): MotionCss {
  return stepToCss(motion?.entrance, ENTRANCE_KEYFRAMES, ENTRANCE_KEYFRAMES.fade, extraDelay);
}

/** Emphasis CSS (applied on demand by presenters; export omits). */
export function emphasisCss(motion: ElementMotion | undefined, extraDelay = 0): MotionCss {
  return stepToCss(motion?.emphasis, EMPHASIS_KEYFRAMES, 'r1-mo-pulse', extraDelay);
}

/** Exit CSS (slide-leave transitions; export omits). */
export function exitCss(motion: ElementMotion | undefined, extraDelay = 0): MotionCss {
  return stepToCss(motion?.exit, EXIT_KEYFRAMES, 'r1-mo-fade-out', extraDelay);
}

/** True when a step would actually produce animation (usable for build steps). */
export function motionStepEnabled(step: MotionStep | undefined): boolean {
  return stepToCss(step, ENTRANCE_KEYFRAMES, ENTRANCE_KEYFRAMES.fade).animation !== null;
}

/**
 * Slide transition CSS for present mode. Directional transitions mirror in RTL
 * so "forward" travels leftward, matching the reading direction.
 * Option-aware for push/wipe/uncover/cover/reveal/split/blinds (DeckCraft Effect Options).
 */
export function slideTransitionCss(
  slide: Pick<Slide, 'transition' | 'transitionDuration' | 'transitionEasing' | 'transitionOption'>,
  rtl = false,
): string | null {
  const type = slide.transition ?? 'fade';
  if (type === 'cut' || type === 'none') return null;
  let key: string | undefined;
  const o = (slide.transitionOption ?? '').toLowerCase();
  switch (type) {
    case 'push':
      key = o === 'l' ? 'r1-present-push-l' : o === 'u' ? 'r1-present-push-u' : o === 'd' ? 'r1-present-push-d' : rtl ? 'r1-present-push-rtl' : 'r1-present-push';
      break;
    case 'wipe':
      key = o === 'l' ? 'r1-present-wipe-l' : o === 'u' ? 'r1-present-wipe-u' : o === 'd' ? 'r1-present-wipe-d' : rtl ? 'r1-present-wipe-rtl' : 'r1-present-wipe';
      break;
    case 'uncover':
      key = o === 'r' ? 'r1-present-uncover-r' : o === 'u' ? 'r1-present-uncover-u' : o === 'd' ? 'r1-present-uncover-d' : 'r1-present-uncover-l';
      break;
    case 'cover':
      key = o === 'r' ? 'r1-present-cover-r' : o === 'u' ? 'r1-present-cover-u' : o === 'd' ? 'r1-present-cover-d' : 'r1-present-cover-l';
      break;
    case 'reveal':
      key = o === 'smoothlyright' || o === 'blackright' ? 'r1-present-reveal-r' : 'r1-present-reveal-l';
      break;
    case 'split':
      key = o === 'horzin' || o === 'horzout' ? 'r1-present-split-horz' : 'r1-present-split-vert';
      break;
    case 'blinds':
    case 'checker':
    case 'comb':
      key = o === 'horz' ? 'r1-present-blinds-horz' : 'r1-present-blinds-vert';
      break;
    case 'doors':
    case 'window':
      key = o === 'horz' ? 'r1-present-split-horz' : 'r1-present-split-vert';
      break;
    case 'randomBar':
      key = 'r1-present-randombar';
      break;
    case 'slide':
      key = rtl ? 'r1-present-slide-rtl' : 'r1-present-slide';
      break;
    default:
      key = SLIDE_TRANSITIONS[type] ?? 'r1-present-fade';
  }
  if (!key || key === 'none') return null;
  const duration = clamp(slide.transitionDuration ?? 0.35, 0, 10);
  if (duration <= 0) return null;
  return `${key} ${duration}s ${slide.transitionEasing ?? 'ease-out'}`;
}

/** All keyframes the renderer bundle must embed (deterministic order). */
export const MOTION_KEYFRAMES_CSS = [
  // ── M4 core
  '@keyframes r1-mo-fade{from{opacity:0}to{opacity:1}}',
  '@keyframes r1-mo-fade-out{from{opacity:1}to{opacity:0}}',
  '@keyframes r1-mo-slide-up{from{opacity:0;transform:translateY(36px)}to{opacity:1;transform:none}}',
  '@keyframes r1-mo-slide-left{from{opacity:0;transform:translateX(48px)}to{opacity:1;transform:none}}',
  '@keyframes r1-mo-zoom{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:scale(1)}}',
  '@keyframes r1-mo-wipe{from{opacity:0;clip-path:inset(0 100% 0 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-mo-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.04)}}',
  '@keyframes r1-mo-highlight{from{filter:brightness(1.6)}to{filter:brightness(1)}}',
  '@keyframes r1-present-fade{from{opacity:0}to{opacity:1}}',
  '@keyframes r1-present-slide{from{opacity:0;transform:translateX(48px)}to{opacity:1;transform:none}}',
  '@keyframes r1-present-push{from{opacity:1;transform:translateX(100%)}to{opacity:1;transform:none}}',
  '@keyframes r1-present-zoom{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:scale(1)}}',
  '@keyframes r1-present-wipe{from{opacity:1;clip-path:inset(0 100% 0 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-slide-rtl{from{opacity:0;transform:translateX(-48px)}to{opacity:1;transform:none}}',
  '@keyframes r1-present-push-rtl{from{opacity:1;transform:translateX(-100%)}to{opacity:1;transform:none}}',
  '@keyframes r1-present-wipe-rtl{from{opacity:1;clip-path:inset(0 0 0 100%)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  // ── M11 entrances/emphasis
  '@keyframes r1-mo-split-in{from{opacity:0;clip-path:inset(0 50% 0 50%)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-mo-shape-in{from{opacity:0;clip-path:circle(0% at 50% 50%)}to{opacity:1;clip-path:circle(75% at 50% 50%)}}',
  '@keyframes r1-mo-spin-in{from{opacity:0;transform:rotate(-180deg) scale(.4)}to{opacity:1;transform:none}}',
  '@keyframes r1-mo-flash-in{0%{opacity:0}15%{opacity:1}30%{opacity:.15}45%{opacity:1}60%{opacity:.25}100%{opacity:1}}',
  '@keyframes r1-mo-grow-turn{from{opacity:0;transform:scale(.2) rotate(-140deg)}to{opacity:1;transform:none}}',
  '@keyframes r1-mo-swivel{from{opacity:0;transform:perspective(700px) rotateY(70deg)}to{opacity:1;transform:none}}',
  '@keyframes r1-mo-bounce{0%{opacity:0;transform:translateY(-64px)}55%{opacity:1;transform:translateY(10px)}75%{transform:translateY(-6px)}100%{opacity:1;transform:none}}',
  '@keyframes r1-mo-blinds-in{0%{opacity:0;clip-path:inset(0 0 96% 0)}40%{opacity:1;clip-path:inset(0 0 48% 0)}70%{clip-path:inset(0 0 12% 0)}100%{clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-mo-diamond-in{from{opacity:0;clip-path:polygon(50% 0,50% 0,50% 100%,50% 100%)}to{opacity:1;clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}}',
  '@keyframes r1-mo-rise{from{opacity:0;transform:translateY(72px)}to{opacity:1;transform:none}}',
  '@keyframes r1-mo-teeter{0%,100%{transform:rotate(0)}20%{transform:rotate(7deg)}40%{transform:rotate(-6deg)}60%{transform:rotate(4deg)}80%{transform:rotate(-2deg)}}',
  '@keyframes r1-mo-spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}',
  '@keyframes r1-mo-desaturate{from{filter:saturate(0)}to{filter:saturate(1)}}',
  '@keyframes r1-mo-darken{0%,100%{filter:brightness(1)}50%{filter:brightness(.55)}}',
  // ── M11 exits
  '@keyframes r1-mo-disappear{from{opacity:1}to{opacity:0;visibility:hidden}}',
  '@keyframes r1-mo-fly-out{to{opacity:0;transform:translateX(64px)}}',
  '@keyframes r1-mo-float-out{to{opacity:0;transform:translateY(-48px)}}',
  '@keyframes r1-mo-wipe-out{from{opacity:1;clip-path:inset(0 0 0 0)}to{opacity:1;clip-path:inset(0 0 0 100%)}}',
  '@keyframes r1-mo-zoom-out{to{opacity:0;transform:scale(.7)}}',
  '@keyframes r1-mo-flash-out{0%{opacity:1}20%{opacity:.2}40%{opacity:1}60%{opacity:.2}80%{opacity:1}100%{opacity:0}}',
  '@keyframes r1-mo-sink{to{opacity:0;transform:translateY(80px)}}',
  // ── M11 transitions
  '@keyframes r1-present-morph{from{opacity:0;transform:scale(.96)}to{opacity:1;transform:scale(1)}}',
  '@keyframes r1-present-dissolve{from{opacity:0;filter:blur(3px)}to{opacity:1;filter:none}}',
  '@keyframes r1-present-split-vert{from{opacity:1;clip-path:inset(0 50% 0 50%)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-split-horz{from{opacity:1;clip-path:inset(50% 0 50% 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-reveal-l{from{opacity:1;clip-path:inset(0 100% 0 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-reveal-r{from{opacity:1;clip-path:inset(0 0 0 100%)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-uncover-l{from{opacity:1;clip-path:inset(0 100% 0 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-uncover-r{from{opacity:1;clip-path:inset(0 0 0 100%)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-uncover-u{from{opacity:1;clip-path:inset(100% 0 0 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-uncover-d{from{opacity:1;clip-path:inset(0 0 100% 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-cover-l{from{opacity:1;transform:translateX(-100%)}to{opacity:1;transform:none}}',
  '@keyframes r1-present-cover-r{from{opacity:1;transform:translateX(100%)}to{opacity:1;transform:none}}',
  '@keyframes r1-present-cover-u{from{opacity:1;transform:translateY(-100%)}to{opacity:1;transform:none}}',
  '@keyframes r1-present-cover-d{from{opacity:1;transform:translateY(100%)}to{opacity:1;transform:none}}',
  '@keyframes r1-present-push-l{from{opacity:1;transform:translateX(-100%)}to{opacity:1;transform:none}}',
  '@keyframes r1-present-push-u{from{opacity:1;transform:translateY(-100%)}to{opacity:1;transform:none}}',
  '@keyframes r1-present-push-d{from{opacity:1;transform:translateY(100%)}to{opacity:1;transform:none}}',
  '@keyframes r1-present-wipe-l{from{opacity:1;clip-path:inset(0 0 0 100%)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-wipe-u{from{opacity:1;clip-path:inset(100% 0 0 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-wipe-d{from{opacity:1;clip-path:inset(0 0 100% 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-blinds-vert{0%{opacity:0;clip-path:inset(0 0 96% 0)}35%{opacity:1;clip-path:inset(0 0 60% 0)}60%{clip-path:inset(0 0 25% 0)}100%{clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-blinds-horz{0%{opacity:0;clip-path:inset(0 96% 0 0)}35%{opacity:1;clip-path:inset(0 60% 0 0)}60%{clip-path:inset(0 25% 0 0)}100%{clip-path:inset(0 0 0 0)}}',
  '@keyframes r1-present-randombar{0%{opacity:0}15%{opacity:1}25%{opacity:.2}40%{opacity:1}55%{opacity:.3}70%{opacity:1}85%{opacity:.6}100%{opacity:1}}',
  '@keyframes r1-present-shape{from{opacity:1;clip-path:circle(0% at 50% 50%)}to{opacity:1;clip-path:circle(75% at 50% 50%)}}',
  '@keyframes r1-present-flash{0%{opacity:0;filter:brightness(3)}60%{opacity:1;filter:brightness(1.8)}100%{opacity:1;filter:none}}',
].join('\n');
