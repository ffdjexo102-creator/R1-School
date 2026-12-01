/**
 * R1 Presentation Design Engine — Creative Slide Composition Engine.
 *
 * Assigns distinct, non-repeating spatial architectures across a presentation
 * rather than stamping consecutive cards-below-header templates. Enforces
 * adjacent visual-balance alternation and aligns each composition to the
 * slide's underlying `VisualTransformationKind`.
 */

import type { ArtDirectedDesignSystem } from './design-system';
import type { VisualTransformationKind } from './content-transformer';

export type CompositionBlueprintId =
  | 'cinematic-asymmetric-hero'
  | 'editorial-poster-cover'
  | 'split-60-40-diagram'
  | 'split-42-58-showcase'
  | 'layered-architecture-stage'
  | 'chronological-ribbon-stage'
  | 'structured-comparison-lanes'
  | 'data-story-canvas'
  | 'process-flow-pipeline'
  | 'network-constellation-stage'
  | 'spatial-atlas-composition'
  | 'asymmetric-bento-mosaic'
  | 'typographic-manifesto-band'
  | 'visual-metaphor-spotlight'
  | 'chapter-monument-divider'
  | 'synthesis-closing-matrix';

export type FocalBalance = 'left-heavy' | 'right-heavy' | 'full-span' | 'mosaic' | 'centered-monument';

export interface CompositionBlueprintSpec {
  id: CompositionBlueprintId;
  layoutFamily: string;
  focalBalance: FocalBalance;
  description: string;
}

export const COMPOSITION_BLUEPRINTS: Record<CompositionBlueprintId, CompositionBlueprintSpec> = {
  'cinematic-asymmetric-hero': {
    id: 'cinematic-asymmetric-hero',
    layoutFamily: 'hero',
    focalBalance: 'left-heavy',
    description: 'Asymmetric 60/40 cover pairing monumental display typography on the left with a bespoke domain artwork canvas on the right.',
  },
  'editorial-poster-cover': {
    id: 'editorial-poster-cover',
    layoutFamily: 'hero',
    focalBalance: 'full-span',
    description: 'Architectural poster cover featuring a top metadata rail, oversized headline, atmospheric graphic band, and bottom pillar bar.',
  },
  'split-60-40-diagram': {
    id: 'split-60-40-diagram',
    layoutFamily: 'diagram',
    focalBalance: 'left-heavy',
    description: 'Two-zone 60/40 split with distilled thesis & structured insights on the left and a tall vector diagram stage on the right.',
  },
  'split-42-58-showcase': {
    id: 'split-42-58-showcase',
    layoutFamily: 'split',
    focalBalance: 'right-heavy',
    description: 'Left accent monolith anchor (42%) paired with a wide visual/media showcase frame on the right (58%).',
  },
  'layered-architecture-stage': {
    id: 'layered-architecture-stage',
    layoutFamily: 'architecture',
    focalBalance: 'full-span',
    description: 'Compact top header over a full-width multi-tier stack SVG architecture paired with right-aligned explanatory notes.',
  },
  'chronological-ribbon-stage': {
    id: 'chronological-ribbon-stage',
    layoutFamily: 'timeline',
    focalBalance: 'full-span',
    description: 'Horizontal era axis with alternating callout nodes spanning cleanly across the 1280px stage.',
  },
  'structured-comparison-lanes': {
    id: 'structured-comparison-lanes',
    layoutFamily: 'comparison',
    focalBalance: 'mosaic',
    description: 'Structured dual-pole contrast matrix comparing mechanisms, trade-offs, or regimes side by side.',
  },
  'data-story-canvas': {
    id: 'data-story-canvas',
    layoutFamily: 'data',
    focalBalance: 'right-heavy',
    description: 'Left key numeric headline & analytical synthesis paired with a precision SVG chart & legend on the right.',
  },
  'process-flow-pipeline': {
    id: 'process-flow-pipeline',
    layoutFamily: 'process',
    focalBalance: 'full-span',
    description: 'Full-width directional pipeline combining curved vector flow connectors with numbered stage blocks.',
  },
  'network-constellation-stage': {
    id: 'network-constellation-stage',
    layoutFamily: 'diagram',
    focalBalance: 'right-heavy',
    description: 'Asymmetric 38/62 stage coupling concise structural framing with a hub-and-spoke relational network SVG.',
  },
  'spatial-atlas-composition': {
    id: 'spatial-atlas-composition',
    layoutFamily: 'spatial',
    focalBalance: 'right-heavy',
    description: 'Graticule cartographic/spatial diagram paired with regional annotations and vector flow routes.',
  },
  'asymmetric-bento-mosaic': {
    id: 'asymmetric-bento-mosaic',
    layoutFamily: 'grid',
    focalBalance: 'mosaic',
    description: 'Asymmetric architectural mosaic: one full-height visual/metaphor anchor cell beside stacked insight bands.',
  },
  'typographic-manifesto-band': {
    id: 'typographic-manifesto-band',
    layoutFamily: 'quote',
    focalBalance: 'centered-monument',
    description: 'High-impact typographic statement band punctuated by architectural hairlines and three crisp corollaries.',
  },
  'visual-metaphor-spotlight': {
    id: 'visual-metaphor-spotlight',
    layoutFamily: 'metaphor',
    focalBalance: 'left-heavy',
    description: 'Conceptual spotlight pairing an art-directed SVG visual metaphor with structured analytical takeaways.',
  },
  'chapter-monument-divider': {
    id: 'chapter-monument-divider',
    layoutFamily: 'section',
    focalBalance: 'centered-monument',
    description: 'Full-bleed section break featuring a monumental numeral motif and focused transition thesis.',
  },
  'synthesis-closing-matrix': {
    id: 'synthesis-closing-matrix',
    layoutFamily: 'close',
    focalBalance: 'full-span',
    description: 'Decisive closing composition combining executive thesis, structural quote border, and 3 takeaway pillars.',
  },
};

