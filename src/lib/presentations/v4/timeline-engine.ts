// ─── R1 Presentation Studio 4.0: Unified Deterministic Timeline Engine ────────
// Pure, stateless, zero-drift timeline compiler & frame evaluator unifying:
//   - Slide duration, Scene duration, Transition duration
//   - Element WAAPI/CSS KeyframeTracks & legacy ElementMotion steps
//   - Fragment cues & manual build staggers
//   - Nested parallel/sequential animation sequences
// Arbitrary seeking (forward, backward, repeated jumps) produces identical state.

import type { MotionStep } from '../schema';
import type {
  ElementV4,
  KeyframeStop,
  KeyframeTrack,
  PresentationIRv4,
  SlideV4,
} from './ir';
import {
  compileSlideFragments,
  evaluateFragmentsAtTime,
  evaluateFragmentStep,
  type FragmentEvaluation,
  type SlideFragmentPlan,
} from './fragment-system';
import type { CompiledMotionSpec, CompiledThemeSystem } from './theme-stage';
import {
  resolveSlideTransition,
  type CompiledTransitionPlan,
  type TransitionFrameStyle,
} from './transition-registry';

// ─── Easing & Interpolation Utilities ─────────────────────────────────────────

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return clamp(n, 0, 1);
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

const KEYWORD_BEZIERS: Record<string, [number, number, number, number]> = {
  ease: [0.25, 0.1, 0.25, 1],
  'ease-in': [0.42, 0, 1, 1],
  'ease-out': [0, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
};

function sampleCubicCoord(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}

function sampleCubicDerivative(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * p1 + 6 * inv * u * (p2 - p1) + 3 * u * u * (1 - p2);
}

function solveCubicBezier(x: number, x1: number, y1: number, x2: number, y2: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let u = x;
  for (let i = 0; i < 6; i += 1) {
    const err = sampleCubicCoord(u, x1, x2) - x;
    if (Math.abs(err) < 1e-6) break;
    const deriv = sampleCubicDerivative(u, x1, x2);
    if (Math.abs(deriv) < 1e-6) break;
    u = clamp01(u - err / deriv);
  }
  // Fallback bisection for strict monotonicity robustness
  let lo = 0;
  let hi = 1;
  let mid = u;
  if (Math.abs(sampleCubicCoord(u, x1, x2) - x) > 1e-4) {
    for (let i = 0; i < 16; i += 1) {
      mid = (lo + hi) * 0.5;
      const vx = sampleCubicCoord(mid, x1, x2);
      if (Math.abs(vx - x) < 1e-6) break;
      if (vx < x) lo = mid;
      else hi = mid;
    }
    u = mid;
  }
  return round4(sampleCubicCoord(u, y1, y2));
}

const CUBIC_BEZIER_RE =
  /^cubic-bezier\(\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*\)$/i;

/** Evaluate CSS easing string at linear progress `t` in [0, 1]. */
export function evaluateEasing(easing: string | undefined, t: number): number {
  const clamped = clamp01(t);
  const raw = (easing ?? 'linear').trim().toLowerCase();
  if (!raw || raw === 'linear') return clamped;
  const kw = KEYWORD_BEZIERS[raw];
  if (kw) return solveCubicBezier(clamped, kw[0], kw[1], kw[2], kw[3]);
  const m = CUBIC_BEZIER_RE.exec(raw);
  if (m) {
    const x1 = clamp(Number(m[1]), 0, 1);
    const y1 = Number(m[2]);
    const x2 = clamp(Number(m[3]), 0, 1);
    const y2 = Number(m[4]);
    return solveCubicBezier(clamped, x1, y1, x2, y2);
  }
  return clamped;
}

// ─── Track, Nested Sequence & Timeline Types ──────────────────────────────────

export type TrackPhase = 'entrance' | 'emphasis' | 'exit' | 'custom';

export interface CompiledAnimationTrack {
  readonly id: string;
  readonly targetId: string;
  readonly phase: TrackPhase;
  readonly runtime: 'waapi' | 'css';
  readonly startMs: number;
  readonly delayMs: number;
  readonly effectiveStartMs: number;
  readonly durationMs: number;
  readonly iterations: number;
  readonly endMs: number;
  readonly fillMode: 'none' | 'forwards' | 'backwards' | 'both';
  readonly easing: string;
  readonly stops: readonly KeyframeStop[];
  readonly fragmentStepIndex?: number;
}

export interface SequenceNode {
  id: string;
  mode: 'parallel' | 'sequential';
  delayMs?: number;
  staggerMs?: number;
  children: Array<KeyframeTrack | SequenceNode>;
}

export interface CompiledSceneTimelineEntry {
  readonly sceneId: string;
  readonly engine: 'hyperframes' | 'r1-html' | 'native-only';
  readonly compositionId: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly durationMs: number;
  readonly fps: number;
  readonly stageWidth: number;
  readonly stageHeight: number;
}

export interface CompiledSlideTimeline {
  readonly slideIndex: number;
  readonly slideId: string;
  readonly name: string;
  readonly globalStartMs: number;
  readonly globalEndMs: number;
  readonly durationMs: number;
  readonly transition: CompiledTransitionPlan;
  readonly fragments: SlideFragmentPlan;
  readonly tracks: readonly CompiledAnimationTrack[];
  readonly scene?: CompiledSceneTimelineEntry;
  readonly reducedMotionStrategy: 'instant' | 'fade-only' | 'static';
}

export interface PresentationTimeline {
  readonly presentationId: string;
  readonly title: string;
  readonly totalDurationMs: number;
  readonly stage: { readonly width: number; readonly height: number };
  readonly motion: CompiledMotionSpec;
  readonly slides: readonly CompiledSlideTimeline[];
}

export interface EvaluatedTrackState {
  readonly trackId: string;
  readonly targetId: string;
  readonly phase: TrackPhase;
  readonly started: boolean;
  readonly active: boolean;
  readonly completed: boolean;
  readonly rawProgress: number;
  readonly easedProgress: number;
  readonly styles: Readonly<Record<string, string | number>>;
}

export interface SlideTimelineFrame {
  readonly slideIndex: number;
  readonly slideId: string;
  readonly slideTimeMs: number;
  readonly durationMs: number;
  readonly inTransition: boolean;
  readonly transitionProgress: number;
  readonly transitionStyles: {
    readonly incoming: TransitionFrameStyle;
    readonly outgoing: TransitionFrameStyle;
  };
  readonly fragmentState: FragmentEvaluation;
  readonly sceneState: {
    readonly sceneId: string;
    readonly compositionId: string;
    readonly active: boolean;
    readonly localTimeMs: number;
    readonly frame: number;
    readonly progress: number;
  } | null;
  readonly trackStates: readonly EvaluatedTrackState[];
  readonly targetStyles: Readonly<Record<string, Readonly<Record<string, string | number>>>>;
}

export interface PresentationTimelineFrame {
  readonly globalTimeMs: number;
  readonly totalDurationMs: number;
  readonly globalProgress: number;
  readonly slideFrame: SlideTimelineFrame | null;
}

// ─── Nested Sequence Flattening ───────────────────────────────────────────────

function isSequenceNode(item: KeyframeTrack | SequenceNode): item is SequenceNode {
  return 'mode' in item && Array.isArray((item as SequenceNode).children);
}

function normalizeTrackStops(stops: readonly KeyframeStop[]): KeyframeStop[] {
  const sorted = [...stops].sort((a, b) => a.offset - b.offset);
  if (sorted.length === 1 && sorted[0].offset > 0) {
    return [sorted[0], { offset: 1, properties: sorted[0].properties }];
  }
  return sorted;
}

export function normalizeCompiledTrack(
  raw: KeyframeTrack,
  phase: TrackPhase = 'custom',
  fragmentStepIndex?: number,
): CompiledAnimationTrack {
  const startMs = Math.max(0, raw.startMs ?? 0);
  const delayMs = Math.max(0, raw.delayMs ?? 0);
  const durationMs = Math.max(0, raw.durationMs);
  const iterations = Math.max(1, raw.iterations ?? 1);
  const effectiveStartMs = startMs + delayMs;
  const endMs = effectiveStartMs + durationMs * iterations;
  return {
    id: raw.id,
    targetId: raw.targetId,
    phase,
    runtime: raw.runtime ?? 'waapi',
    startMs,
    delayMs,
    effectiveStartMs,
    durationMs,
    iterations,
    endMs,
    fillMode: raw.fillMode ?? 'forwards',
    easing: raw.easing ?? 'cubic-bezier(0.22, 1, 0.36, 1)',
    stops: normalizeTrackStops(raw.stops),
    ...(fragmentStepIndex !== undefined ? { fragmentStepIndex } : {}),
  };
}

/**
 * Resolve nested `parallel` / `sequential` groups, delays, and child stagger
 * offsets into flat, deterministic `CompiledAnimationTrack[]`.
 */
export function flattenNestedSequence(
  node: SequenceNode,
  baseOffsetMs = 0,
): CompiledAnimationTrack[] {
  const groupStart = Math.max(0, baseOffsetMs) + Math.max(0, node.delayMs ?? 0);
  const staggerMs = Math.max(0, node.staggerMs ?? 0);
  const result: CompiledAnimationTrack[] = [];

  if (node.mode === 'parallel') {
    node.children.forEach((child, idx) => {
      const childOffset = groupStart + idx * staggerMs;
      if (isSequenceNode(child)) {
        result.push(...flattenNestedSequence(child, childOffset));
      } else {
        result.push(
          normalizeCompiledTrack({
            ...child,
            startMs: childOffset + (child.startMs ?? 0),
          }),
        );
      }
    });
    return result;
  }

  let cursorMs = groupStart;
  node.children.forEach((child, idx) => {
    const startAt = idx === 0 ? cursorMs : cursorMs + staggerMs;
    if (isSequenceNode(child)) {
      const nested = flattenNestedSequence(child, startAt);
      result.push(...nested);
      const maxChildEnd = nested.reduce((mx, t) => Math.max(mx, t.endMs), startAt);
      cursorMs = maxChildEnd;
    } else {
      const compiled = normalizeCompiledTrack({
        ...child,
        startMs: startAt + (child.startMs ?? 0),
      });
      result.push(compiled);
      cursorMs = Math.max(cursorMs, compiled.endMs);
    }
  });
  return result;
}

// ─── Legacy ElementMotion -> KeyframeTrack Compiler ───────────────────────────

function legacyStepDurationMs(step: MotionStep | undefined, defaultMs: number): number {
  if (!step) return 0;
  if (step.duration !== undefined && Number.isFinite(step.duration)) {
    return Math.max(0, Math.round(step.duration * 1000));
  }
  return defaultMs;
}

function buildEntranceStops(kind: string): KeyframeStop[] {
  switch (kind) {
    case 'slide-up':
    case 'float':
    case 'rise':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 0 }, { prop: 'transform', value: 'translateY(32px)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 1 }, { prop: 'transform', value: 'translateY(0px)' }] },
      ];
    case 'slide-left':
    case 'fly':
    case 'peek':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 0 }, { prop: 'transform', value: 'translateX(44px)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 1 }, { prop: 'transform', value: 'translateX(0px)' }] },
      ];
    case 'zoom':
    case 'expand':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 0 }, { prop: 'transform', value: 'scale(0.92)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 1 }, { prop: 'transform', value: 'scale(1)' }] },
      ];
    case 'wipe':
    case 'split':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 0 }, { prop: 'clipPath', value: 'inset(0 100% 0 0)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 1 }, { prop: 'clipPath', value: 'inset(0 0% 0 0%)' }] },
      ];
    case 'fade':
    case 'appear':
    case 'dissolve':
    default:
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 0 }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 1 }] },
      ];
  }
}

