// ─── Generated-slide hygiene: the empty-final-slide guard (Phase 7) ──────────
//
// `create_slide` is deliberately allowed to create an empty slide: a human
// clicking "new slide" must get exactly that. The problem is different in a
// GENERATION batch — the model can emit `create_slide` and then run out of
// operations before filling it, and the deck ships with a blank white final
// slide nobody asked for.
//
// So the guard lives here, at post-build time, and is intentionally narrow:
//   • only slides this transaction CREATED (absent from the base document);
//   • only TRAILING slides (the "empty final slide" failure mode);
//   • only when the transaction also FILLED at least one slide it created —
//     a batch that only creates blank slides is a legitimate "add slides"
//     request, not an accident, and is left exactly as asked;
//   • only slides that would paint nothing (no visible element, no authored
//     scene content, no non-white background image/fill).
//
// A slide with a theme background, a hidden-on-purpose slide, an authored
// scene, or a single shape is never touched.

import type { Presentation, Slide } from '../schema';
import { sceneHasContent } from './quality';

const BLANK_FILLS = new Set([
  '', '#fff', '#ffffff', 'white', 'rgb(255,255,255)', 'rgba(255,255,255,1)',
]);

/** A background that is the schema default — nothing was painted on purpose. */
export function hasDefaultBlankBackground(slide: Slide): boolean {
  const bg = slide.background ?? { fill: '#ffffff' };
  if (typeof bg.imageUrl === 'string' && bg.imageUrl.trim().length > 0) return false;
  const fill = String(bg.fill ?? '#ffffff').trim().toLowerCase().replace(/\s+/g, '');
  return BLANK_FILLS.has(fill);
}

/** True when the slide would render as an empty white rectangle. */
export function isRenderablyEmptySlide(slide: Slide): boolean {
  // Hidden slides are hidden on purpose; that is a state, not an accident.
  if (slide.hidden) return false;
  if (slide.elements.some((el) => !el.hidden)) return false;
  if (sceneHasContent(slide)) return false;
  return hasDefaultBlankBackground(slide);
}

export interface SlideHygieneResult {
  document: Presentation;
  /** Slides removed from the tail, in the order they were dropped. */
  removedSlideIds: string[];
}

/**
 * Drop trailing slides that this transaction created and never filled.
 *
 * The returned document is a new object; the input is not mutated. When
 * nothing qualifies, the original document is returned unchanged so callers
 * can compare identity.
 */
export function pruneEmptyCreatedTrailingSlides(
  before: Presentation,
  after: Presentation,
): SlideHygieneResult {
  const beforeIds = new Set(before.slides.map((s) => s.id));
  const created = after.slides.filter((s) => !beforeIds.has(s.id));
  // A batch that created slides and filled none of them is "add N slides",
  // not "lost the last slide's content" — keep it exactly as requested.
  const filledCreatedSlide = created.some((s) => !isRenderablyEmptySlide(s));
  if (!filledCreatedSlide) return { document: after, removedSlideIds: [] };

  const slides = [...after.slides];
  const removedSlideIds: string[] = [];

  // Never empty the deck: at least one slide always survives.
  while (slides.length > 1) {
    const last = slides[slides.length - 1];
    if (beforeIds.has(last.id)) break;
    if (!isRenderablyEmptySlide(last)) break;
    slides.pop();
    removedSlideIds.unshift(last.id);
  }

  if (removedSlideIds.length === 0) return { document: after, removedSlideIds };
  return { document: { ...after, slides }, removedSlideIds };
}

/**
 * Find ALL slides created in this transaction (start, middle, or tail) that
 * remain completely empty so the repair pipeline can fill them rather than
 * shipping a gap.
 */
export function findEmptyCreatedSlides(
  before: Presentation,
  after: Presentation,
): { slideId: string; index: number }[] {
  const beforeIds = new Set(before.slides.map((s) => s.id));
  const created = after.slides.filter((s) => !beforeIds.has(s.id));
  const filledAny = created.some((s) => !isRenderablyEmptySlide(s));
  if (!filledAny) return [];
  const out: { slideId: string; index: number }[] = [];
  after.slides.forEach((s, index) => {
    if (!beforeIds.has(s.id) && isRenderablyEmptySlide(s)) {
      out.push({ slideId: s.id, index });
    }
  });
  return out;
}