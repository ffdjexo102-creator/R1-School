// ─── R1 Presentation Studio 4.0: Fragment Progression System ────────────────
// Compiles explicit IR v4 FragmentCue definitions and legacy v3 `buildMode: 'manual'`
// element builds into a deterministic, seek-synchronized progressive reveal plan.
// Supports bullet lists, charts/tables, text blocks, images, diagrams, and groups.

import type { ElementV4, FragmentCue, SlideV4 } from './ir';
import type { CompiledMotionSpec } from './theme-stage';

// ─── Types ────────────────────────────────────────────────────────────────────

export type FragmentTargetCategory = 'text' | 'list' | 'chart' | 'image' | 'diagram' | 'other';

export interface CompiledFragmentStep {
  /** 1-based reveal step index (step 0 means initial pre-reveal state). */
  readonly stepIndex: number;
  readonly cueIds: readonly string[];
  readonly label: string;
  readonly trigger: FragmentCue['trigger'];
  readonly startTimeMs: number;
  readonly endTimeMs: number;
  readonly targetElementIds: readonly string[];
  readonly targetCategories: Readonly<Record<string, FragmentTargetCategory>>;
}

export interface SlideFragmentPlan {
  readonly slideId: string;
  readonly mode: 'auto' | 'manual';
  readonly totalSteps: number;
  readonly steps: readonly CompiledFragmentStep[];
  readonly alwaysVisibleElementIds: readonly string[];
  readonly gatedElementIds: readonly string[];
  /** 1-based step index that reveals each gated elementId. */
  readonly elementStepMap: Readonly<Record<string, number>>;
}

export interface FragmentEvaluation {
  readonly activeStep: number;
  readonly totalSteps: number;
  readonly visibleElementIds: ReadonlySet<string>;
  readonly newlyRevealedIds: ReadonlySet<string>;
  readonly hiddenElementIds: ReadonlySet<string>;
  readonly isComplete: boolean;
}

// ─── Component Kind Categorization ────────────────────────────────────────────

const LIST_KINDS = new Set(['list', 'numbered-list']);
const TEXT_KINDS = new Set([
  'heading',
  'subheading',
  'paragraph',
  'caption',
  'quote',
  'label',
  'slide-title',
  'header',
  'footer',
  'page-number',
  'citation',
  'callout',
]);
const CHART_KINDS = new Set([
  'table',
  'bar-chart',
  'line-chart',
  'pie-chart',
  'donut-chart',
  'area-chart',
  'stat-card',
  'metric',
]);
const IMAGE_KINDS = new Set(['image', 'image-slot', 'media-frame']);
const DIAGRAM_KINDS = new Set([
  'rect',
  'rounded-rect',
  'circle',
  'ellipse',
  'line',
  'arrow',
  'polygon',
  'divider',
  'timeline',
  'diagram-node',
  'diagram-connector',
  'flowchart',
]);

export function classifyFragmentTargetKind(kind: ElementV4['kind']): FragmentTargetCategory {
  if (LIST_KINDS.has(kind)) return 'list';
  if (TEXT_KINDS.has(kind)) return 'text';
  if (CHART_KINDS.has(kind)) return 'chart';
  if (IMAGE_KINDS.has(kind)) return 'image';
  if (DIAGRAM_KINDS.has(kind)) return 'diagram';
  return 'other';
}

// ─── Compilation Helpers ──────────────────────────────────────────────────────

function compareId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isLegacyEntranceActive(el: ElementV4): boolean {
  const entrance = el.animation?.entrance;
  if (!entrance) return false;
  const dur = entrance.duration ?? 0.4;
  return dur > 0;
}

function estimateTrackOrEntranceDurationMs(
  elementIds: readonly string[],
  slide: SlideV4,
  defaultDurationMs: number,
): number {
  let maxDur = 0;
  const targetSet = new Set(elementIds);
  for (const tr of slide.animation?.tracks ?? []) {
    if (targetSet.has(tr.targetId)) {
      maxDur = Math.max(maxDur, tr.delayMs + tr.durationMs);
    }
  }
  for (const el of slide.elements) {
    if (!targetSet.has(el.id)) continue;
    for (const tr of el.waapiTracks ?? []) {
      maxDur = Math.max(maxDur, tr.delayMs + tr.durationMs);
    }
    const ent = el.animation?.entrance;
    if (ent) {
      const own = Math.round(((ent.delay ?? 0) + (ent.duration ?? 0.4)) * 1000);
      maxDur = Math.max(maxDur, own);
    }
  }
  return maxDur > 0 ? maxDur : defaultDurationMs;
}