function buildEmphasisStops(kind: string): KeyframeStop[] {
  switch (kind) {
    case 'highlight':
    case 'lighten':
    case 'objectColor':
    case 'boldFlash':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 1 }] },
        { offset: 0.5, properties: [{ prop: 'opacity', value: 0.72 }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 1 }] },
      ];
    case 'pulse':
    case 'colorPulse':
    case 'growShrink':
    default:
      return [
        { offset: 0, properties: [{ prop: 'transform', value: 'scale(1)' }] },
        { offset: 0.5, properties: [{ prop: 'transform', value: 'scale(1.04)' }] },
        { offset: 1, properties: [{ prop: 'transform', value: 'scale(1)' }] },
      ];
  }
}

function buildExitStops(kind: string): KeyframeStop[] {
  switch (kind) {
    case 'flyOut':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 1 }, { prop: 'transform', value: 'translateX(0px)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 0 }, { prop: 'transform', value: 'translateX(48px)' }] },
      ];
    case 'floatOut':
    case 'sinkDown':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 1 }, { prop: 'transform', value: 'translateY(0px)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 0 }, { prop: 'transform', value: 'translateY(36px)' }] },
      ];
    case 'zoomOut':
    case 'shrinkTurn':
    case 'contract':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 1 }, { prop: 'transform', value: 'scale(1)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 0 }, { prop: 'transform', value: 'scale(0.85)' }] },
      ];
    case 'wipeOut':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 1 }, { prop: 'clipPath', value: 'inset(0 0% 0 0%)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 0 }, { prop: 'clipPath', value: 'inset(0 0% 0 100%)' }] },
      ];
    default:
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 1 }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 0 }] },
      ];
  }
}

