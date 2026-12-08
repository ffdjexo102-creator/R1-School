// ─── R1 Presentation Studio 4.0: AI Motion, Fragment & Transition Planner ─────
// Bridges declarative AI motion plans (`AiMotionPlan`) with Phase 3 contracts:
//   - `KeyframeTrack[]` via Timeline Engine `flattenNestedSequence()`
//   - `FragmentCue[]` via Fragment System (`classifyFragmentTargetKind`, `compileSlideFragments`)
//   - `TransitionSpecV4` via Transition Registry (`fade|dissolve|slide|reveal|wipe|zoom`)
// AI describes WHAT, WHEN, and HOW moves; only validated data enters IR v4 and
// runs through the deterministic WAAPI + CSS runtime & HyperFrames adapter.

import type { SlideBlueprint } from '../agent/architect';
import type { EASINGS } from '../schema';
import {
  classifyFragmentTargetKind,
  compileSlideFragments,
} from './fragment-system';
import {
  KeyframeTrackSchema,
  validatePresentationIRv4,
  type ElementV4,
  type FragmentCue,
  type KeyframeStop,
  type KeyframeTrack,
  type PresentationIRv4,
  type SlideV4,
  type TransitionSpecV4,
} from './ir';
import type { CompiledThemeSystem } from './theme-stage';
import {
  flattenNestedSequence,
  type SequenceNode,
} from './timeline-engine';
import {
  defaultTransitionRegistry,
  PROFESSIONAL_TRANSITION_IDS,
  resolveProfessionalTransitionId,
  type CompiledTransitionPlan,
  type ProfessionalTransitionId,
} from './transition-registry';
import {
  AI_MOTION_LIMITS,
  formatAiValidationFeedback,
  recoverAiMotionPlan,
  validateAiMotionPlan,
  type AiAnimationDirective,
  type AiFragmentDirective,
  type AiMotionPlan,
  type AiMotionValidationResult,
  type AiSlideMotionPlan,
  type AiValidationIssue,
} from './ai-output-validator';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STATIC_INTENT_RE = /\b(static only|no motion|no animation|disable motion)\b/i;

function sanitizeStableId(raw: string, fallback = 'item'): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 76);
  return cleaned || fallback;
}

function toLegacyEasingToken(easing: string | undefined): (typeof EASINGS)[number] {
  const norm = (easing ?? '').trim().toLowerCase();
  if (
    norm === 'linear' ||
    norm === 'ease' ||
    norm === 'ease-in' ||
    norm === 'ease-out' ||
    norm === 'ease-in-out'
  ) {
    return norm;
  }
  return 'ease-out';
}

