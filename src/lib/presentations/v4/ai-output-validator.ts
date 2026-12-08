// ─── R1 Presentation Studio 4.0: AI Output Validation & Safe Recovery ────────
// Dedicated validation boundary between LLM/AI motion plans and trusted Studio
// 4.0 compilation/execution. Enforces schema correctness, ID uniqueness,
// valid slide/element refs, CSS/WAAPI keyframe hygiene, finite timing bounds,
// conflict-free intervals, fragment ordering, approved transitions, theme
// reduced-motion compliance, and zero-script / zero-network security.

import { z } from 'zod';
import { ANIMATION_STARTS, stableId } from '../schema';
import {
  KeyframeStopSchema,
  KeyframeTrackSchema,
  type KeyframeStop,
  type KeyframeTrack,
  type PresentationIRv4,
} from './ir';
import type { CompiledThemeSystem } from './theme-stage';
import {
  PROFESSIONAL_TRANSITION_IDS,
  resolveProfessionalTransitionId,
  type ProfessionalTransitionId,
} from './transition-registry';

// ─── AI Motion Plan Schema & Limits ───────────────────────────────────────────

export const AI_ANIMATION_KINDS = ['entrance', 'emphasis', 'exit'] as const;
export const AI_TIMING_MODES = ['sequential', 'parallel', 'staggered'] as const;
export const AI_ENTRANCE_PRESETS = [
  'fade',
  'slide-up',
  'slide-left',
  'slide-right',
  'zoom',
  'wipe',
  'reveal',
] as const;
export const AI_EMPHASIS_PRESETS = ['pulse', 'highlight', 'subtle-lift'] as const;
export const AI_EXIT_PRESETS = ['fade-out', 'slide-down', 'zoom-out', 'wipe-out'] as const;

export const AI_MOTION_LIMITS = {
  maxTracksPerSlide: 40,
  maxTracksPerTarget: 4,
  maxDirectivesPerSlide: 30,
  maxFragmentsPerSlide: 24,
  maxSlideDurationMs: 30_000,
  maxTrackDurationMs: 3_000,
  maxDelayMs: 15_000,
  maxStaggerMs: 600,
  maxIterations: 3,
  maxRotationDeg: 15,
  maxBlurPx: 4,
  minScale: 0.7,
  maxScale: 1.25,
} as const;

export const AiAnimationDirectiveSchema = z
  .object({
    id: stableId,
    kind: z.enum(AI_ANIMATION_KINDS),
    targetIds: z.array(stableId).min(1).max(30),
    preset: z.string().trim().min(1).max(60),
    mode: z.enum(AI_TIMING_MODES).default('staggered'),
    startMs: z.number().finite().min(0).max(AI_MOTION_LIMITS.maxSlideDurationMs).optional(),
    delayMs: z.number().finite().min(0).max(AI_MOTION_LIMITS.maxDelayMs).optional(),
    durationMs: z.number().finite().min(0).max(10_000).optional(),
    staggerMs: z.number().finite().min(0).max(AI_MOTION_LIMITS.maxStaggerMs).optional(),
    easing: z.string().trim().min(1).max(80).optional(),
    iterations: z.number().int().min(1).max(100).optional(),
    fillMode: z.enum(['none', 'forwards', 'backwards', 'both']).optional(),
    fragmentId: stableId.optional(),
    stops: z.array(KeyframeStopSchema).min(1).max(16).optional(),
    rationale: z.string().trim().max(240).optional(),
  })
  .strict();
export type AiAnimationDirective = z.infer<typeof AiAnimationDirectiveSchema>;

export const AiFragmentDirectiveSchema = z
  .object({
    id: stableId,
    index: z.number().int().min(0).max(200),
    label: z.string().trim().max(160).optional(),
    timeMs: z.number().finite().min(0).max(3_600_000),
    trigger: z.enum([...ANIMATION_STARTS, 'auto']).default('onClick'),
    targetElementIds: z.array(stableId).min(1).max(30),
    groupId: stableId.optional(),
  })
  .strict();
export type AiFragmentDirective = z.infer<typeof AiFragmentDirectiveSchema>;

export const AiTransitionDirectiveSchema = z
  .object({
    kind: z.string().trim().min(1).max(60),
    durationMs: z.number().finite().min(0).max(10_000).optional(),
    easing: z.string().trim().min(1).max(80).optional(),
    direction: z.enum(['forward', 'backward']).optional(),
    rtl: z.boolean().optional(),
    fallbackKind: z.enum(PROFESSIONAL_TRANSITION_IDS).optional(),
    rationale: z.string().trim().max(240).optional(),
  })
  .strict();
export type AiTransitionDirective = z.infer<typeof AiTransitionDirectiveSchema>;

export const AiSlideMotionPlanSchema = z
  .object({
    slideId: stableId,
    reducedMotion: z.enum(['instant', 'fade-only', 'static']).optional(),
    durationMs: z.number().finite().min(0).max(3_600_000).optional(),
    transition: AiTransitionDirectiveSchema.optional(),
    fragments: z.array(AiFragmentDirectiveSchema).max(100).default([]),
    animations: z.array(AiAnimationDirectiveSchema).max(100).default([]),
    tracks: z.array(KeyframeTrackSchema).max(200).optional().default([]),
  })
  .strict();
export type AiSlideMotionPlan = z.infer<typeof AiSlideMotionPlanSchema>;

export const AiMotionPlanSchema = z
  .object({
    planVersion: z.literal('4.0.0').default('4.0.0'),
    themeId: stableId.optional(),
    motionProfile: z.string().trim().max(80).optional(),
    reducedMotionRespect: z.boolean().default(true),
    slides: z.array(AiSlideMotionPlanSchema).max(200),
  })
  .strict();
export type AiMotionPlan = z.infer<typeof AiMotionPlanSchema>;

// ─── Structured Error & Result Types ──────────────────────────────────────────

export type AiValidationErrorCode =
  | 'schema_invalid'
  | 'duplicate_id'
  | 'unknown_slide_ref'
  | 'unknown_element_ref'
  | 'invalid_keyframe_property'
  | 'invalid_timing'
  | 'invalid_transition'
  | 'invalid_fragment_order'
  | 'theme_motion_violation'
  | 'complexity_exceeded'
  | 'unsafe_script_or_network';

export interface AiValidationIssue {
  readonly code: AiValidationErrorCode;
  readonly severity: 'error' | 'warning';
  readonly path: string;
  readonly message: string;
  readonly repairHint?: string;
}