export function compileLegacyElementTracks(
  el: ElementV4,
  motion: CompiledMotionSpec,
  baseStartMs: number,
  fragmentStepIndex?: number,
): CompiledAnimationTrack[] {
  const tracks: CompiledAnimationTrack[] = [];
  const anim = el.animation;
  if (!anim) return tracks;

  let cursorMs = Math.max(0, baseStartMs);
  if (anim.entrance) {
    const dur = legacyStepDurationMs(anim.entrance, motion.durationsMs.normal);
    if (dur > 0) {
      const delay = Math.max(0, Math.round((anim.entrance.delay ?? 0) * 1000));
      const tr = normalizeCompiledTrack(
        {
          id: `legacy-ent-${el.id}`,
          targetId: el.id,
          runtime: 'waapi',
          startMs: cursorMs,
          delayMs: delay,
          durationMs: dur,
          iterations: Math.max(1, Math.round(anim.entrance.repeat ?? 1)),
          fillMode: 'both',
          easing: anim.entrance.easing ?? motion.easings.enter,
          stops: buildEntranceStops(anim.entrance.type),
        },
        'entrance',
        fragmentStepIndex,
      );
      tracks.push(tr);
      cursorMs = tr.endMs;
    }
  }

  if (anim.emphasis) {
    const dur = legacyStepDurationMs(anim.emphasis, motion.durationsMs.fast);
    if (dur > 0) {
      const delay = Math.max(0, Math.round((anim.emphasis.delay ?? 0) * 1000));
      const tr = normalizeCompiledTrack(
        {
          id: `legacy-emp-${el.id}`,
          targetId: el.id,
          runtime: 'waapi',
          startMs: cursorMs,
          delayMs: delay,
          durationMs: dur,
          iterations: Math.max(1, Math.round(anim.emphasis.repeat ?? 1)),
          fillMode: 'forwards',
          easing: anim.emphasis.easing ?? motion.easings.standard,
          stops: buildEmphasisStops(anim.emphasis.type),
        },
        'emphasis',
        fragmentStepIndex,
      );
      tracks.push(tr);
    }
  }

  if (anim.exit) {
    const dur = legacyStepDurationMs(anim.exit, motion.durationsMs.fast);
    if (dur > 0) {
      const delay = Math.max(0, Math.round((anim.exit.delay ?? 0) * 1000));
      const tr = normalizeCompiledTrack(
        {
          id: `legacy-exit-${el.id}`,
          targetId: el.id,
          runtime: 'waapi',
          startMs: cursorMs + delay,
          delayMs: 0,
          durationMs: dur,
          iterations: Math.max(1, Math.round(anim.exit.repeat ?? 1)),
          fillMode: 'forwards',
          easing: anim.exit.easing ?? motion.easings.exit,
          stops: buildExitStops(anim.exit.type),
        },
        'exit',
        fragmentStepIndex,
      );
      tracks.push(tr);
    }
  }

  return tracks;
}