function buildCategoriesRecord(
  elementIds: readonly string[],
  byId: ReadonlyMap<string, ElementV4>,
): Record<string, FragmentTargetCategory> {
  const out: Record<string, FragmentTargetCategory> = {};
  for (const id of elementIds) {
    const el = byId.get(id);
    out[id] = el ? classifyFragmentTargetKind(el.kind) : 'other';
  }
  return out;
}

// ─── Public Compiler ──────────────────────────────────────────────────────────

export function compileSlideFragments(
  slide: SlideV4,
  motion?: Pick<CompiledMotionSpec, 'durationsMs' | 'staggerMs'>,
): SlideFragmentPlan {
  const visibleElements = slide.elements.filter((el) => !el.hidden);
  const byId = new Map(visibleElements.map((el) => [el.id, el]));
  const defaultDurationMs = motion?.durationsMs.normal ?? 450;
  const defaultStaggerMs = motion?.staggerMs ?? 80;

  const explicitCues = slide.animation?.fragments ?? [];

  if (explicitCues.length > 0) {
    const sortedCues = [...explicitCues].sort(
      (a, b) => a.index - b.index || a.timeMs - b.timeMs || compareId(a.id, b.id),
    );

    const groupedCues: FragmentCue[][] = [];
    for (const cue of sortedCues) {
      const startsNewStep =
        groupedCues.length === 0 || cue.trigger === 'onClick' || cue.trigger === 'auto';
      if (startsNewStep) {
        groupedCues.push([cue]);
      } else {
        groupedCues[groupedCues.length - 1].push(cue);
      }
    }

    const steps: CompiledFragmentStep[] = groupedCues.map((group, idx) => {
      const mergedTargets: string[] = [];
      const seenTargets = new Set<string>();
      for (const cue of group) {
        for (const tid of cue.targetElementIds) {
          if (byId.has(tid) && !seenTargets.has(tid)) {
            seenTargets.add(tid);
            mergedTargets.push(tid);
          }
        }
      }
      const startTimeMs = Math.min(...group.map((c) => Math.max(0, c.timeMs)));
      const lastCueStart = Math.max(...group.map((c) => Math.max(0, c.timeMs)));
      const tailDuration = estimateTrackOrEntranceDurationMs(
        mergedTargets,
        slide,
        defaultDurationMs,
      );
      const endTimeMs = Math.max(startTimeMs, lastCueStart + tailDuration);
      const label =
        group[0]?.label?.trim() ||
        group
          .map((c) => c.label?.trim())
          .filter(Boolean)
          .join(' + ') ||
        `Step ${idx + 1}`;

      return {
        stepIndex: idx + 1,
        cueIds: group.map((c) => c.id),
        label,
        trigger: group[0]?.trigger ?? 'onClick',
        startTimeMs,
        endTimeMs,
        targetElementIds: mergedTargets,
        targetCategories: buildCategoriesRecord(mergedTargets, byId),
      };
    });

    return finalizePlan(slide.id, slide.buildMode === 'manual' ? 'manual' : 'manual', visibleElements, steps);
  }

  // Fallback: v3-compatible `buildMode === 'manual'` derivation from ElementMotion entrances
  if (slide.buildMode === 'manual') {
    const buildCandidates = visibleElements
      .filter((el) => isLegacyEntranceActive(el))
      .sort((a, b) => {
        const oa = a.animation?.entrance?.order ?? a.layerIndex;
        const ob = b.animation?.entrance?.order ?? b.layerIndex;
        return oa - ob || a.layerIndex - b.layerIndex || compareId(a.id, b.id);
      });

    const groups: ElementV4[][] = [];
    for (const el of buildCandidates) {
      const start = el.animation?.entrance?.start ?? 'onClick';
      if (start !== 'onClick' && groups.length > 0) {
        groups[groups.length - 1].push(el);
      } else {
        groups.push([el]);
      }
    }

    let timelineCursorMs = 0;
    const steps: CompiledFragmentStep[] = groups.map((group, idx) => {
      const stepStartMs = idx === 0 ? 0 : Math.max(timelineCursorMs, idx * defaultStaggerMs);
      let cursor = stepStartMs;
      let stepEndMs = stepStartMs;

      for (const el of group) {
        const ent = el.animation?.entrance;
        const ownDelayMs = Math.round((ent?.delay ?? 0) * 1000);
        const ownDurMs = Math.round((ent?.duration ?? defaultDurationMs / 1000) * 1000);
        const start = ent?.start ?? 'onClick';
        const elStartMs = start === 'afterPrevious' ? cursor + ownDelayMs : stepStartMs + ownDelayMs;
        const elEndMs = elStartMs + ownDurMs;
        cursor = elEndMs;
        stepEndMs = Math.max(stepEndMs, elEndMs);
      }

      timelineCursorMs = stepEndMs;
      const targetElementIds = group.map((el) => el.id);
      return {
        stepIndex: idx + 1,
        cueIds: group.map((el) => `auto-frag-${el.id}`),
        label: `Reveal ${targetElementIds.join(', ')}`,
        trigger: group[0]?.animation?.entrance?.start ?? 'onClick',
        startTimeMs: stepStartMs,
        endTimeMs: stepEndMs,
        targetElementIds,
        targetCategories: buildCategoriesRecord(targetElementIds, byId),
      };
    });

    return finalizePlan(slide.id, 'manual', visibleElements, steps);
  }

  return finalizePlan(slide.id, 'auto', visibleElements, []);
}