function compareLayerOrder(a: ElementV4, b: ElementV4): number {
  return a.layerIndex - b.layerIndex || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

// ─── Professional Transition Planner ──────────────────────────────────────────

export type PresentationPacing = 'calm' | 'measured' | 'brisk';

export interface PlanSlideTransitionInput {
  slide: SlideV4;
  slideIndex: number;
  totalSlides: number;
  theme: CompiledThemeSystem;
  role?: string;
  transformationKind?: string;
  pacing?: PresentationPacing;
  rtl?: boolean;
  reducedMotion?: boolean;
  requestedKind?: string;
}

export interface PlannedSlideTransition {
  readonly transitionSpec: TransitionSpecV4;
  readonly compiledTransition: CompiledTransitionPlan;
  readonly usedFallback: boolean;
  readonly warning?: string;
  readonly rationale: string;
}

export function planSlideTransitionForAi(
  input: PlanSlideTransitionInput,
): PlannedSlideTransition {
  const {
    slide,
    slideIndex,
    totalSlides,
    theme,
    role,
    transformationKind,
    pacing = 'measured',
    rtl = false,
    reducedMotion = false,
    requestedKind,
  } = input;

  const fallbackKind = resolveProfessionalTransitionId(
    theme.motion.transitions.fallbackTransitionKind,
    'fade',
  );
  const safeFallback: ProfessionalTransitionId =
    fallbackKind === 'none' ? 'fade' : fallbackKind;

  let chosenKind: ProfessionalTransitionId | 'none';
  let usedFallback = false;
  let warning: string | undefined;
  let rationale: string;

  if (reducedMotion && theme.motion.reducedMotion === 'static') {
    chosenKind = 'none';
    rationale = 'Static reduced-motion policy selected instant no-motion transition.';
  } else if (requestedKind !== undefined) {
    const allowed = new Set<string>([...PROFESSIONAL_TRANSITION_IDS, 'none']);
    if (allowed.has(requestedKind)) {
      chosenKind = requestedKind as ProfessionalTransitionId | 'none';
      rationale = `Applied validated AI transition "${chosenKind}".`;
    } else {
      chosenKind = safeFallback;
      usedFallback = true;
      warning = `Rejected invalid transition "${requestedKind}"; safely resolved to fallback "${safeFallback}".`;
      rationale = warning;
    }
  } else if (slideIndex === 0 || role === 'cover') {
    const def = resolveProfessionalTransitionId(theme.motion.transitions.defaultKind, safeFallback);
    chosenKind = def === 'none' ? 'fade' : def;
    rationale = `Cover slide uses clean opening "${chosenKind}" aligned with "${theme.motion.profile}" profile.`;
  } else if (slideIndex === 1) {
    const c2c = resolveProfessionalTransitionId(
      theme.motion.transitions.coverToContentKind,
      'dissolve',
    );
    chosenKind = c2c === 'none' ? 'fade' : c2c;
    rationale = `Cover-to-content transition blends smoothly with "${chosenKind}".`;
  } else if (role === 'section-divider' || transformationKind === 'chapter-divider') {
    const ch = resolveProfessionalTransitionId(theme.motion.transitions.chapterBreakKind, 'reveal');
    chosenKind = ch === 'none' ? 'reveal' : ch;
    rationale = `Chapter divider punctuates deck cadence with "${chosenKind}".`;
  } else if (
    role === 'timeline' ||
    role === 'process' ||
    transformationKind === 'chronological-timeline' ||
    transformationKind === 'process-pipeline'
  ) {
    chosenKind = 'slide';
    rationale = `Sequential narrative (${role ?? transformationKind}) advances along ${rtl ? 'RTL' : 'LTR'} axis with "slide".`;
  } else if (role === 'comparison' || transformationKind === 'comparative-matrix') {
    chosenKind = 'wipe';
    rationale = 'Comparative view contrasts options crisply with directional "wipe".';
  } else if (
    role === 'data-chart' ||
    role === 'kpi-metrics' ||
    role === 'infographic' ||
    transformationKind === 'quantitative-chart' ||
    transformationKind === 'system-architecture'
  ) {
    chosenKind =
      theme.motion.profile === 'keynote-crisp' || theme.motion.profile === 'kinetic-bold'
        ? 'zoom'
        : 'dissolve';
    rationale = `Analytical evidence pairs with understated "${chosenKind}" focus settle.`;
  } else if (slideIndex === totalSlides - 1 || role === 'conclusion' || role === 'quote-statement') {
    chosenKind = 'reveal';
    rationale = 'Closing/rhetorical beat settles cleanly using shutter "reveal".';
  } else {
    const baseDef = resolveProfessionalTransitionId(theme.motion.transitions.defaultKind, safeFallback);
    chosenKind = baseDef === 'none' ? 'fade' : baseDef;
    rationale = `Body slide maintains calm continuity with theme default "${chosenKind}".`;
  }

  const paceFactor = pacing === 'brisk' ? 0.8 : pacing === 'calm' ? 1.15 : 1;
  const durationMs =
    chosenKind === 'none'
      ? 0
      : Math.max(150, Math.min(900, Math.round(theme.motion.durationsMs.transition * paceFactor)));

  const transitionSpec: TransitionSpecV4 = {
    kind: chosenKind,
    runtime: 'waapi',
    durationMs,
    easing: toLegacyEasingToken(theme.motion.easings.standard),
    fallbackTransitionKind: safeFallback,
  };

  const compiledTransition = defaultTransitionRegistry.resolve(
    {
      transition: chosenKind,
      transitionSpec,
    },
    {
      motion: theme.motion,
      direction: 'forward',
      rtl,
      reducedMotion,
    },
  );

  return {
    transitionSpec,
    compiledTransition,
    usedFallback,
    ...(warning ? { warning } : {}),
    rationale,
  };
}

// ─── Intelligent Fragment Planner ─────────────────────────────────────────────

export interface PlanSlideFragmentsInput {
  slide: SlideV4;
  theme: CompiledThemeSystem;
  blueprintSlide?: SlideBlueprint;
  staticRequested?: boolean;
}

function fragmentPriorityScore(el: ElementV4): number {
  const cat = classifyFragmentTargetKind(el.kind);
  if (el.kind === 'heading' || el.kind === 'slide-title') return 0;
  if (el.kind === 'subheading' || el.kind === 'label' || el.kind === 'header') return 1;
  if (cat === 'list') return 2;
  if (cat === 'text') return 3;
  if (cat === 'chart') return 4;
  if (cat === 'diagram') return 5;
  if (cat === 'image') return 6;
  return 7;
}

export function planSlideFragmentsForAi(
  input: PlanSlideFragmentsInput,
): { mode: 'auto' | 'manual'; fragments: AiFragmentDirective[] } {
  const { slide, theme, staticRequested = false } = input;
  if (staticRequested || slide.animation?.reducedMotion === 'static') {
    return { mode: 'auto', fragments: [] };
  }

  const existingExplicit = slide.animation?.fragments ?? [];
  if (existingExplicit.length > 0) {
    return {
      mode: slide.buildMode ?? 'manual',
      fragments: existingExplicit.map((f) => ({
        id: f.id,
        index: f.index,
        ...(f.label ? { label: f.label } : {}),
        timeMs: f.timeMs,
        trigger: f.trigger ?? 'onClick',
        targetElementIds: f.targetElementIds,
      })),
    };
  }

  // Preserve legacy v3 `buildMode: 'manual'` sequences deterministically via FragmentSystem
  if (slide.buildMode === 'manual') {
    const legacyPlan = compileSlideFragments(slide, theme.motion);
    return {
      mode: 'manual',
      fragments: legacyPlan.steps.map((step, idx) => ({
        id: sanitizeStableId(`frag-${slide.id}-${idx + 1}`),
        index: idx,
        label: step.label,
        timeMs: step.startTimeMs,
        trigger: idx === 0 ? 'onClick' : step.trigger,
        targetElementIds: [...step.targetElementIds],
      })),
    };
  }

  const visible = slide.elements.filter((el) => !el.hidden);
  if (visible.length < 2) {
    return { mode: 'auto', fragments: [] };
  }

  // Group multi-element reveals so headings enter cleanly, groups appear together,
  // lists/charts/diagrams step sequentially, and companion images pair withPrevious.
  const ordered = [...visible].sort(
    (a, b) => fragmentPriorityScore(a) - fragmentPriorityScore(b) || compareLayerOrder(a, b),
  );

  const unitBuckets: Array<{
    key: string;
    label: string;
    category: ReturnType<typeof classifyFragmentTargetKind>;
    targetIds: string[];
    groupId?: string;
  }> = [];
  const consumed = new Set<string>();
  const groupById = new Map(slide.groups.map((g) => [g.id, g]));

  for (const el of ordered) {
    if (consumed.has(el.id)) continue;

    if (el.groupId && groupById.has(el.groupId)) {
      const grp = groupById.get(el.groupId)!;
      const validMembers = grp.children.filter((cid) =>
        visible.some((v) => v.id === cid && !consumed.has(cid)),
      );
      if (validMembers.length > 0) {
        validMembers.forEach((cid) => consumed.add(cid));
        unitBuckets.push({
          key: `grp-${grp.id}`,
          label: 'Grouped reveal',
          category: classifyFragmentTargetKind(el.kind),
          targetIds: validMembers,
          groupId: grp.id,
        });
        continue;
      }
    }

    consumed.add(el.id);
    const cat = classifyFragmentTargetKind(el.kind);
    unitBuckets.push({
      key: el.id,
      label:
        cat === 'list'
          ? 'Bullet sequence'
          : cat === 'chart'
            ? 'Chart evidence'
            : cat === 'diagram'
              ? 'Diagram structure'
              : cat === 'image'
                ? 'Visual anchor'
                : 'Supporting copy',
      category: cat,
      targetIds: [el.id],
    });
  }

  if (unitBuckets.length <= 1) {
    return { mode: 'auto', fragments: [] };
  }

  const stepDuration = theme.motion.durationsMs.normal;
  const stagger = theme.motion.staggerMs;
  const directives: AiFragmentDirective[] = [];
  let cursorMs = 0;

  for (let idx = 0; idx < unitBuckets.length && idx < AI_MOTION_LIMITS.maxFragmentsPerSlide; idx += 1) {
    const unit = unitBuckets[idx];
    const trigger: AiFragmentDirective['trigger'] =
      idx === 0
        ? 'onClick'
        : unit.category === 'image' && idx >= 2
          ? 'withPrevious'
          : unit.category === 'text' && idx === 1
            ? 'afterPrevious'
            : 'onClick';

    const timeMs =
      idx === 0
        ? 0
        : trigger === 'withPrevious'
          ? cursorMs
          : cursorMs + stepDuration + stagger;

    directives.push({
      id: sanitizeStableId(`frag-${slide.id}-${idx + 1}`),
      index: idx,
      label: unit.label,
      timeMs,
      trigger,
      targetElementIds: unit.targetIds,
      ...(unit.groupId ? { groupId: unit.groupId } : {}),
    });

    if (trigger !== 'withPrevious') {
      cursorMs = timeMs;
    }
  }

  return {
    mode: directives.length > 1 ? 'manual' : 'auto',
    fragments: directives,
  };
}

// ─── Preset Stops & Nested Sequence Compilation ───────────────────────────────

function buildStopsForAiPreset(
  preset: string,
  kind: AiAnimationDirective['kind'],
): KeyframeStop[] {
  if (kind === 'emphasis') {
    if (preset === 'highlight') {
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 1 }] },
        { offset: 0.5, properties: [{ prop: 'opacity', value: 0.78 }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 1 }] },
      ];
    }
    if (preset === 'subtle-lift') {
      return [
        { offset: 0, properties: [{ prop: 'transform', value: 'translateY(0px)' }] },
        { offset: 0.5, properties: [{ prop: 'transform', value: 'translateY(-6px)' }] },
        { offset: 1, properties: [{ prop: 'transform', value: 'translateY(0px)' }] },
      ];
    }
    return [
      { offset: 0, properties: [{ prop: 'transform', value: 'scale(1)' }] },
      { offset: 0.5, properties: [{ prop: 'transform', value: 'scale(1.035)' }] },
      { offset: 1, properties: [{ prop: 'transform', value: 'scale(1)' }] },
    ];
  }

  if (kind === 'exit') {
    if (preset === 'slide-down') {
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 1 }, { prop: 'transform', value: 'translateY(0px)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 0 }, { prop: 'transform', value: 'translateY(28px)' }] },
      ];
    }
    if (preset === 'zoom-out') {
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 1 }, { prop: 'transform', value: 'scale(1)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 0 }, { prop: 'transform', value: 'scale(0.92)' }] },
      ];
    }
    if (preset === 'wipe-out') {
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 1 }, { prop: 'clipPath', value: 'inset(0 0% 0 0%)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 0 }, { prop: 'clipPath', value: 'inset(0 0% 0 100%)' }] },
      ];
    }
    return [
      { offset: 0, properties: [{ prop: 'opacity', value: 1 }] },
      { offset: 1, properties: [{ prop: 'opacity', value: 0 }] },
    ];
  }

  // Entrances
  switch (preset) {
    case 'slide-up':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 0 }, { prop: 'transform', value: 'translateY(24px)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 1 }, { prop: 'transform', value: 'translateY(0px)' }] },
      ];
    case 'slide-left':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 0 }, { prop: 'transform', value: 'translateX(36px)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 1 }, { prop: 'transform', value: 'translateX(0px)' }] },
      ];
    case 'slide-right':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 0 }, { prop: 'transform', value: 'translateX(-36px)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 1 }, { prop: 'transform', value: 'translateX(0px)' }] },
      ];
    case 'zoom':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 0 }, { prop: 'transform', value: 'scale(0.94)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 1 }, { prop: 'transform', value: 'scale(1)' }] },
      ];
    case 'wipe':
    case 'reveal':
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 0.92 }, { prop: 'clipPath', value: 'inset(0 100% 0 0)' }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 1 }, { prop: 'clipPath', value: 'inset(0 0% 0 0%)' }] },
      ];
    case 'fade':
    default:
      return [
        { offset: 0, properties: [{ prop: 'opacity', value: 0 }] },
        { offset: 1, properties: [{ prop: 'opacity', value: 1 }] },
      ];
  }
}

