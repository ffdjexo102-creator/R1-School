// ─── R1 Presentation Studio 4.0: Professional Slide Transition Registry ───────
// Curated, deterministic transition registry aligned with Theme Compiler
// motion tokens (`CompiledMotionSpec`) and IR v4 `TransitionSpecV4`.
// Supports the 6 core professional transitions: fade, dissolve, slide, reveal,
// wipe, and zoom (with safe mapping from legacy v3 transitions and accessible
// reduced-motion strategies).

import type { SlideV4, TransitionSpecV4 } from './ir';
import type { CompiledMotionSpec } from './theme-stage';

// ─── Core Types & Professional Vocabulary ─────────────────────────────────────

export const PROFESSIONAL_TRANSITION_IDS = [
  'fade',
  'dissolve',
  'slide',
  'reveal',
  'wipe',
  'zoom',
] as const;

export type ProfessionalTransitionId = (typeof PROFESSIONAL_TRANSITION_IDS)[number];
export type ResolvedTransitionId = ProfessionalTransitionId | 'none';
export type TransitionDirection = 'forward' | 'backward';

export interface TransitionFrameStyle {
  opacity: number;
  transform?: string;
  clipPath?: string;
  filter?: string;
}

export interface TransitionResolveContext {
  direction?: TransitionDirection;
  rtl?: boolean;
  durationMs: number;
  easing: string;
}

export interface TransitionDefinition {
  readonly id: ProfessionalTransitionId;
  readonly label: string;
  readonly description: string;
  buildKeyframes: (ctx: TransitionResolveContext) => {
    incomingKeyframes: Keyframe[];
    outgoingKeyframes: Keyframe[];
  };
  evaluateAt: (
    progress: number,
    ctx: TransitionResolveContext,
  ) => {
    incoming: TransitionFrameStyle;
    outgoing: TransitionFrameStyle;
  };
}

