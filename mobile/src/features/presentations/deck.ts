/**
 * Pure deck/slide mutations.
 *
 * Every function is immutable and total: an invalid target (missing slide,
 * moving past either end, deleting the last slide) leaves the document
 * unchanged and reports it, so a screen can never corrupt a deck with a stray
 * tap. Being pure makes the whole editor model testable without React Native.
 */

import type { DeckDocument, Slide, SlideSource } from './deck-api';

export function slidesOf(document: DeckDocument | null | undefined): Slide[] {
  return Array.isArray(document?.slides) ? document.slides : [];
}

export function slideCount(document: DeckDocument | null | undefined): number {
  return slidesOf(document).length;
}

export function findSlide(document: DeckDocument, slideId: string): Slide | null {
  return slidesOf(document).find((slide) => slide.id === slideId) ?? null;
}

export function slideIndex(document: DeckDocument, slideId: string): number {
  return slidesOf(document).findIndex((slide) => slide.id === slideId);
}

/** Next id the server would mint locally (server re-keys on save if needed). */
export function newSlideId(): string {
  return `slide-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function withSlide(
  document: DeckDocument,
  slideId: string,
  updater: (slide: Slide) => Slide,
): DeckDocument {
  const index = slideIndex(document, slideId);
  if (index < 0) return document;
  const slides = slidesOf(document).slice();
  slides[index] = updater(slides[index]);
  return { ...document, slides };
}

// ─── Metadata ─────────────────────────────────────────────────────────────────

export function setTitle(document: DeckDocument, title: string): DeckDocument {
  const trimmed = title.trim();
  if (!trimmed || trimmed === document.title) return document;
  return { ...document, title: trimmed };
}

export function renameSlide(document: DeckDocument, slideId: string, name: string): DeckDocument {
  return withSlide(document, slideId, (slide) => ({ ...slide, name: name.trim() }));
}

export function setSlideNotes(document: DeckDocument, slideId: string, notes: string): DeckDocument {
  return withSlide(document, slideId, (slide) => ({ ...slide, notes }));
}

export function setSlideSource(
  document: DeckDocument,
  slideId: string,
  source: Partial<SlideSource>,
): DeckDocument {
  return withSlide(document, slideId, (slide) => ({
    ...slide,
    source: { ...(slide.source ?? {}), ...source },
  }));
}

export function setBackground(document: DeckDocument, slideId: string, background: string): DeckDocument {
  return withSlide(document, slideId, (slide) => {
    const existingObj =
      slide.background && typeof slide.background === 'object' && !Array.isArray(slide.background)
        ? slide.background
        : {};
    return {
      ...slide,
      background: {
        ...existingObj,
        fill: background,
      },
    };
  });
}

// ─── Visibility / ordering ────────────────────────────────────────────────────

export function toggleHidden(document: DeckDocument, slideId: string): DeckDocument {
  return withSlide(document, slideId, (slide) => ({ ...slide, hidden: !slide.hidden }));
}

/** Visible slides, in order — what present mode walks. */
export function visibleSlides(document: DeckDocument): Slide[] {
  return slidesOf(document).filter((slide) => !slide.hidden);
}

export function canDeleteSlide(document: DeckDocument, slideId: string): boolean {
  return slideCount(document) > 1 && slideIndex(document, slideId) >= 0;
}

export function moveSlide(document: DeckDocument, slideId: string, delta: number): DeckDocument {
  const from = slideIndex(document, slideId);
  if (from < 0) return document;
  const to = from + delta;
  const slides = slidesOf(document);
  if (to < 0 || to >= slides.length) return document;
  const next = slides.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return { ...document, slides: next };
}

export function duplicateSlide(
  document: DeckDocument,
  slideId: string,
): { document: DeckDocument; slideId: string } {
  const index = slideIndex(document, slideId);
  if (index < 0) return { document, slideId };
  const slides = slidesOf(document).slice();
  const source = slides[index];
  const cloneId = newSlideId();
  const clone: Slide = {
    ...source,
    id: cloneId,
    name: source.name ? `${source.name} copy` : undefined,
    source: source.source ? { ...source.source } : undefined,
  };
  slides.splice(index + 1, 0, clone);
  return { document: { ...document, slides }, slideId: cloneId };
}

export function addSlide(
  document: DeckDocument,
  afterSlideId?: string,
): { document: DeckDocument; slideId: string } {
  const id = newSlideId();
  const slide: Slide = {
    id,
    name: `Slide ${slidesOf(document).length + 1}`,
    background: { fill: '#ffffff' },
    elements: [],
    source: { html: '', css: '', js: '' },
  };
  const slides = slidesOf(document).slice();
  const at = afterSlideId ? slideIndex(document, afterSlideId) + 1 : slides.length;
  slides.splice(at < 0 ? slides.length : at, 0, slide);
  return { document: { ...document, slides }, slideId: id };
}

export function deleteSlide(document: DeckDocument, slideId: string): DeckDocument {
  if (!canDeleteSlide(document, slideId)) return document;
  const slides = slidesOf(document).filter((slide) => slide.id !== slideId);
  return { ...document, slides };
}

// ─── Presentation navigation ──────────────────────────────────────────────────

/** Index of the next slide to show, or -1 at the end. */
export function nextVisibleIndex(document: DeckDocument, currentIndex: number): number {
  const visible = visibleSlides(document);
  if (visible.length === 0) return -1;
  const current = visible[currentIndex];
  if (!current) return 0;
  const position = visible.findIndex((slide) => slide.id === current.id);
  return position >= 0 && position + 1 < visible.length ? position + 1 : -1;
}

export function previousVisibleIndex(document: DeckDocument, currentIndex: number): number {
  const visible = visibleSlides(document);
  if (visible.length === 0) return -1;
  const current = visible[currentIndex];
  if (!current) return 0;
  const position = visible.findIndex((slide) => slide.id === current.id);
  return position > 0 ? position - 1 : 0;
}