function finalizePlan(
  slideId: string,
  mode: 'auto' | 'manual',
  visibleElements: readonly ElementV4[],
  steps: CompiledFragmentStep[],
): SlideFragmentPlan {
  const byId = new Map(visibleElements.map((el) => [el.id, el]));
  const gatedSet = new Set<string>();
  const elementStepMap: Record<string, number> = {};

  for (const step of steps) {
    for (const id of step.targetElementIds) {
      if (!byId.has(id)) continue;
      gatedSet.add(id);
      if (elementStepMap[id] === undefined) {
        elementStepMap[id] = step.stepIndex;
      }
    }
  }

  const alwaysVisibleElementIds = visibleElements
    .filter((el) => !gatedSet.has(el.id))
    .map((el) => el.id);
  const gatedElementIds = visibleElements
    .filter((el) => gatedSet.has(el.id))
    .map((el) => el.id);

  return {
    slideId,
    mode,
    totalSteps: steps.length,
    steps,
    alwaysVisibleElementIds,
    gatedElementIds,
    elementStepMap,
  };
}

// ─── Pure Navigation & Time Evaluators ────────────────────────────────────────

export function clampFragmentStep(plan: SlideFragmentPlan, step: number): number {
  if (plan.totalSteps <= 0 || !Number.isFinite(step)) return 0;
  return Math.max(0, Math.min(plan.totalSteps, Math.floor(step)));
}

export function nextFragmentStep(
  plan: SlideFragmentPlan,
  currentStep: number,
): { step: number; overflowedSlide: boolean } {
  const clamped = clampFragmentStep(plan, currentStep);
  if (clamped < plan.totalSteps) {
    return { step: clamped + 1, overflowedSlide: false };
  }
  return { step: plan.totalSteps, overflowedSlide: true };
}

export function prevFragmentStep(
  plan: SlideFragmentPlan,
  currentStep: number,
): { step: number; underflowedSlide: boolean } {
  const clamped = clampFragmentStep(plan, currentStep);
  if (clamped > 0) {
    return { step: clamped - 1, underflowedSlide: false };
  }
  return { step: 0, underflowedSlide: true };
}

export function evaluateFragmentStep(
  plan: SlideFragmentPlan,
  activeStep: number,
): FragmentEvaluation {
  const clamped = clampFragmentStep(plan, activeStep);
  const visible = new Set<string>(plan.alwaysVisibleElementIds);
  const newlyRevealed = new Set<string>();
  const hidden = new Set<string>();

  for (const step of plan.steps) {
    if (step.stepIndex <= clamped) {
      for (const id of step.targetElementIds) {
        visible.add(id);
        if (step.stepIndex === clamped) {
          newlyRevealed.add(id);
        }
      }
    }
  }

  for (const id of plan.gatedElementIds) {
    if (!visible.has(id)) {
      hidden.add(id);
    }
  }

  return {
    activeStep: clamped,
    totalSteps: plan.totalSteps,
    visibleElementIds: visible,
    newlyRevealedIds: newlyRevealed,
    hiddenElementIds: hidden,
    isComplete: clamped >= plan.totalSteps,
  };
}

export function evaluateFragmentsAtTime(
  plan: SlideFragmentPlan,
  slideTimeMs: number,
): FragmentEvaluation {
  if (plan.totalSteps === 0) {
    return evaluateFragmentStep(plan, 0);
  }
  const t = Number.isFinite(slideTimeMs) ? slideTimeMs : 0;
  let reachedStep = 0;
  for (const step of plan.steps) {
    if (t >= step.startTimeMs) {
      reachedStep = step.stepIndex;
    } else {
      break;
    }
  }
  return evaluateFragmentStep(plan, reachedStep);
}

export function getFragmentSeekTimeMs(
  plan: SlideFragmentPlan,
  targetStep: number,
  options: { settled?: boolean } = {},
): number {
  const clamped = clampFragmentStep(plan, targetStep);
  if (clamped <= 0) return 0;
  const step = plan.steps[clamped - 1];
  if (!step) return 0;
  return options.settled ? step.endTimeMs : step.startTimeMs;
}