// ─── Timeline Compilation ─────────────────────────────────────────────────────

export interface CompileTimelineOptions {
  defaultSlideDurationMs?: number;
  includeHiddenSlides?: boolean;
  rtl?: boolean;
  reducedMotion?: boolean;
}

function collectSlideTracks(
  slide: SlideV4,
  fragments: SlideFragmentPlan,
  theme: CompiledThemeSystem,
): CompiledAnimationTrack[] {
  const tracks: CompiledAnimationTrack[] = [];
  const coveredTargets = new Set<string>();

  for (const rawTrack of slide.animation?.tracks ?? []) {
    const fragIdx = fragments.elementStepMap[rawTrack.targetId];
    tracks.push(normalizeCompiledTrack(rawTrack, 'custom', fragIdx));
    coveredTargets.add(rawTrack.targetId);
  }

  for (const el of slide.elements) {
    if (el.hidden) continue;
    const fragIdx = fragments.elementStepMap[el.id];
    if (el.waapiTracks && el.waapiTracks.length > 0) {
      for (const rawTrack of el.waapiTracks) {
        tracks.push(normalizeCompiledTrack(rawTrack, 'custom', fragIdx));
      }
      coveredTargets.add(el.id);
    }
  }

  // Synthesize deterministic entrance/emphasis tracks for elements not yet covered
  const visibleOrdered = [...slide.elements]
    .filter((el) => !el.hidden)
    .sort((a, b) => a.layerIndex - b.layerIndex);

  let autoIndex = 0;
  for (const el of visibleOrdered) {
    if (coveredTargets.has(el.id)) continue;
    const fragIdx = fragments.elementStepMap[el.id];
    const baseStartMs =
      fragIdx !== undefined
        ? (fragments.steps[fragIdx - 1]?.startTimeMs ?? 0)
        : autoIndex * theme.motion.staggerMs;

    if (el.animation?.entrance || el.animation?.emphasis) {
      tracks.push(...compileLegacyElementTracks(el, theme.motion, baseStartMs, fragIdx));
      if (fragIdx === undefined) autoIndex += 1;
    }
  }

  return tracks.sort(
    (a, b) =>
      a.effectiveStartMs - b.effectiveStartMs ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

export function compilePresentationTimeline(
  doc: PresentationIRv4,
  theme: CompiledThemeSystem,
  options: CompileTimelineOptions = {},
): PresentationTimeline {
  const defaultSlideDurationMs = Math.max(0, options.defaultSlideDurationMs ?? 5000);
  const slidesToCompile = options.includeHiddenSlides
    ? doc.slides
    : doc.slides.filter((s) => !s.hidden);

  let globalCursorMs = 0;
  const compiledSlides: CompiledSlideTimeline[] = [];

  slidesToCompile.forEach((slide, idx) => {
    const transition = resolveSlideTransition(slide, {
      motion: theme.motion,
      direction: 'forward',
      rtl: options.rtl ?? false,
      reducedMotion: options.reducedMotion ?? false,
    });

    const fragments = compileSlideFragments(slide, theme.motion);
    const tracks = collectSlideTracks(slide, fragments, theme);

    const maxTrackEndMs = tracks.reduce((mx, t) => Math.max(mx, t.endMs), 0);
    const maxFragmentEndMs = fragments.steps.reduce((mx, s) => Math.max(mx, s.endTimeMs), 0);
    const sceneDurationMs = slide.scene?.durationMs ?? 0;
    const explicitSlideDurationMs = slide.animation?.durationMs ?? 0;

    const computedMax = Math.max(
      explicitSlideDurationMs,
      sceneDurationMs,
      maxTrackEndMs,
      maxFragmentEndMs,
      transition.durationMs,
    );
    const durationMs =
      computedMax > 0 ? computedMax : Math.max(transition.durationMs, defaultSlideDurationMs);

    const sceneEntry: CompiledSceneTimelineEntry | undefined = slide.scene
      ? {
          sceneId: slide.scene.sceneId,
          engine: slide.scene.engine,
          compositionId: slide.scene.compositionId ?? slide.scene.sceneId,
          startMs: 0,
          endMs: Math.min(durationMs, slide.scene.durationMs > 0 ? slide.scene.durationMs : durationMs),
          durationMs: slide.scene.durationMs > 0 ? slide.scene.durationMs : durationMs,
          fps: slide.scene.fps,
          stageWidth: slide.scene.stageWidth,
          stageHeight: slide.scene.stageHeight,
        }
      : undefined;

    const globalStartMs = globalCursorMs;
    const globalEndMs = globalStartMs + durationMs;
    globalCursorMs = globalEndMs;

    compiledSlides.push({
      slideIndex: idx,
      slideId: slide.id,
      name: slide.name ?? '',
      globalStartMs,
      globalEndMs,
      durationMs,
      transition,
      fragments,
      tracks,
      ...(sceneEntry ? { scene: sceneEntry } : {}),
      reducedMotionStrategy: slide.animation?.reducedMotion ?? theme.motion.reducedMotion,
    });
  });

  return {
    presentationId: doc.id,
    title: doc.title,
    totalDurationMs: globalCursorMs,
    stage: { width: doc.stage.width, height: doc.stage.height },
    motion: theme.motion,
    slides: compiledSlides,
  };
}

// ─── Property Interpolation for Deterministic CSS/Fallback Seeking ────────────

const SIMPLE_FUNC_NUMBER_RE = /^([a-zA-Z0-9_-]+)\(([+-]?\d*\.?\d+)([a-z%]*)\)$/;
const CLIP_INSET_RE =
  /^inset\(\s*([+-]?\d*\.?\d+)(%|px)?\s+([+-]?\d*\.?\d+)(%|px)?\s+([+-]?\d*\.?\d+)(%|px)?\s+([+-]?\d*\.?\d+)(%|px)?\s*\)$/i;

function interpolateCssValue(
  a: string | number,
  b: string | number,
  t: number,
): string | number {
  if (typeof a === 'number' && typeof b === 'number') {
    return round4(a + (b - a) * t);
  }
  const sa = String(a).trim();
  const sb = String(b).trim();
  if (sa === sb) return b;

  const na = Number(sa);
  const nb = Number(sb);
  if (sa !== '' && sb !== '' && Number.isFinite(na) && Number.isFinite(nb)) {
    return round4(na + (nb - na) * t);
  }

  const fa = SIMPLE_FUNC_NUMBER_RE.exec(sa);
  const fb = SIMPLE_FUNC_NUMBER_RE.exec(sb);
  if (fa && fb && fa[1] === fb[1] && fa[3] === fb[3]) {
    const val = round4(Number(fa[2]) + (Number(fb[2]) - Number(fa[2])) * t);
    return `${fa[1]}(${val}${fa[3]})`;
  }

  const ca = CLIP_INSET_RE.exec(sa);
  const cb = CLIP_INSET_RE.exec(sb);
  if (ca && cb) {
    const parts: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      const v1 = Number(ca[1 + i * 2]);
      const v2 = Number(cb[1 + i * 2]);
      const unit = cb[2 + i * 2] || ca[2 + i * 2] || '%';
      parts.push(`${round4(v1 + (v2 - v1) * t)}${unit}`);
    }
    return `inset(${parts.join(' ')})`;
  }

  return t < 0.5 ? a : b;
}

function stopToStyleMap(stop: KeyframeStop, reducedFadeOnly: boolean): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const p of stop.properties) {
    const k = p.prop;
    if (
      reducedFadeOnly &&
      (k === 'transform' || k === 'clipPath' || k === 'clip-path' || k === 'filter')
    ) {
      continue;
    }
    out[k] = p.value;
  }
  if (reducedFadeOnly && out.opacity === undefined) {
    out.opacity = stop.offset >= 1 ? 1 : 0;
  }
  return out;
}