const TRANSFORMATION_TO_BLUEPRINT: Record<VisualTransformationKind, CompositionBlueprintId> = {
  'hero-thesis': 'cinematic-asymmetric-hero',
  'process-pipeline': 'process-flow-pipeline',
  'chronological-timeline': 'chronological-ribbon-stage',
  'comparative-matrix': 'structured-comparison-lanes',
  'quantitative-chart': 'data-story-canvas',
  'proportional-infographic': 'asymmetric-bento-mosaic',
  'system-architecture': 'layered-architecture-stage',
  'network-topology': 'network-constellation-stage',
  'spatial-map': 'spatial-atlas-composition',
  'conceptual-metaphor': 'visual-metaphor-spotlight',
  'typographic-statement': 'typographic-manifesto-band',
  'editorial-showcase': 'split-42-58-showcase',
  'chapter-divider': 'chapter-monument-divider',
  'synthesis-close': 'synthesis-closing-matrix',
};

const ROTATION_CANDIDATES: CompositionBlueprintId[] = [
  'layered-architecture-stage',
  'network-constellation-stage',
  'process-flow-pipeline',
  'structured-comparison-lanes',
  'spatial-atlas-composition',
  'chronological-ribbon-stage',
  'visual-metaphor-spotlight',
  'asymmetric-bento-mosaic',
  'typographic-manifesto-band',
  'split-60-40-diagram',
];

export interface SequenceSlideInput {
  slideNumber: number;
  totalSlides: number;
  role?: string;
  layoutFamily?: string;
  transformationKind: VisualTransformationKind;
  hasChart?: boolean;
  hasImageAsset?: boolean;
}

/**
 * Pick non-repeating, rhythmically varied compositions across every slide in a deck.
 * Guarantees neighboring slides never share the same CompositionBlueprintId OR
 * normalized layoutFamily, and alternates focal weight across the sequence.
 */