export function directiveToKeyframeTracks(
  directive: AiAnimationDirective,
  theme: CompiledThemeSystem,
  anchorStartMs = 0,
): KeyframeTrack[] {
  const defaultDur =
    directive.kind === 'emphasis'
      ? theme.motion.durationsMs.fast
      : directive.kind === 'exit'
        ? theme.motion.durationsMs.fast
        : theme.motion.durationsMs.normal;
  const durationMs = Math.max(0, directive.durationMs ?? defaultDur);
  const staggerMs = Math.max(0, directive.staggerMs ?? theme.motion.staggerMs);
  const easing =
    directive.easing ??
    (directive.kind === 'exit' ? theme.motion.easings.exit : theme.motion.easings.enter);
  const stops =
    directive.stops && directive.stops.length > 0
      ? directive.stops
      : buildStopsForAiPreset(directive.preset, directive.kind);

  const children: KeyframeTrack[] = directive.targetIds.map((targetId, idx) =>
    KeyframeTrackSchema.parse({
      id: sanitizeStableId(`${directive.id}_${idx}_${targetId}`),
      targetId,
      runtime: 'waapi',
      startMs: 0,
      delayMs: 0,
      durationMs,
      iterations: Math.min(AI_MOTION_LIMITS.maxIterations, directive.iterations ?? 1),
      fillMode: directive.fillMode ?? (directive.kind === 'emphasis' ? 'none' : 'forwards'),
      easing,
      stops: stops.map((s) => ({
        offset: s.offset,
        properties: s.properties.map((p) => ({ ...p })),
        ...(s.easing ? { easing: s.easing } : {}),
      })),
    }),
  );

  const node: SequenceNode = {
    id: sanitizeStableId(`seq-${directive.id}`),
    mode: directive.mode === 'sequential' ? 'sequential' : 'parallel',
    delayMs: Math.max(0, anchorStartMs, (directive.startMs ?? 0) + (directive.delayMs ?? 0)),
    staggerMs: directive.mode === 'parallel' ? 0 : staggerMs,
    children,
  };

  const flattened = flattenNestedSequence(node, 0);
  return flattened.map((t) =>
    KeyframeTrackSchema.parse({
      id: t.id,
      targetId: t.targetId,
      runtime: t.runtime,
      startMs: t.startMs,
      delayMs: t.delayMs,
      durationMs: t.durationMs,
      iterations: t.iterations,
      fillMode: t.fillMode,
      easing: t.easing,
      stops: [...t.stops],
    }),
  );
}