function interpolateStops(
  stops: readonly KeyframeStop[],
  easedProgress: number,
  reducedFadeOnly: boolean,
): Record<string, string | number> {
  if (stops.length === 0) return {};
  if (stops.length === 1 || easedProgress <= stops[0].offset) {
    return stopToStyleMap(stops[0], reducedFadeOnly);
  }
  const last = stops[stops.length - 1];
  if (easedProgress >= last.offset) {
    return stopToStyleMap(last, reducedFadeOnly);
  }

  for (let i = 0; i < stops.length - 1; i += 1) {
    const s0 = stops[i];
    const s1 = stops[i + 1];
    if (easedProgress >= s0.offset && easedProgress <= s1.offset) {
      const span = s1.offset - s0.offset;
      const localT = span > 0 ? clamp01((easedProgress - s0.offset) / span) : 1;
      const map0 = stopToStyleMap(s0, reducedFadeOnly);
      const map1 = stopToStyleMap(s1, reducedFadeOnly);
      const out: Record<string, string | number> = {};
      const keys = new Set([...Object.keys(map0), ...Object.keys(map1)]);
      for (const key of keys) {
        if (key in map0 && key in map1) {
          out[key] = interpolateCssValue(map0[key], map1[key], localT);
        } else if (key in map1) {
          out[key] = map1[key];
        } else {
          out[key] = map0[key];
        }
      }
      return out;
    }
  }
  return stopToStyleMap(last, reducedFadeOnly);
}