export interface AiMotionValidationResult {
  readonly valid: boolean;
  readonly plan?: AiMotionPlan;
  readonly issues: readonly AiValidationIssue[];
  readonly summary: {
    readonly errors: number;
    readonly warnings: number;
    readonly slidesChecked: number;
  };
}

export interface AiMotionRecoveryResult {
  readonly recoveredPlan: AiMotionPlan;
  readonly validation: AiMotionValidationResult;
  readonly recoveryApplied: boolean;
  readonly appliedRepairs: readonly string[];
  readonly rejectedUnsafePayload: boolean;
}

// ─── Security & Keyframe Hygiene Inspectors ───────────────────────────────────

const UNSAFE_SCRIPT_OR_NETWORK_RE =
  /<\s*(?:script|iframe|object|embed|applet|svg|link|base|meta|form)\b|\bon[a-z0-9_-]+\s*=|(?:javascript|vbscript):|data:text\/html|eval\s*\(|new\s+Function\s*\(|Function\s*\(|expression\s*\(|@import\b|https?:\/\/|\/\/[a-z0-9.-]+|\bfetch\s*\(|\bXMLHttpRequest\b/i;

const SAFE_KEYFRAME_PROPS = new Set([
  'opacity',
  'transform',
  'clipPath',
  'clip-path',
  'filter',
  'visibility',
  'strokeDashoffset',
  'stroke-dashoffset',
]);

const GIMMICK_FILTER_OR_PROP_RE =
  /drop-shadow|hue-rotate|invert|neon|rainbow|conic-gradient/i;

const ROTATE_ARG_RE = /rotate(?:Z|X|Y)?\(\s*([+-]?\d*\.?\d+)\s*(deg|rad|turn)?\s*\)/gi;
const BLUR_ARG_RE = /blur\(\s*([+-]?\d*\.?\d+)\s*px\s*\)/gi;
const SCALE_ARG_RE = /scale(?:X|Y)?\(\s*([+-]?\d*\.?\d+)(?:\s*,\s*([+-]?\d*\.?\d+))?\s*\)/gi;

const PROFESSIONAL_OR_NONE_SET = new Set<string>([...PROFESSIONAL_TRANSITION_IDS, 'none']);

const VALID_PRESETS = new Set<string>([
  ...AI_ENTRANCE_PRESETS,
  ...AI_EMPHASIS_PRESETS,
  ...AI_EXIT_PRESETS,
]);

function scanUnsafeStrings(
  val: unknown,
  path: string,
  issues: AiValidationIssue[],
): void {
  if (typeof val === 'string') {
    if (UNSAFE_SCRIPT_OR_NETWORK_RE.test(val)) {
      issues.push({
        code: 'unsafe_script_or_network',
        severity: 'error',
        path,
        message: 'AI output contains forbidden script, event-handler, eval, or external URL syntax.',
        repairHint: 'Remove HTML/JS code and external http(s) references; emit declarative motion metadata only.',
      });
    }
    return;
  }
  if (Array.isArray(val)) {
    val.forEach((item, idx) => scanUnsafeStrings(item, `${path}[${idx}]`, issues));
    return;
  }
  if (val !== null && typeof val === 'object') {
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (UNSAFE_SCRIPT_OR_NETWORK_RE.test(k)) {
        issues.push({
          code: 'unsafe_script_or_network',
          severity: 'error',
          path: `${path}.${k}`,
          message: `Key "${k}" contains unsafe script or network syntax.`,
        });
      }
      scanUnsafeStrings(v, `${path}.${k}`, issues);
    }
  }
}

function inspectKeyframeStops(
  stops: readonly KeyframeStop[],
  path: string,
  issues: AiValidationIssue[],
): Set<string> {
  const animatedProps = new Set<string>();
  let prevOffset = -1;

  stops.forEach((stop, si) => {
    const sp = `${path}.stops[${si}]`;
    if (stop.offset < prevOffset) {
      issues.push({
        code: 'invalid_timing',
        severity: 'error',
        path: `${sp}.offset`,
        message: `Keyframe stop offset ${stop.offset} breaks monotonic order (${prevOffset}).`,
        repairHint: 'Sort stops cleanly with ascending offset in [0, 1].',
      });
    }
    prevOffset = stop.offset;

    stop.properties.forEach((p, pi) => {
      const pp = `${sp}.properties[${pi}]`;
      const normProp = p.prop === 'clip-path' ? 'clipPath' : p.prop;
      animatedProps.add(normProp);

      if (!SAFE_KEYFRAME_PROPS.has(p.prop) && !SAFE_KEYFRAME_PROPS.has(normProp)) {
        issues.push({
          code: 'invalid_keyframe_property',
          severity: 'error',
          path: pp,
          message: `Disallowed keyframe property "${p.prop}". Allowed: opacity, transform, clipPath, filter, visibility, strokeDashoffset.`,
          repairHint: 'Use compositor-safe properties (opacity, transform, clipPath) without neon or layout-thrashing effects.',
        });
      }

      const strVal = String(p.value);
      if (GIMMICK_FILTER_OR_PROP_RE.test(strVal)) {
        issues.push({
          code: 'invalid_keyframe_property',
          severity: 'error',
          path: pp,
          message: `Keyframe value "${strVal}" uses prohibited neon/rainbow effect.`,
          repairHint: 'Remove neon glow or hue-rotate filters.',
        });
      }

      if (normProp === 'transform') {
        ROTATE_ARG_RE.lastIndex = 0;
        let rotMatch: RegExpExecArray | null;
        while ((rotMatch = ROTATE_ARG_RE.exec(strVal)) !== null) {
          const rawNum = Number(rotMatch[1]);
          const unit = (rotMatch[2] ?? 'deg').toLowerCase();
          const deg =
            unit === 'rad'
              ? (rawNum * 180) / Math.PI
              : unit === 'turn'
                ? rawNum * 360
                : rawNum;
          if (Math.abs(deg) > AI_MOTION_LIMITS.maxRotationDeg) {
            issues.push({
              code: 'invalid_keyframe_property',
              severity: 'error',
              path: pp,
              message: `Rotation ${Math.round(deg * 10) / 10}deg exceeds +/-${AI_MOTION_LIMITS.maxRotationDeg}deg editorial motion ceiling.`,
              repairHint: `Keep rotation within +/-${AI_MOTION_LIMITS.maxRotationDeg}deg or remove spin.`,
            });
          }
        }

        SCALE_ARG_RE.lastIndex = 0;
        let scMatch: RegExpExecArray | null;
        while ((scMatch = SCALE_ARG_RE.exec(strVal)) !== null) {
          const nums = [Number(scMatch[1]), ...(scMatch[2] !== undefined ? [Number(scMatch[2])] : [])];
          for (const s of nums) {
            if (s < AI_MOTION_LIMITS.minScale || s > AI_MOTION_LIMITS.maxScale) {
              issues.push({
                code: 'invalid_keyframe_property',
                severity: 'error',
                path: pp,
                message: `Scale ${s} falls outside allowed editorial band [${AI_MOTION_LIMITS.minScale}, ${AI_MOTION_LIMITS.maxScale}].`,
                repairHint: 'Keep scale Subtle within [0.7, 1.25].',
              });
            }
          }
        }
      }

      if (normProp === 'filter') {
        BLUR_ARG_RE.lastIndex = 0;
        let blMatch: RegExpExecArray | null;
        while ((blMatch = BLUR_ARG_RE.exec(strVal)) !== null) {
          if (Number(blMatch[1]) > AI_MOTION_LIMITS.maxBlurPx) {
            issues.push({
              code: 'invalid_keyframe_property',
              severity: 'error',
              path: pp,
              message: `Blur ${blMatch[1]}px exceeds ${AI_MOTION_LIMITS.maxBlurPx}px limit.`,
              repairHint: `Clamp blur to <= ${AI_MOTION_LIMITS.maxBlurPx}px.`,
            });
          }
        }
      }
    });
  });

  return animatedProps;
}

function propsForPreset(preset: string, kind: AiAnimationDirective['kind']): Set<string> {
  if (kind === 'emphasis') {
    if (preset === 'highlight') return new Set(['opacity']);
    return new Set(['transform']);
  }
  if (preset === 'wipe' || preset === 'wipe-out' || preset === 'reveal') {
    return new Set(['opacity', 'clipPath']);
  }
  if (preset === 'fade' || preset === 'fade-out') {
    return new Set(['opacity']);
  }
  return new Set(['opacity', 'transform']);
}

function directiveIntervals(
  d: AiAnimationDirective,
  themeDurationMs: number,
  themeStaggerMs: number,
): Array<{ id: string; targetId: string; startMs: number; endMs: number; props: Set<string> }> {
  const baseStart = d.startMs ?? 0;
  const delay = d.delayMs ?? 0;
  const dur = d.durationMs ?? themeDurationMs;
  const iters = d.iterations ?? 1;
  const stagger = d.staggerMs ?? themeStaggerMs;
  const props =
    d.stops && d.stops.length > 0
      ? new Set(
          d.stops.flatMap((s) =>
            s.properties.map((p) => (p.prop === 'clip-path' ? 'clipPath' : p.prop)),
          ),
        )
      : propsForPreset(d.preset, d.kind);

  const out: Array<{ id: string; targetId: string; startMs: number; endMs: number; props: Set<string> }> = [];
  let cursor = baseStart + delay;
  d.targetIds.forEach((targetId, idx) => {
    const tStart =
      d.mode === 'parallel'
        ? baseStart + delay
        : d.mode === 'sequential'
          ? cursor
          : baseStart + delay + idx * stagger;
    const tEnd = tStart + dur * iters;
    cursor = tEnd;
    out.push({ id: `${d.id}__${targetId}`, targetId, startMs: tStart, endMs: tEnd, props });
  });
  return out;
}

// ─── Validator ────────────────────────────────────────────────────────────────

export interface ValidateAiMotionOptions {
  reducedMotion?: boolean;
  staticRequested?: boolean;
}

export function validateAiMotionPlan(
  rawPlan: unknown,
  doc: PresentationIRv4,
  theme: CompiledThemeSystem,
  options: ValidateAiMotionOptions = {},
): AiMotionValidationResult {
  const issues: AiValidationIssue[] = [];

  // 1. Security scan BEFORE schema coercion
  scanUnsafeStrings(rawPlan, '$', issues);

  // 2. Schema validation
  const parsed = AiMotionPlanSchema.safeParse(rawPlan);
  if (!parsed.success) {
    for (const issue of parsed.error.issues.slice(0, 10)) {
      issues.push({
        code: 'schema_invalid',
        severity: 'error',
        path: issue.path.join('.') || '$',
        message: issue.message,
        repairHint: 'Emit a strict AiMotionPlan JSON matching schema v4.0.0.',
      });
    }
    return buildResult(issues, undefined, 0);
  }

  const plan = parsed.data;
  const slideMap = new Map(doc.slides.map((s) => [s.id, s]));
  const seenSlideIds = new Set<string>();
  const themeMaxTrackMs = Math.min(
    AI_MOTION_LIMITS.maxTrackDurationMs,
    Math.max(1200, theme.motion.durationsMs.slow * 2),
  );
  const enforceStatic =
    Boolean(options.staticRequested) ||
    (Boolean(options.reducedMotion) && theme.motion.reducedMotion === 'static');

  plan.slides.forEach((slidePlan, si) => {
    const sp = `slides[${si}]`;

    if (seenSlideIds.has(slidePlan.slideId)) {
      issues.push({
        code: 'duplicate_id',
        severity: 'error',
        path: `${sp}.slideId`,
        message: `Duplicate motion plan for slideId "${slidePlan.slideId}".`,
      });
    }
    seenSlideIds.add(slidePlan.slideId);

    const irSlide = slideMap.get(slidePlan.slideId);
    if (!irSlide) {
      issues.push({
        code: 'unknown_slide_ref',
        severity: 'error',
        path: `${sp}.slideId`,
        message: `Motion plan references unknown slideId "${slidePlan.slideId}".`,
        repairHint: 'Only target existing slide IDs in PresentationIRv4.',
      });
      return;
    }

    const elementIds = new Set(irSlide.elements.filter((e) => !e.hidden).map((e) => e.id));
    const validTrackTargets = new Set<string>([irSlide.id, ...elementIds]);
    if (irSlide.scene) validTrackTargets.add(irSlide.scene.sceneId);

    if (
      slidePlan.durationMs !== undefined &&
      slidePlan.durationMs > AI_MOTION_LIMITS.maxSlideDurationMs
    ) {
      issues.push({
        code: 'complexity_exceeded',
        severity: 'error',
        path: `${sp}.durationMs`,
        message: `Slide duration ${slidePlan.durationMs}ms exceeds ${AI_MOTION_LIMITS.maxSlideDurationMs}ms limit.`,
      });
    }

    // 3. Transition checks
    if (slidePlan.transition) {
      const tr = slidePlan.transition;
      if (!PROFESSIONAL_OR_NONE_SET.has(tr.kind)) {
        issues.push({
          code: 'invalid_transition',
          severity: 'error',
          path: `${sp}.transition.kind`,
          message: `Unsupported transition "${tr.kind}". Allowed: ${[...PROFESSIONAL_TRANSITION_IDS, 'none'].join(', ')}.`,
          repairHint: `Map to a valid transition (fallback: "${tr.fallbackKind ?? theme.motion.transitions.fallbackTransitionKind}").`,
        });
      }
      if (tr.durationMs !== undefined && tr.durationMs > 2500) {
        issues.push({
          code: 'invalid_timing',
          severity: 'error',
          path: `${sp}.transition.durationMs`,
          message: `Transition duration ${tr.durationMs}ms exceeds 2500ms ceiling.`,
          repairHint: `Keep transitions <= ${Math.max(1200, theme.motion.durationsMs.transition * 2)}ms.`,
        });
      }
      if (enforceStatic && tr.kind !== 'none' && (tr.durationMs ?? theme.motion.durationsMs.transition) > 0) {
        issues.push({
          code: 'theme_motion_violation',
          severity: 'error',
          path: `${sp}.transition`,
          message: 'Static reduced-motion policy forbids non-zero slide transitions.',
          repairHint: 'Set transition kind="none" and durationMs=0.',
        });
      }
    }

    // 4. Fragment validation
    if (slidePlan.fragments.length > AI_MOTION_LIMITS.maxFragmentsPerSlide) {
      issues.push({
        code: 'complexity_exceeded',
        severity: 'error',
        path: `${sp}.fragments`,
        message: `Fragment count ${slidePlan.fragments.length} exceeds ${AI_MOTION_LIMITS.maxFragmentsPerSlide} limit.`,
      });
    }

    const fragIdSet = new Set<string>();
    const onClickTargetsSeen = new Map<string, string>();
    let prevFragTime = -1;

    slidePlan.fragments.forEach((frag, fi) => {
      const fp = `${sp}.fragments[${fi}]`;
      if (fragIdSet.has(frag.id)) {
        issues.push({
          code: 'duplicate_id',
          severity: 'error',
          path: `${fp}.id`,
          message: `Duplicate fragment ID "${frag.id}" on slide "${irSlide.id}".`,
        });
      }
      fragIdSet.add(frag.id);

      if (frag.index !== fi) {
        issues.push({
          code: 'invalid_fragment_order',
          severity: 'error',
          path: `${fp}.index`,
          message: `Fragment index ${frag.index} must be sequential (${fi}).`,
          repairHint: 'Renumber fragments 0..n-1 in ascending reveal order.',
        });
      }
      if (frag.timeMs < prevFragTime) {
        issues.push({
          code: 'invalid_fragment_order',
          severity: 'error',
          path: `${fp}.timeMs`,
          message: `Fragment timeMs (${frag.timeMs}) precedes previous fragment (${prevFragTime}).`,
          repairHint: 'Ensure fragment timeMs is monotonically non-decreasing.',
        });
      }
      prevFragTime = frag.timeMs;

      const localFragTargets = new Set<string>();
      for (const tid of frag.targetElementIds) {
        if (!elementIds.has(tid)) {
          issues.push({
            code: 'unknown_element_ref',
            severity: 'error',
            path: `${fp}.targetElementIds`,
            message: `Fragment "${frag.id}" references missing/hidden element "${tid}" on slide "${irSlide.id}".`,
          });
        }
        if (localFragTargets.has(tid)) {
          issues.push({
            code: 'duplicate_id',
            severity: 'error',
            path: `${fp}.targetElementIds`,
            message: `Fragment "${frag.id}" repeats target element "${tid}".`,
          });
        }
        localFragTargets.add(tid);

        if (frag.trigger === 'onClick') {
          const prevOwner = onClickTargetsSeen.get(tid);
          if (prevOwner && prevOwner !== frag.id) {
            issues.push({
              code: 'invalid_fragment_order',
              severity: 'error',
              path: `${fp}.targetElementIds`,
              message: `Element "${tid}" is gated by multiple onClick fragments ("${prevOwner}" and "${frag.id}").`,
              repairHint: 'Assign each revealed element to a single primary click cue.',
            });
          } else {
            onClickTargetsSeen.set(tid, frag.id);
          }
        }
      }
    });

    // 5. Directives & Explicit Tracks validation
    const idSet = new Set<string>(fragIdSet);
    const intervalsByTarget = new Map<
      string,
      Array<{ id: string; startMs: number; endMs: number; props: Set<string>; path: string }>
    >();

    if (slidePlan.animations.length > AI_MOTION_LIMITS.maxDirectivesPerSlide) {
      issues.push({
        code: 'complexity_exceeded',
        severity: 'error',
        path: `${sp}.animations`,
        message: `Animation directive count ${slidePlan.animations.length} exceeds ${AI_MOTION_LIMITS.maxDirectivesPerSlide}.`,
      });
    }

    if (enforceStatic && (slidePlan.animations.length > 0 || slidePlan.tracks.length > 0)) {
      issues.push({
        code: 'theme_motion_violation',
        severity: 'error',
        path: sp,
        message: 'Static reduced-motion policy rejects motion directives and tracks.',
        repairHint: 'Remove animations/tracks when reducedMotion policy is "static".',
      });
    }

    slidePlan.animations.forEach((anim, ai) => {
      const ap = `${sp}.animations[${ai}]`;
      if (idSet.has(anim.id)) {
        issues.push({
          code: 'duplicate_id',
          severity: 'error',
          path: `${ap}.id`,
          message: `Duplicate animation ID "${anim.id}" on slide "${irSlide.id}".`,
        });
      }
      idSet.add(anim.id);

      if (!VALID_PRESETS.has(anim.preset) && !anim.stops) {
        issues.push({
          code: 'invalid_keyframe_property',
          severity: 'error',
          path: `${ap}.preset`,
          message: `Unknown animation preset "${anim.preset}" without explicit stops.`,
          repairHint: 'Use a supported preset (fade, slide-up, zoom, pulse, highlight, fade-out) or provide valid stops.',
        });
      }

      if (anim.fragmentId && !fragIdSet.has(anim.fragmentId)) {
        issues.push({
          code: 'invalid_fragment_order',
          severity: 'error',
          path: `${ap}.fragmentId`,
          message: `Animation "${anim.id}" references missing fragmentId "${anim.fragmentId}".`,
        });
      }

      if (anim.iterations !== undefined && anim.iterations > AI_MOTION_LIMITS.maxIterations) {
        issues.push({
          code: 'theme_motion_violation',
          severity: 'error',
          path: `${ap}.iterations`,
          message: `Iterations=${anim.iterations} exceeds theme limit (${AI_MOTION_LIMITS.maxIterations}). Infinite loops are forbidden.`,
          repairHint: `Clamp iterations to <= ${AI_MOTION_LIMITS.maxIterations}.`,
        });
      }

      if (anim.durationMs !== undefined && anim.durationMs > themeMaxTrackMs) {
        issues.push({
          code: 'invalid_timing',
          severity: 'error',
          path: `${ap}.durationMs`,
          message: `Animation duration ${anim.durationMs}ms exceeds theme ceiling (${themeMaxTrackMs}ms).`,
          repairHint: `Clamp durationMs <= ${themeMaxTrackMs}ms.`,
        });
      }

      for (const tid of anim.targetIds) {
        if (!validTrackTargets.has(tid)) {
          issues.push({
            code: 'unknown_element_ref',
            severity: 'error',
            path: `${ap}.targetIds`,
            message: `Animation "${anim.id}" targets missing/hidden element "${tid}" on slide "${irSlide.id}".`,
          });
        }
      }

      if (anim.stops) {
        inspectKeyframeStops(anim.stops, ap, issues);
      }

      for (const seg of directiveIntervals(anim, theme.motion.durationsMs.normal, theme.motion.staggerMs)) {
        const list = intervalsByTarget.get(seg.targetId) ?? [];
        list.push({ id: seg.id, startMs: seg.startMs, endMs: seg.endMs, props: seg.props, path: ap });
        intervalsByTarget.set(seg.targetId, list);
      }
    });

    if (slidePlan.tracks.length > AI_MOTION_LIMITS.maxTracksPerSlide) {
      issues.push({
        code: 'complexity_exceeded',
        severity: 'error',
        path: `${sp}.tracks`,
        message: `Track count ${slidePlan.tracks.length} exceeds ${AI_MOTION_LIMITS.maxTracksPerSlide} per-slide limit.`,
      });
    }

    slidePlan.tracks.forEach((tr, ti) => {
      const tp = `${sp}.tracks[${ti}]`;
      if (idSet.has(tr.id)) {
        issues.push({
          code: 'duplicate_id',
          severity: 'error',
          path: `${tp}.id`,
          message: `Duplicate track ID "${tr.id}" on slide "${irSlide.id}".`,
        });
      }
      idSet.add(tr.id);

      if (!validTrackTargets.has(tr.targetId)) {
        issues.push({
          code: 'unknown_element_ref',
          severity: 'error',
          path: `${tp}.targetId`,
          message: `Track "${tr.id}" targets unknown/hidden ID "${tr.targetId}".`,
        });
      }

      if (tr.iterations > AI_MOTION_LIMITS.maxIterations) {
        issues.push({
          code: 'theme_motion_violation',
          severity: 'error',
          path: `${tp}.iterations`,
          message: `Track "${tr.id}" iterations (${tr.iterations}) exceeds ${AI_MOTION_LIMITS.maxIterations}.`,
        });
      }

      if (tr.durationMs > themeMaxTrackMs) {
        issues.push({
          code: 'invalid_timing',
          severity: 'error',
          path: `${tp}.durationMs`,
          message: `Track "${tr.id}" duration ${tr.durationMs}ms exceeds theme ceiling (${themeMaxTrackMs}ms).`,
        });
      }

      const animatedProps = inspectKeyframeStops(tr.stops, tp, issues);
      const startMs = tr.startMs + tr.delayMs;
      const endMs = startMs + tr.durationMs * tr.iterations;
      const list = intervalsByTarget.get(tr.targetId) ?? [];
      list.push({ id: tr.id, startMs, endMs, props: animatedProps, path: tp });
      intervalsByTarget.set(tr.targetId, list);
    });

    // 6. Per-target complexity & overlapping timing conflicts on identical CSS properties
    for (const [targetId, segs] of intervalsByTarget.entries()) {
      if (segs.length > AI_MOTION_LIMITS.maxTracksPerTarget) {
        issues.push({
          code: 'complexity_exceeded',
          severity: 'error',
          path: `${sp}`,
          message: `Target "${targetId}" has ${segs.length} animations (max ${AI_MOTION_LIMITS.maxTracksPerTarget}).`,
        });
      }
      const ordered = [...segs].sort((a, b) => a.startMs - b.startMs);
      for (let i = 0; i < ordered.length; i += 1) {
        for (let j = i + 1; j < ordered.length; j += 1) {
          const a = ordered[i];
          const b = ordered[j];
          if (b.startMs >= a.endMs) break;
          const overlapProps = [...a.props].filter((p) => b.props.has(p));
          if (overlapProps.length > 0) {
            issues.push({
              code: 'invalid_timing',
              severity: 'error',
              path: b.path,
              message: `Timing conflict on target "${targetId}": "${a.id}" (${a.startMs}..${a.endMs}ms) overlaps "${b.id}" (${b.startMs}..${b.endMs}ms) on [${overlapProps.join(', ')}].`,
              repairHint: 'Sequence conflicting animations cleanly (set startMs >= previous endMs).',
            });
          }
        }
      }
    }
  });

  return buildResult(issues, plan, plan.slides.length);
}

function buildResult(
  issues: AiValidationIssue[],
  plan: AiMotionPlan | undefined,
  slidesChecked: number,
): AiMotionValidationResult {
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;
  return {
    valid: errors === 0,
    ...(plan ? { plan } : {}),
    issues,
    summary: { errors, warnings, slidesChecked },
  };
}

/** Format validation failures cleanly for AI retry prompts or audit logs. */
export function formatAiValidationFeedback(issues: readonly AiValidationIssue[]): string {
  if (issues.length === 0) return 'No Studio 4.0 motion validation issues found.';
  return issues
    .slice(0, 12)
    .map(
      (i, idx) =>
        `${idx + 1}. [${i.code}] ${i.path}: ${i.message}${i.repairHint ? ` -> Hint: ${i.repairHint}` : ''}`,
    )
    .join('\n');
}

// ─── Deterministic Safe Recovery Engine ───────────────────────────────────────

function clampStopsSafe(stops: readonly KeyframeStop[]): KeyframeStop[] {
  const out: KeyframeStop[] = [];
  for (const stop of [...stops].sort((a, b) => a.offset - b.offset)) {
    const cleanProps = stop.properties
      .filter((p) => {
        const norm = p.prop === 'clip-path' ? 'clipPath' : p.prop;
        return (
          (SAFE_KEYFRAME_PROPS.has(p.prop) || SAFE_KEYFRAME_PROPS.has(norm)) &&
          !GIMMICK_FILTER_OR_PROP_RE.test(String(p.value)) &&
          !UNSAFE_SCRIPT_OR_NETWORK_RE.test(String(p.value))
        );
      })
      .map((p) => {
        if (p.prop !== 'transform') return p;
        const clampedRot = String(p.value)
          .replace(ROTATE_ARG_RE, (_, num) => {
            const deg = Math.max(-AI_MOTION_LIMITS.maxRotationDeg, Math.min(AI_MOTION_LIMITS.maxRotationDeg, Number(num) || 0));
            return `rotate(${deg}deg)`;
          })
          .replace(SCALE_ARG_RE, (_, s1, s2) => {
            const c1 = Math.max(AI_MOTION_LIMITS.minScale, Math.min(AI_MOTION_LIMITS.maxScale, Number(s1) || 1));
            if (s2 !== undefined) {
              const c2 = Math.max(AI_MOTION_LIMITS.minScale, Math.min(AI_MOTION_LIMITS.maxScale, Number(s2) || 1));
              return `scale(${c1}, ${c2})`;
            }
            return `scale(${c1})`;
          });
        return { prop: p.prop, value: clampedRot };
      });
    if (cleanProps.length > 0) {
      out.push({ offset: Math.max(0, Math.min(1, stop.offset)), properties: cleanProps });
    }
  }
  return out;
}

function makeUniqueStableId(raw: string, seen: Set<string>, fallbackPrefix: string): string {
  const clean = raw.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64) || fallbackPrefix;
  if (!seen.has(clean)) {
    seen.add(clean);
    return clean;
  }
  let n = 2;
  while (seen.has(`${clean.slice(0, 60)}_${n}`)) n += 1;
  const deduped = `${clean.slice(0, 60)}_${n}`;
  seen.add(deduped);
  return deduped;
}

/**
 * Deterministically repair recoverable defects in an AI motion plan without ever
 * allowing unsafe scripts, network URLs, invalid refs, timing overlaps, or
 * prohibited transitions through. Falls back to `options.fallbackPlan` when
 * the raw payload is structurally corrupted or contains injection attempts.
 */
export function recoverAiMotionPlan(
  rawPlan: unknown,
  doc: PresentationIRv4,
  theme: CompiledThemeSystem,
  options: ValidateAiMotionOptions & { fallbackPlan?: AiMotionPlan } = {},
): AiMotionRecoveryResult {
  const preSecurity: AiValidationIssue[] = [];
  scanUnsafeStrings(rawPlan, '$', preSecurity);
  const repairs: string[] = [];

  const emptyFallback: AiMotionPlan = options.fallbackPlan ?? {
    planVersion: '4.0.0',
    themeId: theme.metadata.id,
    motionProfile: theme.motion.profile,
    reducedMotionRespect: true,
    slides: [],
  };

  if (preSecurity.length > 0) {
    repairs.push('Rejected unsafe script/network payload and restored clean deterministic motion plan.');
    const validation = validateAiMotionPlan(emptyFallback, doc, theme, options);
    return {
      recoveredPlan: emptyFallback,
      validation,
      recoveryApplied: true,
      appliedRepairs: repairs,
      rejectedUnsafePayload: true,
    };
  }

  if (!rawPlan || typeof rawPlan !== 'object' || Array.isArray(rawPlan)) {
    repairs.push('Replaced malformed non-object AI motion plan with deterministic fallback.');
    const validation = validateAiMotionPlan(emptyFallback, doc, theme, options);
    return {
      recoveredPlan: emptyFallback,
      validation,
      recoveryApplied: true,
      appliedRepairs: repairs,
      rejectedUnsafePayload: false,
    };
  }

  const rawObj = rawPlan as Record<string, unknown>;
  const rawSlides = Array.isArray(rawObj.slides) ? rawObj.slides : null;
  if (!rawSlides) {
    repairs.push('Missing slides array; restored deterministic fallback motion plan.');
    const validation = validateAiMotionPlan(emptyFallback, doc, theme, options);
    return {
      recoveredPlan: emptyFallback,
      validation,
      recoveryApplied: true,
      appliedRepairs: repairs,
      rejectedUnsafePayload: false,
    };
  }

  const slideMap = new Map(doc.slides.map((s) => [s.id, s]));
  const seenSlides = new Set<string>();
  const themeMaxTrackMs = Math.min(
    AI_MOTION_LIMITS.maxTrackDurationMs,
    Math.max(1200, theme.motion.durationsMs.slow * 2),
  );
  const enforceStatic =
    Boolean(options.staticRequested) ||
    (Boolean(options.reducedMotion) && theme.motion.reducedMotion === 'static');

  const recoveredSlides: AiSlideMotionPlan[] = [];

  for (const item of rawSlides) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rawSlide = item as Record<string, unknown>;
    const sid = typeof rawSlide.slideId === 'string' ? rawSlide.slideId.trim() : '';
    const irSlide = slideMap.get(sid);
    if (!irSlide || seenSlides.has(sid)) {
      if (sid) repairs.push(`Dropped unknown or duplicate slideId "${sid}".`);
      continue;
    }
    seenSlides.add(sid);

    const elementIds = new Set(irSlide.elements.filter((e) => !e.hidden).map((e) => e.id));
    const validTrackTargets = new Set<string>([irSlide.id, ...elementIds]);
    if (irSlide.scene) validTrackTargets.add(irSlide.scene.sceneId);

    // Transition repair
    let recoveredTransition: AiTransitionDirective | undefined;
    if (rawSlide.transition && typeof rawSlide.transition === 'object') {
      const rt = rawSlide.transition as Record<string, unknown>;
      const rawKind = typeof rt.kind === 'string' ? rt.kind : 'fade';
      const fallbackTr =
        typeof rt.fallbackKind === 'string' &&
        (PROFESSIONAL_TRANSITION_IDS as readonly string[]).includes(rt.fallbackKind)
          ? (rt.fallbackKind as ProfessionalTransitionId)
          : (resolveProfessionalTransitionId(
              theme.motion.transitions.fallbackTransitionKind,
              'fade',
            ) as ProfessionalTransitionId);
      const resolvedKind = enforceStatic
        ? 'none'
        : PROFESSIONAL_OR_NONE_SET.has(rawKind)
          ? rawKind
          : resolveProfessionalTransitionId(rawKind, fallbackTr);
      if (resolvedKind !== rawKind) {
        repairs.push(`Slide "${sid}": mapped transition "${rawKind}" -> "${resolvedKind}".`);
      }
      const rawDur = typeof rt.durationMs === 'number' && Number.isFinite(rt.durationMs)
        ? Math.max(0, Math.min(2500, rt.durationMs))
        : undefined;
      recoveredTransition = {
        kind: resolvedKind,
        durationMs: enforceStatic ? 0 : rawDur,
        ...(typeof rt.easing === 'string' && rt.easing.trim() ? { easing: rt.easing.trim().slice(0, 80) } : {}),
        ...(rt.direction === 'forward' || rt.direction === 'backward' ? { direction: rt.direction } : {}),
        ...(typeof rt.rtl === 'boolean' ? { rtl: rt.rtl } : {}),
        fallbackKind: fallbackTr,
      };
    }

    // Fragment repair
    const fragSeenIds = new Set<string>();
    const onClickUsedTargets = new Set<string>();
    const fragCandidates = Array.isArray(rawSlide.fragments) ? rawSlide.fragments : [];
    const parsedFrags: AiFragmentDirective[] = [];
    let fragTimeFloor = 0;

    for (const rf of fragCandidates.slice(0, AI_MOTION_LIMITS.maxFragmentsPerSlide)) {
      if (!rf || typeof rf !== 'object' || Array.isArray(rf)) continue;
      const obj = rf as Record<string, unknown>;
      const trigger =
        obj.trigger === 'withPrevious' || obj.trigger === 'afterPrevious' || obj.trigger === 'auto'
          ? obj.trigger
          : 'onClick';
      const rawTargets = Array.isArray(obj.targetElementIds) ? obj.targetElementIds : [];
      const cleanTargets: string[] = [];
      const localSeen = new Set<string>();
      for (const t of rawTargets) {
        if (typeof t !== 'string' || !elementIds.has(t) || localSeen.has(t)) continue;
        if (trigger === 'onClick' && onClickUsedTargets.has(t)) continue;
        localSeen.add(t);
        if (trigger === 'onClick') onClickUsedTargets.add(t);
        cleanTargets.push(t);
      }
      if (cleanTargets.length === 0) {
        repairs.push(`Slide "${sid}": dropped fragment with no valid target element references.`);
        continue;
      }

      const id = makeUniqueStableId(
        typeof obj.id === 'string' ? obj.id : `frag-${sid}-${parsedFrags.length}`,
        fragSeenIds,
        `frag-${sid}-${parsedFrags.length}`,
      );
      const rawTime = typeof obj.timeMs === 'number' && Number.isFinite(obj.timeMs) ? Math.max(0, obj.timeMs) : fragTimeFloor;
      const monotonicTime = Math.max(fragTimeFloor, rawTime);
      if (monotonicTime !== rawTime) {
        repairs.push(`Slide "${sid}": adjusted non-monotonic fragment "${id}" time to ${monotonicTime}ms.`);
      }
      fragTimeFloor = monotonicTime;

      parsedFrags.push({
        id,
        index: parsedFrags.length,
        ...(typeof obj.label === 'string' && obj.label.trim() ? { label: obj.label.trim().slice(0, 160) } : {}),
        timeMs: monotonicTime,
        trigger,
        targetElementIds: cleanTargets,
      });
    }

    // Directives & Tracks repair (skip completely if static reduced-motion enforced)
    const allSeenIds = new Set<string>(fragSeenIds);
    const recoveredAnims: AiAnimationDirective[] = [];
    const recoveredTracks: KeyframeTrack[] = [];

    if (!enforceStatic) {
      const targetLastEndByProp = new Map<string, number>();

      const rawAnims = Array.isArray(rawSlide.animations) ? rawSlide.animations : [];
      for (const ra of rawAnims.slice(0, AI_MOTION_LIMITS.maxDirectivesPerSlide)) {
        if (!ra || typeof ra !== 'object' || Array.isArray(ra)) continue;
        const obj = ra as Record<string, unknown>;
        const rawTargetIds = Array.isArray(obj.targetIds) ? obj.targetIds : [];
        const cleanTargetIds = rawTargetIds.filter(
          (t): t is string => typeof t === 'string' && validTrackTargets.has(t),
        );
        if (cleanTargetIds.length !== rawTargetIds.length) {
          repairs.push(`Slide "${sid}": removed unknown animation target references.`);
        }
        if (cleanTargetIds.length === 0) continue;

        const kind =
          obj.kind === 'emphasis' || obj.kind === 'exit' ? obj.kind : ('entrance' as const);
        const rawPreset = typeof obj.preset === 'string' ? obj.preset.trim() : 'fade';
        const preset = VALID_PRESETS.has(rawPreset) ? rawPreset : 'fade';
        if (preset !== rawPreset) {
          repairs.push(`Slide "${sid}": mapped unknown preset "${rawPreset}" -> "${preset}".`);
        }

        const id = makeUniqueStableId(
          typeof obj.id === 'string' ? obj.id : `anim-${sid}-${recoveredAnims.length}`,
          allSeenIds,
          `anim-${sid}-${recoveredAnims.length}`,
        );
        const cleanStops = Array.isArray(obj.stops)
          ? clampStopsSafe(
              obj.stops.filter((s): s is KeyframeStop => KeyframeStopSchema.safeParse(s).success),
            )
          : undefined;
        if (Array.isArray(obj.stops) && JSON.stringify(cleanStops) !== JSON.stringify(obj.stops)) {
          repairs.push(`Slide "${sid}": sanitized/clamped unsafe or out-of-range keyframe stops on "${id}".`);
        }
        const durationMs = Math.max(
          0,
          Math.min(
            themeMaxTrackMs,
            typeof obj.durationMs === 'number' && Number.isFinite(obj.durationMs)
              ? obj.durationMs
              : theme.motion.durationsMs.normal,
          ),
        );
        const iterations = Math.max(
          1,
          Math.min(
            AI_MOTION_LIMITS.maxIterations,
            typeof obj.iterations === 'number' && Number.isFinite(obj.iterations)
              ? Math.round(obj.iterations)
              : 1,
          ),
        );
        if (typeof obj.iterations === 'number' && obj.iterations !== iterations) {
          repairs.push(`Slide "${sid}": clamped iterations on "${id}" to ${iterations}.`);
        }
        let startMs =
          typeof obj.startMs === 'number' && Number.isFinite(obj.startMs) ? Math.max(0, obj.startMs) : 0;
        const delayMs =
          typeof obj.delayMs === 'number' && Number.isFinite(obj.delayMs) ? Math.max(0, obj.delayMs) : 0;

        // Resolve same-target overlapping property conflicts sequentially
        const props =
          cleanStops && cleanStops.length > 0
            ? new Set(
                cleanStops.flatMap((s) =>
                  s.properties.map((p) => (p.prop === 'clip-path' ? 'clipPath' : p.prop)),
                ),
              )
            : propsForPreset(preset, kind);
        for (const tid of cleanTargetIds) {
          for (const prop of props) {
            const k = `${tid}:${prop}`;
            const prevEnd = targetLastEndByProp.get(k) ?? 0;
            if (startMs + delayMs < prevEnd) {
              startMs = Math.max(0, prevEnd - delayMs);
              repairs.push(`Slide "${sid}": shifted "${id}" to ${startMs + delayMs}ms to resolve overlap on "${tid}".`);
            }
          }
        }

        const mode =
          obj.mode === 'sequential' || obj.mode === 'parallel' ? obj.mode : ('staggered' as const);
        const directive: AiAnimationDirective = {
          id,
          kind,
          targetIds: [...new Set(cleanTargetIds)],
          preset,
          mode,
          startMs,
          delayMs,
          durationMs,
          iterations,
          fillMode:
            obj.fillMode === 'none' || obj.fillMode === 'backwards' || obj.fillMode === 'both'
              ? obj.fillMode
              : 'forwards',
          ...(typeof obj.fragmentId === 'string' && fragSeenIds.has(obj.fragmentId)
            ? { fragmentId: obj.fragmentId }
            : {}),
          ...(cleanStops && cleanStops.length > 0 ? { stops: cleanStops } : {}),
        };

        for (const seg of directiveIntervals(directive, theme.motion.durationsMs.normal, theme.motion.staggerMs)) {
          for (const prop of seg.props) {
            const k = `${seg.targetId}:${prop}`;
            targetLastEndByProp.set(k, Math.max(targetLastEndByProp.get(k) ?? 0, seg.endMs));
          }
        }
        recoveredAnims.push(directive);
      }

      const rawTracks = Array.isArray(rawSlide.tracks) ? rawSlide.tracks : [];
      for (const rt of rawTracks.slice(0, AI_MOTION_LIMITS.maxTracksPerSlide)) {
        const trackParsed = KeyframeTrackSchema.safeParse(rt);
        if (!trackParsed.success) continue;
        const tr = trackParsed.data;
        if (!validTrackTargets.has(tr.targetId)) continue;
        const cleanStops = clampStopsSafe(tr.stops);
        if (cleanStops.length === 0) continue;

        const id = makeUniqueStableId(tr.id, allSeenIds, `tr-${sid}`);
        const dur = Math.min(themeMaxTrackMs, tr.durationMs);
        const iters = Math.min(AI_MOTION_LIMITS.maxIterations, Math.round(tr.iterations));
        let startMs = tr.startMs;

        const trProps = cleanStops.flatMap((s) =>
          s.properties.map((p) => (p.prop === 'clip-path' ? 'clipPath' : p.prop)),
        );
        for (const prop of trProps) {
          const prevEnd = targetLastEndByProp.get(`${tr.targetId}:${prop}`) ?? 0;
          if (startMs + tr.delayMs < prevEnd) {
            startMs = Math.max(0, prevEnd - tr.delayMs);
            repairs.push(`Slide "${sid}": shifted overlapping track "${id}" to ${startMs + tr.delayMs}ms.`);
          }
        }
        const finalEnd = startMs + tr.delayMs + dur * iters;
        for (const prop of trProps) {
          targetLastEndByProp.set(`${tr.targetId}:${prop}`, finalEnd);
        }

        recoveredTracks.push({
          ...tr,
          id,
          startMs,
          durationMs: dur,
          iterations: iters,
          stops: cleanStops,
        });
      }
    } else if (
      (Array.isArray(rawSlide.animations) && rawSlide.animations.length > 0) ||
      (Array.isArray(rawSlide.tracks) && rawSlide.tracks.length > 0)
    ) {
      repairs.push(`Slide "${sid}": stripped animations under static reduced-motion policy.`);
    }

    const durRaw =
      typeof rawSlide.durationMs === 'number' && Number.isFinite(rawSlide.durationMs)
        ? Math.max(0, Math.min(AI_MOTION_LIMITS.maxSlideDurationMs, rawSlide.durationMs))
        : undefined;

    recoveredSlides.push({
      slideId: sid,
      reducedMotion: enforceStatic ? 'static' : irSlide.animation?.reducedMotion ?? theme.motion.reducedMotion,
      ...(durRaw !== undefined ? { durationMs: durRaw } : {}),
      ...(recoveredTransition ? { transition: recoveredTransition } : {}),
      fragments: parsedFrags,
      animations: recoveredAnims,
      tracks: recoveredTracks,
    });
  }

  const recoveredPlan: AiMotionPlan = {
    planVersion: '4.0.0',
    themeId: theme.metadata.id,
    motionProfile: theme.motion.profile,
    reducedMotionRespect: true,
    slides: recoveredSlides,
  };

  let validation = validateAiMotionPlan(recoveredPlan, doc, theme, options);
  if (!validation.valid && options.fallbackPlan) {
    repairs.push('Recovered plan still failed strict validation; applied full deterministic fallback.');
    validation = validateAiMotionPlan(options.fallbackPlan, doc, theme, options);
    return {
      recoveredPlan: options.fallbackPlan,
      validation,
      recoveryApplied: true,
      appliedRepairs: repairs,
      rejectedUnsafePayload: false,
    };
  }

  return {
    recoveredPlan,
    validation,
    recoveryApplied: repairs.length > 0 || !validateAiMotionPlan(rawPlan, doc, theme, options).valid,
    appliedRepairs: repairs,
    rejectedUnsafePayload: false,
  };
}
