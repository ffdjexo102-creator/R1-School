// ─── R1 Presentation Studio: deterministic motion mapping (M4) ───────────────
// Pure functions: MotionStep/slide transition → CSS. Renderers (present mode,
// HTML export) consume these; canonical state stays the authority. No JS
// animation runtime — CSS keyframes only, with reduced-motion respected by
// callers (media query / prop).

import type { ElementMotion, MotionStep } from './schema';
import type { Slide } from './schema';

/** Closed keyframe vocabulary. Unknown model/editor types map to 'fade'. */
export const ENTRANCE_KEYFRAMES: Record<string, string> = {
  fade: 'r1-mo-fade',
  'slide-up': 'r1-mo-slide-up',
  'slide-left': 'r1-mo-slide-left',
  zoom: 'r1-mo-zoom',
  wipe: 'r1-mo-wipe',
};

export const EMPHASIS_KEYFRAMES: Record<string, string> = {
  pulse: 'r1-mo-pulse',
  highlight: 'r1-mo-highlight',
};

export const EXIT_KEYFRAMES: Record<string, string> = {
  fade: 'r1-mo-fade-out',
};

export const SLIDE_TRANSITIONS: Record<string, string> = {
  none: 'none',
  fade: 'r1-present-fade',
  slide: 'r1-present-slide',
  push: 'r1-present-push',
  zoom: 'r1-present-zoom',
  wipe: 'r1-present-wipe',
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

function stepToCss(step: MotionStep | undefined, table: Record<string, string>, fallback: string): MotionCss {
  if (!step) return { animation: null, keyframe: null };
  const keyframe = table[step.type] ?? fallback;
  const duration = clamp(step.duration ?? 0.4, 0, 10);
  if (duration <= 0) return { animation: null, keyframe: null };
  const delay = clamp(step.delay ?? 0, 0, 30);
  const easing = step.easing ?? EASING_FALLBACK;
  return { animation: `${keyframe} ${duration}s ${easing} ${delay}s both`, keyframe };
}

/** Entrance CSS for an element (present mode + export). */
export function entranceCss(motion: ElementMotion | undefined): MotionCss {
  return stepToCss(motion?.entrance, ENTRANCE_KEYFRAMES, ENTRANCE_KEYFRAMES.fade);
}

/** Emphasis CSS (applied on demand by presenters; export omits). */
export function emphasisCss(motion: ElementMotion | undefined): MotionCss {
  return stepToCss(motion?.emphasis, EMPHASIS_KEYFRAMES, 'r1-mo-pulse');
}

/** Exit CSS (slide-leave transitions; export omits). */
export function exitCss(motion: ElementMotion | undefined): MotionCss {
  return stepToCss(motion?.exit, EXIT_KEYFRAMES, 'r1-mo-fade-out');
}

/** True when a step would actually produce animation (usable for build steps). */
export function motionStepEnabled(step: MotionStep | undefined): boolean {
  return stepToCss(step, ENTRANCE_KEYFRAMES, ENTRANCE_KEYFRAMES.fade).animation !== null;
}

/**
 * Slide transition CSS for present mode. Directional transitions (slide,
 * push, wipe) mirror in RTL so "forward" travels leftward, matching the
 * reading direction — pass rtl=true when the document direction is rtl.
 */
export function slideTransitionCss(
  slide: Pick<Slide, 'transition' | 'transitionDuration' | 'transitionEasing'>,
  rtl = false,
): string | null {
  const type = slide.transition ?? 'fade';
  const key = rtl && (type === 'slide' || type === 'push' || type === 'wipe') ? `${type}-rtl` : type;
  const keyframe = SLIDE_TRANSITIONS[key] ?? 'r1-present-fade';
  if (keyframe === 'none') return null;
  const duration = clamp(slide.transitionDuration ?? 0.35, 0, 10);
  if (duration <= 0) return null;
  return `${keyframe} ${duration}s ${slide.transitionEasing ?? 'ease-out'}`;
}

/** All keyframes the renderer bundle must embed (deterministic order). */
export const MOTION_KEYFRAMES_CSS = [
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
].join('\n');