// ─── Stateless Evaluators ─────────────────────────────────────────────────────

export interface TrackEvaluationOptions {
  reducedMotion?: boolean;
  strategy?: 'instant' | 'fade-only' | 'static';
}

/**
 * Pure, stateless evaluation of one `CompiledAnimationTrack` at arbitrary `slideTimeMs`.
 * Guarantees zero drift across arbitrary forward/backward seeks.
 */
export function evaluateTrackAt(
  track: CompiledAnimationTrack,
  slideTimeMs: number,
  options: TrackEvaluationOptions = {},
): EvaluatedTrackState {
  const t = Number.isFinite(slideTimeMs) ? Math.max(0, slideTimeMs) : 0;
  const reduced = options.reducedMotion ?? false;
  const strategy = options.strategy ?? 'fade-only';

  if (reduced && (strategy === 'static' || strategy === 'instant')) {
    const finalStop = track.stops[track.stops.length - 1];
    return {
      trackId: track.id,
      targetId: track.targetId,
      phase: track.phase,
      started: t >= track.effectiveStartMs,
      active: false,
      completed: t >= track.effectiveStartMs,
      rawProgress: t >= track.effectiveStartMs ? 1 : 0,
      easedProgress: t >= track.effectiveStartMs ? 1 : 0,
      styles:
        t < track.effectiveStartMs && (track.fillMode === 'none' || track.fillMode === 'forwards')
          ? {}
          : stopToStyleMap(finalStop, false),
    };
  }

  const effectiveDur = reduced && strategy === 'fade-only' ? Math.min(track.durationMs, 160) : track.durationMs;
  const totalRunMs = effectiveDur * track.iterations;
  const effectiveEnd = track.effectiveStartMs + totalRunMs;

  if (t < track.effectiveStartMs) {
    const appliesBackward = track.fillMode === 'backwards' || track.fillMode === 'both';
    return {
      trackId: track.id,
      targetId: track.targetId,
      phase: track.phase,
      started: false,
      active: false,
      completed: false,
      rawProgress: 0,
      easedProgress: 0,
      styles: appliesBackward ? stopToStyleMap(track.stops[0], reduced && strategy === 'fade-only') : {},
    };
  }

  if (effectiveDur <= 0 || t >= effectiveEnd) {
    const appliesForward = track.fillMode === 'forwards' || track.fillMode === 'both';
    return {
      trackId: track.id,
      targetId: track.targetId,
      phase: track.phase,
      started: true,
      active: false,
      completed: true,
      rawProgress: 1,
      easedProgress: 1,
      styles: appliesForward
        ? stopToStyleMap(track.stops[track.stops.length - 1], reduced && strategy === 'fade-only')
        : {},
    };
  }

  const elapsed = t - track.effectiveStartMs;
  const iterElapsed = elapsed % effectiveDur;
  const rawProgress = clamp01(iterElapsed / effectiveDur);
  const easedProgress = evaluateEasing(track.easing, rawProgress);

  return {
    trackId: track.id,
    targetId: track.targetId,
    phase: track.phase,
    started: true,
    active: true,
    completed: false,
    rawProgress,
    easedProgress,
    styles: interpolateStops(track.stops, easedProgress, reduced && strategy === 'fade-only'),
  };
}

