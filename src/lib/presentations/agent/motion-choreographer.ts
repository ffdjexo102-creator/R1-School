/**
 * R1 Presentation Design Engine — Purposeful Motion Choreography System.
 *
 * Coordinates purposeful, finite-settling entrance choreography (<= 1.2s total)
 * and intentional DeckCraft slide transitions matched to composition structure
 * and domain energy. Never emits `infinite` loops.
 */

import type { CompositionBlueprintId } from './slide-composer';
import type { VisualTransformationKind } from './content-transformer';

export type MotionProfileId =
  | 'editorial-stagger'
  | 'diagram-construction'
  | 'timeline-progression'
  | 'data-instrument'
  | 'spatial-sweep'
  | 'cinematic-statement';

export type DeckTransitionKind =
  | 'fade'
  | 'reveal'
  | 'morph'
  | 'push'
  | 'split'
  | 'wipe'
  | 'zoom'
  | 'slide';

export interface SlideChoreographySpec {
  profile: MotionProfileId;
  transitionKind: DeckTransitionKind;
  transitionDurationSec: number;
  summary: string;
}

const PROFILE_BY_COMPOSITION: Record<CompositionBlueprintId, MotionProfileId> = {
  'cinematic-asymmetric-hero': 'cinematic-statement',
  'editorial-poster-cover': 'editorial-stagger',
  'split-60-40-diagram': 'diagram-construction',
  'split-42-58-showcase': 'editorial-stagger',
  'layered-architecture-stage': 'diagram-construction',
  'chronological-ribbon-stage': 'timeline-progression',
  'structured-comparison-lanes': 'editorial-stagger',
  'data-story-canvas': 'data-instrument',
  'process-flow-pipeline': 'diagram-construction',
  'network-constellation-stage': 'diagram-construction',
  'spatial-atlas-composition': 'spatial-sweep',
  'asymmetric-bento-mosaic': 'editorial-stagger',
  'typographic-manifesto-band': 'cinematic-statement',
  'visual-metaphor-spotlight': 'diagram-construction',
  'chapter-monument-divider': 'cinematic-statement',
  'synthesis-closing-matrix': 'editorial-stagger',
};

const PROFILE_SUMMARY: Record<MotionProfileId, string> = {
  'editorial-stagger': 'Masked headline rise (0.1s), optical rule sweep (0.18s), staggered pillar settle (0.24s–0.48s), finite 1x both',
  'diagram-construction': 'Anchor thesis enters first, SVG stroke connectors draw progressively (0.26s–1.1s), node cards pop into alignment',
  'timeline-progression': 'Chronological axis extends left-to-right followed by sequential era node entrances settling into final state',
  'data-instrument': 'Lead metric locks first while quantitative bars/strokes extend crisply over 0.65s easing curve',
  'spatial-sweep': 'Coordinate canvas lands smoothly before regional vector paths trace connections across zones',
  'cinematic-statement': 'Masked display headline reveal followed by thesis hairline and secondary artwork frame settle',
};

export function selectMotionProfile(
  composition: CompositionBlueprintId,
  transformationKind: VisualTransformationKind,
  slideNumber: number,
): MotionProfileId {
  if (PROFILE_BY_COMPOSITION[composition]) return PROFILE_BY_COMPOSITION[composition];
  if (transformationKind === 'chronological-timeline') return 'timeline-progression';
  if (transformationKind === 'quantitative-chart') return 'data-instrument';
  if (transformationKind === 'spatial-map') return 'spatial-sweep';
  if (slideNumber === 1) return 'cinematic-statement';
  return 'editorial-stagger';
}

export function selectSlideTransition(
  slideNumber: number,
  totalSlides: number,
  role?: string,
  transformationKind?: VisualTransformationKind,
): { transition: DeckTransitionKind; duration: number } {
  if (slideNumber === 1 || role === 'cover') {
    return { transition: 'fade', duration: 0.55 };
  }
  if (slideNumber === totalSlides || role === 'conclusion' || transformationKind === 'chapter-divider') {
    return { transition: 'reveal', duration: 0.6 };
  }
  if (transformationKind === 'conceptual-metaphor' || transformationKind === 'typographic-statement') {
    return { transition: 'zoom', duration: 0.58 };
  }
  if (transformationKind === 'quantitative-chart') {
    return { transition: 'wipe', duration: 0.52 };
  }
  if (transformationKind === 'chronological-timeline' || transformationKind === 'process-pipeline') {
    return { transition: 'push', duration: 0.55 };
  }
  if (transformationKind === 'comparative-matrix') {
    return { transition: 'split', duration: 0.55 };
  }
  if (transformationKind === 'system-architecture' || transformationKind === 'network-topology') {
    return { transition: 'morph', duration: 0.55 };
  }
  if (transformationKind === 'editorial-showcase' || transformationKind === 'spatial-map') {
    return { transition: 'slide', duration: 0.52 };
  }
  return { transition: 'fade', duration: 0.5 };
}

export function describeSlideChoreography(
  composition: CompositionBlueprintId,
  transformationKind: VisualTransformationKind,
  slideNumber: number,
  totalSlides: number,
  role?: string,
): SlideChoreographySpec {
  const profile = selectMotionProfile(composition, transformationKind, slideNumber);
  const tr = selectSlideTransition(slideNumber, totalSlides, role, transformationKind);
  return {
    profile,
    transitionKind: tr.transition,
    transitionDurationSec: tr.duration,
    summary: PROFILE_SUMMARY[profile],
  };
}

/**
 * Emit optional scene-scoped choreography CSS accents (100% finite, `both` fill-mode,
 * safe inside `sanitizeCustomCss`, never triggering `UNBOUNDED_ANIMATION_RE`).
 */
export function buildMotionCssForScene(profile: MotionProfileId): string {
  if (profile === 'timeline-progression') {
    return [
      `.r1-timeline-axis-line { transform-origin: left center; animation: r1ScaleX 0.72s cubic-bezier(0.22, 1, 0.36, 1) 0.16s 1 both; }`,
      `.r1-chevron-col { animation: r1ChevronIn 0.56s cubic-bezier(0.22, 1, 0.36, 1) both; }`,
    ].join('\n');
  }
  if (profile === 'data-instrument') {
    return [
      `.r1-metric-hero { animation: r1MaskReveal 0.52s cubic-bezier(0.22, 1, 0.36, 1) 0.16s 1 both; }`,
      `.r1-kpi-circle { animation: r1WaveRise 0.58s cubic-bezier(0.22, 1, 0.36, 1) 0.22s 1 both; }`,
    ].join('\n');
  }
  if (profile === 'cinematic-statement') {
    return [
      `.r1-circle-photo { animation: r1ClipCircle 0.74s cubic-bezier(0.22, 1, 0.36, 1) 0.12s 1 both; }`,
      `.r1-diag-mask { animation: r1ClipDiag 0.74s cubic-bezier(0.22, 1, 0.36, 1) 0.14s 1 both; }`,
    ].join('\n');
  }
  if (profile === 'diagram-construction') {
    return [
      `.r1-num-pill { animation: r1WaveRise 0.52s cubic-bezier(0.22, 1, 0.36, 1) both; }`,
      `.r1-service-card { animation: r1WaveRise 0.5s cubic-bezier(0.22, 1, 0.36, 1) both; }`,
    ].join('\n');
  }
  return `.r1-card { animation: r1WaveRise 0.52s cubic-bezier(0.22, 1, 0.36, 1) both; }`;
}