export interface CompiledTransitionPlan {
  readonly id: ResolvedTransitionId;
  readonly sourceKind: string;
  readonly durationMs: number;
  readonly easing: string;
  readonly reducedMotionApplied: boolean;
  readonly direction: TransitionDirection;
  readonly rtl: boolean;
  readonly incomingKeyframes: Keyframe[];
  readonly outgoingKeyframes: Keyframe[];
  readonly options: KeyframeAnimationOptions;
  evaluateAt: (progress: number) => {
    incoming: TransitionFrameStyle;
    outgoing: TransitionFrameStyle;
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.max(0, Math.min(1, n));
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function resolveAxisSign(direction: TransitionDirection, rtl: boolean): 1 | -1 {
  const base = direction === 'forward' ? 1 : -1;
  return rtl ? (-base as 1 | -1) : base;
}

function normalizeLegacyDurationMs(
  slide: Pick<SlideV4, 'transition' | 'transitionDuration' | 'transitionSpec'>,
  motion: CompiledMotionSpec,
): number {
  if (slide.transitionSpec?.durationMs !== undefined) {
    return Math.max(0, Math.min(10_000, Math.round(slide.transitionSpec.durationMs)));
  }
  if (slide.transitionDuration !== undefined && Number.isFinite(slide.transitionDuration)) {
    return Math.max(0, Math.min(10_000, Math.round(slide.transitionDuration * 1000)));
  }
  return motion.durationsMs.transition;
}

function isSimpleFadeFallback(kind: string): kind is ProfessionalTransitionId {
  return (PROFESSIONAL_TRANSITION_IDS as readonly string[]).includes(kind);
}

// ─── Legacy Transition Mapping ────────────────────────────────────────────────

const LEGACY_TO_PROFESSIONAL_MAP: Record<string, ResolvedTransitionId> = {
  none: 'none',
  cut: 'none',

  fade: 'fade',
  drape: 'fade',
  random: 'fade',

  dissolve: 'dissolve',
  ripple: 'dissolve',
  wind: 'dissolve',
  fracture: 'dissolve',
  honeycomb: 'dissolve',
  shred: 'dissolve',
  flash: 'dissolve',
  glitter: 'dissolve',
  randomBar: 'dissolve',
  shape: 'dissolve',
  box: 'dissolve',

  slide: 'slide',
  'slide-rtl': 'slide',
  push: 'slide',
  'push-rtl': 'slide',
  cover: 'slide',
  gallery: 'slide',
  switch: 'slide',
  pan: 'slide',
  ferris: 'slide',
  conveyor: 'slide',
  airplane: 'slide',

  reveal: 'reveal',
  uncover: 'reveal',
  split: 'reveal',
  doors: 'reveal',
  window: 'reveal',
  curtains: 'reveal',

  wipe: 'wipe',
  'wipe-rtl': 'wipe',
  blinds: 'wipe',
  clock: 'wipe',
  checker: 'wipe',
  comb: 'wipe',
  peelOff: 'wipe',
  pageCurlDouble: 'wipe',

  zoom: 'zoom',
  morph: 'zoom',
  rotate: 'zoom',
  orbit: 'zoom',
  flythrough: 'zoom',
  flip: 'zoom',
  cube: 'zoom',
  fallOver: 'zoom',
  prestige: 'zoom',
  crush: 'zoom',
  origami: 'zoom',
  vortex: 'zoom',
};

/**
 * Resolve any IR v4 / legacy v3 transition kind into one of the 6 curated
 * professional transitions (or `'none'`). Unrecognized kinds fall back cleanly.
 */
export function resolveProfessionalTransitionId(
  kind: string | undefined,
  fallback: ProfessionalTransitionId = 'fade',
): ResolvedTransitionId {
  const normalized = (kind ?? 'fade').trim();
  if (!normalized) return fallback;
  if (normalized in LEGACY_TO_PROFESSIONAL_MAP) {
    return LEGACY_TO_PROFESSIONAL_MAP[normalized];
  }
  const lower = normalized.toLowerCase();
  if (lower in LEGACY_TO_PROFESSIONAL_MAP) {
    return LEGACY_TO_PROFESSIONAL_MAP[lower];
  }
  return isSimpleFadeFallback(fallback) ? fallback : 'fade';
}

// ─── Built-in Professional Transition Definitions ─────────────────────────────

const BUILTIN_TRANSITIONS: TransitionDefinition[] = [
  {
    id: 'fade',
    label: 'Fade',
    description: 'Clean opacity crossfade suited to editorial and executive decks.',
    buildKeyframes: () => ({
      incomingKeyframes: [{ opacity: 0 }, { opacity: 1 }],
      outgoingKeyframes: [{ opacity: 1 }, { opacity: 0 }],
    }),
    evaluateAt: (p) => {
      const t = clamp01(p);
      return {
        incoming: { opacity: round3(t) },
        outgoing: { opacity: round3(1 - t) },
      };
    },
  },
  {
    id: 'dissolve',
    label: 'Dissolve',
    description: 'Soft cross-dissolve with subtle optical focus settle.',
    buildKeyframes: () => ({
      incomingKeyframes: [
        { opacity: 0, filter: 'blur(2px)' },
        { opacity: 1, filter: 'blur(0px)' },
      ],
      outgoingKeyframes: [
        { opacity: 1, filter: 'blur(0px)' },
        { opacity: 0, filter: 'blur(2px)' },
      ],
    }),
    evaluateAt: (p) => {
      const t = clamp01(p);
      const inBlur = round3((1 - t) * 2);
      const outBlur = round3(t * 2);
      return {
        incoming: {
          opacity: round3(t),
          filter: inBlur <= 0.01 ? 'none' : `blur(${inBlur}px)`,
        },
        outgoing: {
          opacity: round3(1 - t),
          filter: outBlur <= 0.01 ? 'none' : `blur(${outBlur}px)`,
        },
      };
    },
  },
  {
    id: 'slide',
    label: 'Slide',
    description: 'Restrained directional horizontal glide honoring forward/backward and RTL.',
    buildKeyframes: ({ direction = 'forward', rtl = false }) => {
      const sign = resolveAxisSign(direction, rtl);
      return {
        incomingKeyframes: [
          { opacity: 0, transform: `translateX(${48 * sign}px)` },
          { opacity: 1, transform: 'translateX(0px)' },
        ],
        outgoingKeyframes: [
          { opacity: 1, transform: 'translateX(0px)' },
          { opacity: 0, transform: `translateX(${-48 * sign}px)` },
        ],
      };
    },
    evaluateAt: (p, { direction = 'forward', rtl = false }) => {
      const t = clamp01(p);
      const sign = resolveAxisSign(direction, rtl);
      const inX = round3(48 * sign * (1 - t));
      const outX = round3(-48 * sign * t);
      return {
        incoming: {
          opacity: round3(t),
          transform: `translateX(${inX}px)`,
        },
        outgoing: {
          opacity: round3(1 - t),
          transform: `translateX(${outX}px)`,
        },
      };
    },
  },
  {
    id: 'reveal',
    label: 'Reveal',
    description: 'Clean shutter-style clip reveal keeping underlying geometry anchored.',
    buildKeyframes: ({ direction = 'forward', rtl = false }) => {
      const fromRight = resolveAxisSign(direction, rtl) > 0;
      const startClip = fromRight ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)';
      return {
        incomingKeyframes: [
          { opacity: 0.92, clipPath: startClip },
          { opacity: 1, clipPath: 'inset(0 0% 0 0%)' },
        ],
        outgoingKeyframes: [{ opacity: 1 }, { opacity: 0 }],
      };
    },
    evaluateAt: (p, { direction = 'forward', rtl = false }) => {
      const t = clamp01(p);
      const remain = round3((1 - t) * 100);
      const fromRight = resolveAxisSign(direction, rtl) > 0;
      return {
        incoming: {
          opacity: round3(0.92 + 0.08 * t),
          clipPath: fromRight ? `inset(0 ${remain}% 0 0)` : `inset(0 0 0 ${remain}%)`,
        },
        outgoing: {
          opacity: round3(1 - t),
        },
      };
    },
  },
  {
    id: 'wipe',
    label: 'Wipe',
    description: 'Crisp edge-to-edge architectural wipe without element shift.',
    buildKeyframes: ({ direction = 'forward', rtl = false }) => {
      const fromRight = resolveAxisSign(direction, rtl) > 0;
      const startClip = fromRight ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)';
      return {
        incomingKeyframes: [
          { opacity: 1, clipPath: startClip },
          { opacity: 1, clipPath: 'inset(0 0 0 0)' },
        ],
        outgoingKeyframes: [{ opacity: 1 }, { opacity: 0.25 }],
      };
    },
    evaluateAt: (p, { direction = 'forward', rtl = false }) => {
      const t = clamp01(p);
      const remain = round3((1 - t) * 100);
      const fromRight = resolveAxisSign(direction, rtl) > 0;
      return {
        incoming: {
          opacity: 1,
          clipPath: fromRight ? `inset(0 ${remain}% 0 0)` : `inset(0 0 0 ${remain}%)`,
        },
        outgoing: {
          opacity: round3(1 - 0.75 * t),
        },
      };
    },
  },
  {
    id: 'zoom',
    label: 'Zoom',
    description: 'Subtle keynote scale focus from 0.95 to 1.00 with crossfade.',
    buildKeyframes: ({ direction = 'forward' }) => {
      const startScale = direction === 'forward' ? 0.95 : 1.04;
      const outScale = direction === 'forward' ? 1.03 : 0.96;
      return {
        incomingKeyframes: [
          { opacity: 0, transform: `scale(${startScale})` },
          { opacity: 1, transform: 'scale(1)' },
        ],
        outgoingKeyframes: [
          { opacity: 1, transform: 'scale(1)' },
          { opacity: 0, transform: `scale(${outScale})` },
        ],
      };
    },
    evaluateAt: (p, { direction = 'forward' }) => {
      const t = clamp01(p);
      const startScale = direction === 'forward' ? 0.95 : 1.04;
      const outScale = direction === 'forward' ? 1.03 : 0.96;
      const inScale = round3(startScale + (1 - startScale) * t);
      const exitScale = round3(1 + (outScale - 1) * t);
      return {
        incoming: {
          opacity: round3(t),
          transform: `scale(${inScale})`,
        },
        outgoing: {
          opacity: round3(1 - t),
          transform: `scale(${exitScale})`,
        },
      };
    },
  },
];