export interface EvaluateSlideOptions {
  reducedMotion?: boolean;
  activeFragmentStep?: number;
}

export function evaluateSlideAt(
  slideTimeline: CompiledSlideTimeline,
  slideTimeMs: number,
  options: EvaluateSlideOptions = {},
): SlideTimelineFrame {
  const localTime = Number.isFinite(slideTimeMs)
    ? clamp(slideTimeMs, 0, slideTimeline.durationMs)
    : 0;
  const reduced = options.reducedMotion ?? false;

  const transDur = slideTimeline.transition.durationMs;
  const transitionProgress =
    transDur <= 0 ? 1 : clamp01(localTime / transDur);
  const inTransition = transDur > 0 && localTime < transDur;
  const transitionStyles = slideTimeline.transition.evaluateAt(
    evaluateEasing(slideTimeline.transition.easing, transitionProgress),
  );

  const fragmentState =
    options.activeFragmentStep !== undefined
      ? evaluateFragmentStep(slideTimeline.fragments, options.activeFragmentStep)
      : evaluateFragmentsAtTime(slideTimeline.fragments, localTime);

  const sceneState = slideTimeline.scene
    ? (() => {
        const sc = slideTimeline.scene;
        const active = localTime >= sc.startMs && localTime <= sc.endMs;
        const scLocal = clamp(localTime - sc.startMs, 0, sc.durationMs);
        const frame = Math.floor((scLocal / 1000) * sc.fps);
        const progress = sc.durationMs > 0 ? clamp01(scLocal / sc.durationMs) : 1;
        return {
          sceneId: sc.sceneId,
          compositionId: sc.compositionId,
          active,
          localTimeMs: scLocal,
          frame,
          progress,
        };
      })()
    : null;

  const trackStates: EvaluatedTrackState[] = [];
  const targetStyles: Record<string, Record<string, string | number>> = {};

  for (const track of slideTimeline.tracks) {
    const isElementHiddenByFragment = fragmentState.hiddenElementIds.has(track.targetId);
    if (isElementHiddenByFragment) {
      targetStyles[track.targetId] = { opacity: 0, visibility: 'hidden' };
      continue;
    }

    const st = evaluateTrackAt(track, localTime, {
      reducedMotion: reduced,
      strategy: slideTimeline.reducedMotionStrategy,
    });
    trackStates.push(st);
    if (Object.keys(st.styles).length > 0) {
      targetStyles[track.targetId] = {
        ...(targetStyles[track.targetId] ?? {}),
        ...st.styles,
      };
    }
  }

  for (const hiddenId of fragmentState.hiddenElementIds) {
    if (!targetStyles[hiddenId]) {
      targetStyles[hiddenId] = { opacity: 0, visibility: 'hidden' };
    }
  }

  return {
    slideIndex: slideTimeline.slideIndex,
    slideId: slideTimeline.slideId,
    slideTimeMs: localTime,
    durationMs: slideTimeline.durationMs,
    inTransition,
    transitionProgress,
    transitionStyles,
    fragmentState,
    sceneState,
    trackStates,
    targetStyles,
  };
}