// ─── Deterministic Motion Plan Synthesis ──────────────────────────────────────

export interface BuildDeterministicMotionPlanInput {
  doc: PresentationIRv4;
  theme: CompiledThemeSystem;
  blueprint?: { slides: readonly SlideBlueprint[] };
  intent?: string;
  rtl?: boolean;
  reducedMotion?: boolean;
  pacing?: PresentationPacing;
}

export function buildDeterministicAiMotionPlan(
  input: BuildDeterministicMotionPlanInput,
): AiMotionPlan {
  const {
    doc,
    theme,
    blueprint,
    intent = '',
    rtl = false,
    reducedMotion = false,
    pacing = 'measured',
  } = input;

  const staticRequested =
    STATIC_INTENT_RE.test(intent) ||
    (reducedMotion && theme.motion.reducedMotion === 'static');

  const visibleSlides = doc.slides.filter((s) => !s.hidden);
  const bpSlideByNumber = new Map(
    (blueprint?.slides ?? []).map((s) => [s.slideNumber, s]),
  );

  const slides: AiSlideMotionPlan[] = visibleSlides.map((slide, idx) => {
    const bpSlide = bpSlideByNumber.get(idx + 1);
    const role = bpSlide?.role ?? slide.narrative?.role;
    const trPlanned = planSlideTransitionForAi({
      slide,
      slideIndex: idx,
      totalSlides: visibleSlides.length,
      theme,
      role,
      transformationKind: bpSlide?.transformationKind,
      pacing,
      rtl,
      reducedMotion,
    });

    const fragPlanned = planSlideFragmentsForAi({
      slide,
      theme,
      blueprintSlide: bpSlide,
      staticRequested,
    });

    if (staticRequested) {
      return {
        slideId: slide.id,
        reducedMotion: 'static',
        durationMs: Math.max(2500, slide.scene?.durationMs ?? slide.animation?.durationMs ?? 4500),
        transition: {
          kind: 'none',
          durationMs: 0,
          direction: 'forward',
          rtl,
          fallbackKind: 'fade',
          rationale: 'Static motion disabled animations per policy/intent.',
        },
        fragments: [],
        animations: [],
        tracks: [],
      };
    }

    const directives: AiAnimationDirective[] = [];
    const visibleEls = slide.elements.filter((el) => !el.hidden).sort(compareLayerOrder);

    // Map each element to its governing fragment timestamp if fragments exist
    const fragByElement = new Map<string, AiFragmentDirective>();
    for (const f of fragPlanned.fragments) {
      for (const tid of f.targetElementIds) {
        if (!fragByElement.has(tid)) fragByElement.set(tid, f);
      }
    }

    // Group elements cleanly into hero/headline, list/bullets, data/diagram, images
    const leadTitles = visibleEls.filter(
      (e) => e.kind === 'heading' || e.kind === 'slide-title' || e.kind === 'subheading',
    );
    const lists = visibleEls.filter((e) => e.kind === 'list' || e.kind === 'numbered-list');
    const dataOrDiagrams = visibleEls.filter((e) => {
      const cat = classifyFragmentTargetKind(e.kind);
      return cat === 'chart' || cat === 'diagram';
    });
    const mediaEls = visibleEls.filter((e) => classifyFragmentTargetKind(e.kind) === 'image');
    const assigned = new Set<string>([
      ...leadTitles.map((e) => e.id),
      ...lists.map((e) => e.id),
      ...dataOrDiagrams.map((e) => e.id),
      ...mediaEls.map((e) => e.id),
    ]);
    const otherBody = visibleEls.filter((e) => !assigned.has(e.id));

    const durNormal = reducedMotion ? Math.min(160, theme.motion.durationsMs.normal) : theme.motion.durationsMs.normal;
    const durFast = reducedMotion ? Math.min(140, theme.motion.durationsMs.fast) : theme.motion.durationsMs.fast;
    const stagger = reducedMotion ? 0 : theme.motion.staggerMs;

    if (leadTitles.length > 0) {
      directives.push({
        id: sanitizeStableId(`ent_head_${slide.id}`),
        kind: 'entrance',
        targetIds: leadTitles.map((e) => e.id),
        preset: reducedMotion ? 'fade' : idx === 0 ? 'slide-up' : 'fade',
        mode: 'parallel',
        startMs: fragByElement.get(leadTitles[0].id)?.timeMs ?? 0,
        durationMs: durNormal,
        easing: theme.motion.easings.enter,
        fillMode: 'forwards',
        ...(fragByElement.get(leadTitles[0].id) ? { fragmentId: fragByElement.get(leadTitles[0].id)!.id } : {}),
        rationale: 'Lead headline enters first to anchor hierarchy.',
      });
    }

    if (lists.length > 0) {
      const startAt =
        fragByElement.get(lists[0].id)?.timeMs ??
        (leadTitles.length > 0 ? stagger : 0);
      directives.push({
        id: sanitizeStableId(`ent_list_${slide.id}`),
        kind: 'entrance',
        targetIds: lists.map((e) => e.id),
        preset: reducedMotion ? 'fade' : 'slide-up',
        mode: 'sequential',
        startMs: startAt,
        durationMs: durNormal,
        staggerMs: stagger,
        easing: theme.motion.easings.enter,
        fillMode: 'forwards',
        ...(fragByElement.get(lists[0].id) ? { fragmentId: fragByElement.get(lists[0].id)!.id } : {}),
        rationale: 'Sequential progressive reveal matches bullet reading rhythm.',
      });
    }

    if (dataOrDiagrams.length > 0) {
      const startAt =
        fragByElement.get(dataOrDiagrams[0].id)?.timeMs ??
        (leadTitles.length > 0 ? stagger * 2 : 0);
      directives.push({
        id: sanitizeStableId(`ent_data_${slide.id}`),
        kind: 'entrance',
        targetIds: dataOrDiagrams.map((e) => e.id),
        preset: reducedMotion ? 'fade' : theme.motion.profile === 'data-precision' ? 'wipe' : 'zoom',
        mode: 'staggered',
        startMs: startAt,
        durationMs: durNormal,
        staggerMs: stagger,
        easing: theme.motion.easings.enter,
        fillMode: 'forwards',
        ...(fragByElement.get(dataOrDiagrams[0].id)
          ? { fragmentId: fragByElement.get(dataOrDiagrams[0].id)!.id }
          : {}),
        rationale: 'Staggered chart/diagram appearance keeps quantitative layout crisp.',
      });

      // Subtle emphasis on primary KPI / chart without overlapping its entrance
      const anchorMetric = dataOrDiagrams.find((e) => e.kind === 'stat-card' || e.kind === 'metric' || e.kind === 'bar-chart');
      if (anchorMetric && !reducedMotion) {
        const empStart = startAt + dataOrDiagrams.length * stagger + durNormal + 120;
        directives.push({
          id: sanitizeStableId(`emp_kpi_${slide.id}`),
          kind: 'emphasis',
          targetIds: [anchorMetric.id],
          preset: 'pulse',
          mode: 'parallel',
          startMs: empStart,
          durationMs: durFast,
          iterations: 1,
          fillMode: 'none',
          rationale: 'Single restrained focal pulse highlights key metric.',
        });
      }
    }

    if (mediaEls.length > 0) {
      const startAt =
        fragByElement.get(mediaEls[0].id)?.timeMs ??
        (leadTitles.length > 0 ? stagger : 0);
      directives.push({
        id: sanitizeStableId(`ent_media_${slide.id}`),
        kind: 'entrance',
        targetIds: mediaEls.map((e) => e.id),
        preset: reducedMotion ? 'fade' : 'reveal',
        mode: 'parallel',
        startMs: startAt,
        durationMs: durNormal,
        easing: theme.motion.easings.enter,
        fillMode: 'forwards',
        ...(fragByElement.get(mediaEls[0].id) ? { fragmentId: fragByElement.get(mediaEls[0].id)!.id } : {}),
      });
    }

    if (otherBody.length > 0) {
      const startAt =
        fragByElement.get(otherBody[0].id)?.timeMs ??
        (leadTitles.length > 0 ? stagger : 0);
      directives.push({
        id: sanitizeStableId(`ent_body_${slide.id}`),
        kind: 'entrance',
        targetIds: otherBody.map((e) => e.id),
        preset: 'fade',
        mode: 'staggered',
        startMs: startAt,
        durationMs: durNormal,
        staggerMs: stagger,
        easing: theme.motion.easings.enter,
        fillMode: 'forwards',
        ...(fragByElement.get(otherBody[0].id) ? { fragmentId: fragByElement.get(otherBody[0].id)!.id } : {}),
      });
    }

    const explicitTracks = slide.animation?.tracks ?? [];
    const maxFragEnd = fragPlanned.fragments.reduce((m, f) => Math.max(m, f.timeMs + durNormal), 0);
    const slideDur = Math.max(
      slide.animation?.durationMs ?? 0,
      slide.scene?.durationMs ?? 0,
      maxFragEnd,
      4000,
    );

    return {
      slideId: slide.id,
      reducedMotion: reducedMotion ? theme.motion.reducedMotion : slide.animation?.reducedMotion ?? theme.motion.reducedMotion,
      durationMs: Math.min(AI_MOTION_LIMITS.maxSlideDurationMs, slideDur),
      transition: {
        kind: trPlanned.transitionSpec.kind,
        durationMs: trPlanned.transitionSpec.durationMs,
        easing: trPlanned.compiledTransition.easing,
        direction: 'forward',
        rtl,
        fallbackKind: resolveProfessionalTransitionId(
          trPlanned.transitionSpec.fallbackTransitionKind,
          'fade',
        ) as ProfessionalTransitionId,
        rationale: trPlanned.rationale,
      },
      fragments: fragPlanned.fragments,
      animations: directives,
      tracks: explicitTracks,
    };
  });

  return {
    planVersion: '4.0.0',
    themeId: theme.metadata.id,
    motionProfile: theme.motion.profile,
    reducedMotionRespect: true,
    slides,
  };
}