export function sequenceDeckCompositions(
  slides: SequenceSlideInput[],
  designSystem?: ArtDirectedDesignSystem,
): CompositionBlueprintSpec[] {
  const results: CompositionBlueprintSpec[] = [];
  const usedIds = new Set<CompositionBlueprintId>();
  const usedFamilies = new Set<string>();

  for (let i = 0; i < slides.length; i += 1) {
    const s = slides[i];
    let candidateId: CompositionBlueprintId = TRANSFORMATION_TO_BLUEPRINT[s.transformationKind];

    if (s.slideNumber === 1 || s.role === 'cover') {
      candidateId = designSystem?.variant === 'editorial' && i === 0 && slides.length >= 6
        ? 'editorial-poster-cover'
        : 'cinematic-asymmetric-hero';
    } else if (s.slideNumber === s.totalSlides || s.role === 'conclusion') {
      candidateId = 'synthesis-closing-matrix';
    } else if (s.hasImageAsset) {
      candidateId = 'split-42-58-showcase';
    } else if (s.hasChart) {
      candidateId = 'data-story-canvas';
    }

    const prev = results[i - 1];
    const spec = COMPOSITION_BLUEPRINTS[candidateId];
    const isMiddle = s.slideNumber > 1 && s.slideNumber < s.totalSlides;
    const deckRepeatConflict =
      isMiddle &&
      ((slides.length <= 10 && usedIds.has(spec.id)) ||
        (slides.length <= 8 && usedFamilies.has(spec.layoutFamily)));

    // Prevent consecutive duplicate blueprint ID, duplicate layoutFamily, back-to-back focal stagnation,
    // or non-consecutive repeats inside <= 8–10 slide decks
    if (
      deckRepeatConflict ||
      (prev &&
        (prev.id === spec.id ||
          prev.layoutFamily === spec.layoutFamily ||
          (i >= 2 &&
            results[i - 2]?.focalBalance === prev.focalBalance &&
            prev.focalBalance === spec.focalBalance)))
    ) {
      const requestedFamily = s.layoutFamily;
      const rotated = ROTATION_CANDIDATES.map(
        (_, offset) => ROTATION_CANDIDATES[(i * 2 + offset) % ROTATION_CANDIDATES.length],
      );
      const isValidNeighbor = (cand: CompositionBlueprintSpec) =>
        !prev || (cand.id !== prev.id && cand.layoutFamily !== prev.layoutFamily);
      const familyMatch = requestedFamily
        ? rotated.find((id) => {
            const cand = COMPOSITION_BLUEPRINTS[id];
            return (
              cand.layoutFamily === requestedFamily &&
              isValidNeighbor(cand) &&
              !usedIds.has(cand.id) &&
              !usedFamilies.has(cand.layoutFamily)
            );
          })
        : undefined;
      const altId =
        familyMatch ??
        rotated.find((id) => {
          const cand = COMPOSITION_BLUEPRINTS[id];
          return (
            isValidNeighbor(cand) &&
            !usedIds.has(cand.id) &&
            !usedFamilies.has(cand.layoutFamily) &&
            (!prev || cand.focalBalance !== prev.focalBalance)
          );
        }) ??
        rotated.find((id) => {
          const cand = COMPOSITION_BLUEPRINTS[id];
          return isValidNeighbor(cand) && !usedFamilies.has(cand.layoutFamily);
        }) ??
        rotated.find((id) => {
          const cand = COMPOSITION_BLUEPRINTS[id];
          return isValidNeighbor(cand) && !usedIds.has(cand.id);
        }) ??
        rotated.find((id) => isValidNeighbor(COMPOSITION_BLUEPRINTS[id])) ??
        'split-60-40-diagram';
      candidateId = altId;
    }

    const chosen = COMPOSITION_BLUEPRINTS[candidateId];
    usedIds.add(chosen.id);
    usedFamilies.add(chosen.layoutFamily);
    results.push(chosen);
  }

  return results;
}