// ─── Registry Implementation ──────────────────────────────────────────────────

export interface ResolveTransitionOptions {
  motion: CompiledMotionSpec;
  direction?: TransitionDirection;
  rtl?: boolean;
  reducedMotion?: boolean;
}

export class TransitionRegistry {
  private readonly definitions = new Map<ProfessionalTransitionId, TransitionDefinition>();

  constructor(initial: readonly TransitionDefinition[] = BUILTIN_TRANSITIONS) {
    for (const def of initial) {
      this.definitions.set(def.id, def);
    }
  }

  register(def: TransitionDefinition): void {
    this.definitions.set(def.id, def);
  }

  has(id: string): id is ProfessionalTransitionId {
    return this.definitions.has(id as ProfessionalTransitionId);
  }

  get(id: ProfessionalTransitionId): TransitionDefinition | undefined {
    return this.definitions.get(id);
  }

  listIds(): ProfessionalTransitionId[] {
    return Array.from(this.definitions.keys());
  }

  resolve(
    slide: Pick<
      SlideV4,
      'transition' | 'transitionDuration' | 'transitionEasing' | 'transitionSpec'
    >,
    opts: ResolveTransitionOptions,
  ): CompiledTransitionPlan {
    const direction = opts.direction ?? 'forward';
    const rtl = opts.rtl ?? false;
    const rawKind = slide.transitionSpec?.kind ?? slide.transition ?? opts.motion.transitions.defaultKind;
    const fallbackKind = resolveProfessionalTransitionId(
      slide.transitionSpec?.fallbackTransitionKind ?? opts.motion.transitions.fallbackTransitionKind,
      'fade',
    );
    const resolvedFallback: ProfessionalTransitionId =
      fallbackKind === 'none' ? 'fade' : fallbackKind;

    const resolvedId = resolveProfessionalTransitionId(rawKind, resolvedFallback);
    const rawDurationMs = normalizeLegacyDurationMs(slide, opts.motion);
    const easing =
      slide.transitionSpec?.easing ?? slide.transitionEasing ?? opts.motion.easings.standard;
    const reduced = opts.reducedMotion ?? false;
    const reducedPolicy = opts.motion.reducedMotion;

    if (resolvedId === 'none' || rawDurationMs <= 0) {
      return {
        id: 'none',
        sourceKind: rawKind,
        durationMs: 0,
        easing,
        reducedMotionApplied: reduced,
        direction,
        rtl,
        incomingKeyframes: [{ opacity: 1 }, { opacity: 1 }],
        outgoingKeyframes: [{ opacity: 1 }, { opacity: 0 }],
        options: { duration: 0, fill: 'both', easing },
        evaluateAt: (p) => ({
          incoming: { opacity: clamp01(p) >= 0 ? 1 : 0 },
          outgoing: { opacity: 0 },
        }),
      };
    }

    if (reduced) {
      if (reducedPolicy === 'static' || reducedPolicy === 'instant') {
        return {
          id: resolvedId,
          sourceKind: rawKind,
          durationMs: 0,
          easing: 'linear',
          reducedMotionApplied: true,
          direction,
          rtl,
          incomingKeyframes: [{ opacity: 1 }, { opacity: 1 }],
          outgoingKeyframes: [{ opacity: 0 }, { opacity: 0 }],
          options: { duration: 0, fill: 'both', easing: 'linear' },
          evaluateAt: () => ({
            incoming: { opacity: 1 },
            outgoing: { opacity: 0 },
          }),
        };
      }

      // 'fade-only': calm opacity fade capped at 150ms without translation/scale/clip/blur
      const fadeDef = this.definitions.get('fade') ?? BUILTIN_TRANSITIONS[0];
      const clampedDuration = Math.min(150, rawDurationMs);
      const ctx: TransitionResolveContext = {
        direction,
        rtl,
        durationMs: clampedDuration,
        easing: 'ease-out',
      };
      const frames = fadeDef.buildKeyframes(ctx);
      return {
        id: 'fade',
        sourceKind: rawKind,
        durationMs: clampedDuration,
        easing: 'ease-out',
        reducedMotionApplied: true,
        direction,
        rtl,
        incomingKeyframes: frames.incomingKeyframes,
        outgoingKeyframes: frames.outgoingKeyframes,
        options: { duration: clampedDuration, fill: 'both', easing: 'ease-out' },
        evaluateAt: (p) => fadeDef.evaluateAt(p, ctx),
      };
    }

    const def =
      this.definitions.get(resolvedId) ??
      this.definitions.get(resolvedFallback) ??
      BUILTIN_TRANSITIONS[0];
    const ctx: TransitionResolveContext = {
      direction,
      rtl,
      durationMs: rawDurationMs,
      easing,
    };
    const { incomingKeyframes, outgoingKeyframes } = def.buildKeyframes(ctx);

    return {
      id: def.id,
      sourceKind: rawKind,
      durationMs: rawDurationMs,
      easing,
      reducedMotionApplied: false,
      direction,
      rtl,
      incomingKeyframes,
      outgoingKeyframes,
      options: { duration: rawDurationMs, fill: 'both', easing },
      evaluateAt: (p) => def.evaluateAt(p, ctx),
    };
  }
}

export const defaultTransitionRegistry = new TransitionRegistry();

export function resolveSlideTransition(
  slide: Pick<
    SlideV4,
    'transition' | 'transitionDuration' | 'transitionEasing' | 'transitionSpec'
  >,
  opts: ResolveTransitionOptions,
): CompiledTransitionPlan {
  return defaultTransitionRegistry.resolve(slide, opts);
}

export function transitionSpecToPlan(
  spec: TransitionSpecV4,
  opts: ResolveTransitionOptions,
): CompiledTransitionPlan {
  return defaultTransitionRegistry.resolve(
    {
      transition: spec.kind,
      transitionSpec: spec,
    },
    opts,
  );
}