// ─── Compiler: AiMotionPlan -> IR v4 Slide Animation Metadata ─────────────────

export function compileAiMotionPlanToIRv4(
  doc: PresentationIRv4,
  plan: AiMotionPlan,
  theme: CompiledThemeSystem,
  options: { reducedMotion?: boolean; rtl?: boolean } = {},
): PresentationIRv4 {
  const slidePlanMap = new Map(plan.slides.map((s) => [s.slideId, s]));

  const nextSlides: SlideV4[] = doc.slides.map((slide, idx) => {
    const sp = slidePlanMap.get(slide.id);
    if (!sp) return slide;

    const fragMap = new Map(sp.fragments.map((f) => [f.id, f]));
    const compiledTracks: KeyframeTrack[] = [...(sp.tracks ?? [])];

    for (const dir of sp.animations) {
      const anchorMs = dir.fragmentId ? (fragMap.get(dir.fragmentId)?.timeMs ?? 0) : 0;
      const tracksFromDir = directiveToKeyframeTracks(dir, theme, anchorMs);
      compiledTracks.push(...tracksFromDir);
    }

    const irFragments: FragmentCue[] = sp.fragments.map((f) => ({
      id: f.id,
      index: f.index,
      ...(f.label ? { label: f.label } : {}),
      timeMs: f.timeMs,
      trigger: f.trigger,
      targetElementIds: [...f.targetElementIds],
    }));

    const trPlanned = planSlideTransitionForAi({
      slide,
      slideIndex: idx,
      totalSlides: doc.slides.length,
      theme,
      requestedKind: sp.transition?.kind,
      rtl: sp.transition?.rtl ?? options.rtl,
      reducedMotion: options.reducedMotion,
    });

    const maxTrackEnd = compiledTracks.reduce(
      (m, t) => Math.max(m, t.startMs + t.delayMs + t.durationMs * t.iterations),
      0,
    );
    const maxFragEnd = irFragments.reduce((m, f) => Math.max(m, f.timeMs + theme.motion.durationsMs.normal), 0);
    const durationMs = Math.max(
      sp.durationMs ?? 0,
      slide.scene?.durationMs ?? 0,
      maxTrackEnd,
      maxFragEnd,
      trPlanned.transitionSpec.durationMs,
    );

    const buildMode: 'auto' | 'manual' =
      irFragments.length > 0 ? 'manual' : slide.buildMode;

    return {
      ...slide,
      transition: trPlanned.transitionSpec.kind,
      transitionDuration: trPlanned.transitionSpec.durationMs / 1000,
      transitionEasing: trPlanned.transitionSpec.easing,
      transitionSpec: sp.transition?.durationMs !== undefined
        ? { ...trPlanned.transitionSpec, durationMs: Math.round(sp.transition.durationMs) }
        : trPlanned.transitionSpec,
      buildMode,
      animation: {
        runtime: slide.scene?.engine === 'hyperframes' ? 'hyperframes-seekable' : 'waapi-css',
        durationMs,
        reducedMotion: sp.reducedMotion ?? slide.animation?.reducedMotion ?? theme.motion.reducedMotion,
        fragments: irFragments,
        tracks: compiledTracks,
      },
    };
  });

  return {
    ...doc,
    slides: nextSlides,
  };
}