export function resolveSlideGlobalStartMs(
  timeline: PresentationTimeline,
  slideIndex: number,
): number {
  if (timeline.slides.length === 0) return 0;
  const idx = clamp(Math.floor(slideIndex), 0, timeline.slides.length - 1);
  return timeline.slides[idx].globalStartMs;
}

export function globalTimeToSlidePosition(
  timeline: PresentationTimeline,
  globalTimeMs: number,
): { slideIndex: number; slideTimeMs: number; clampedGlobalTimeMs: number } {
  if (timeline.slides.length === 0) {
    return { slideIndex: 0, slideTimeMs: 0, clampedGlobalTimeMs: 0 };
  }
  const t = Number.isFinite(globalTimeMs)
    ? clamp(globalTimeMs, 0, timeline.totalDurationMs)
    : 0;

  for (let i = 0; i < timeline.slides.length; i += 1) {
    const s = timeline.slides[i];
    const isLast = i === timeline.slides.length - 1;
    if (t < s.globalEndMs || isLast) {
      return {
        slideIndex: i,
        slideTimeMs: clamp(t - s.globalStartMs, 0, s.durationMs),
        clampedGlobalTimeMs: t,
      };
    }
  }

  const last = timeline.slides[timeline.slides.length - 1];
  return {
    slideIndex: last.slideIndex,
    slideTimeMs: last.durationMs,
    clampedGlobalTimeMs: timeline.totalDurationMs,
  };
}

export function evaluateTimelineAt(
  timeline: PresentationTimeline,
  globalTimeMs: number,
  options: { reducedMotion?: boolean } = {},
): PresentationTimelineFrame {
  if (timeline.slides.length === 0) {
    return {
      globalTimeMs: 0,
      totalDurationMs: 0,
      globalProgress: 1,
      slideFrame: null,
    };
  }
  const pos = globalTimeToSlidePosition(timeline, globalTimeMs);
  const slideTimeline = timeline.slides[pos.slideIndex];
  const slideFrame = evaluateSlideAt(slideTimeline, pos.slideTimeMs, options);
  const globalProgress =
    timeline.totalDurationMs > 0
      ? clamp01(pos.clampedGlobalTimeMs / timeline.totalDurationMs)
      : 1;

  return {
    globalTimeMs: pos.clampedGlobalTimeMs,
    totalDurationMs: timeline.totalDurationMs,
    globalProgress,
    slideFrame,
  };
}