// ─── Unified End-to-End Motion Planning Coordinator ───────────────────────────

export type PlanAndApplyMotionResult =
  | {
      readonly ok: true;
      readonly doc: PresentationIRv4;
      readonly appliedPlan: AiMotionPlan;
      readonly validation: AiMotionValidationResult;
      readonly recoveryApplied: boolean;
      readonly appliedRepairs: readonly string[];
      readonly rejectedUnsafePayload: boolean;
    }
  | {
      readonly ok: false;
      readonly issues: readonly AiValidationIssue[];
      readonly validationFeedback: string;
    };

export function planAndApplyStudio4Motion(input: {
  doc: PresentationIRv4;
  theme: CompiledThemeSystem;
  blueprint?: { slides: readonly SlideBlueprint[] };
  intent?: string;
  aiPlan?: unknown;
  rtl?: boolean;
  reducedMotion?: boolean;
  pacing?: PresentationPacing;
  allowRecovery?: boolean;
}): PlanAndApplyMotionResult {
  const staticRequested = STATIC_INTENT_RE.test(input.intent ?? '');

  const fallbackPlan = buildDeterministicAiMotionPlan({
    doc: input.doc,
    theme: input.theme,
    blueprint: input.blueprint,
    intent: input.intent,
    rtl: input.rtl,
    reducedMotion: input.reducedMotion,
    pacing: input.pacing,
  });

  let finalPlan: AiMotionPlan;
  let validation: AiMotionValidationResult;
  let recoveryApplied = false;
  let appliedRepairs: readonly string[] = [];
  let rejectedUnsafePayload = false;

  if (input.aiPlan !== undefined) {
    const initialCheck = validateAiMotionPlan(input.aiPlan, input.doc, input.theme, {
      reducedMotion: input.reducedMotion,
      staticRequested,
    });
    if (initialCheck.valid && initialCheck.plan) {
      finalPlan = initialCheck.plan;
      validation = initialCheck;
    } else if (input.allowRecovery === false) {
      return {
        ok: false,
        issues: initialCheck.issues,
        validationFeedback: formatAiValidationFeedback(initialCheck.issues),
      };
    } else {
      const recovered = recoverAiMotionPlan(input.aiPlan, input.doc, input.theme, {
        reducedMotion: input.reducedMotion,
        staticRequested,
        fallbackPlan,
      });
      finalPlan = recovered.recoveredPlan;
      validation = recovered.validation;
      recoveryApplied = recovered.recoveryApplied;
      appliedRepairs = recovered.appliedRepairs;
      rejectedUnsafePayload = recovered.rejectedUnsafePayload;
    }
  } else {
    finalPlan = fallbackPlan;
    validation = validateAiMotionPlan(finalPlan, input.doc, input.theme, {
      reducedMotion: input.reducedMotion,
      staticRequested,
    });
  }

  if (!validation.valid) {
    return {
      ok: false,
      issues: validation.issues,
      validationFeedback: formatAiValidationFeedback(validation.issues),
    };
  }

  const nextDoc = compileAiMotionPlanToIRv4(input.doc, finalPlan, input.theme, {
    reducedMotion: input.reducedMotion,
    rtl: input.rtl,
  });

  const irCheck = validatePresentationIRv4(nextDoc);
  if (!irCheck.valid) {
    const irIssues: AiValidationIssue[] = irCheck.issues.map((iss) => ({
      code: 'schema_invalid',
      severity: 'error',
      path: iss.path,
      message: `Compiled IR v4 validation failed: ${iss.message}`,
    }));
    return {
      ok: false,
      issues: irIssues,
      validationFeedback: formatAiValidationFeedback(irIssues),
    };
  }

  return {
    ok: true,
    doc: nextDoc,
    appliedPlan: finalPlan,
    validation,
    recoveryApplied,
    appliedRepairs,
    rejectedUnsafePayload,
  };
}
