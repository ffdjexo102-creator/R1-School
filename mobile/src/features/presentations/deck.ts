/**
 * Pure deck/slide mutations.
 *
 * Every function is immutable and total: an invalid target (missing slide,
 * moving past either end, deleting the last slide) leaves the document
 * unchanged and reports it, so a screen can never corrupt a deck with a stray
 * tap. Being pure makes the whole editor model testable without React Native.
 */

import type { DeckDocument, ElementGroup, PresentationElement, Slide, SlideSource } from './deck-api';

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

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

/** Next id matching `^[A-Za-z0-9_-]+$` required by `stableId` in schema.ts. */
export function newSlideId(): string {
  return `slide-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function newChildId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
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
  return withSlide(document, slideId, (slide) => ({ ...slide, name: name.trim().slice(0, 200) }));
}

export function setSlideNotes(document: DeckDocument, slideId: string, notes: string): DeckDocument {
  return withSlide(document, slideId, (slide) => ({ ...slide, notes: notes.slice(0, 5000) }));
}

export function setSlideSource(
  document: DeckDocument,
  slideId: string,
  source: Partial<SlideSource>,
): DeckDocument {
  return withSlide(document, slideId, (slide) => {
    const merged: SlideSource = { ...(slide.source ?? {}), ...source };
    const hasContent = Boolean(merged.html?.trim() || merged.js?.trim());
    if (!hasContent && !merged.css?.trim()) {
      const { source: _dropped, ...rest } = slide;
      void _dropped;
      return rest;
    }
    if (!hasContent) {
      // Server validator rejects slide.source with empty html and js even when css is non-empty.
      const { source: _dropped, ...rest } = slide;
      void _dropped;
      return rest;
    }
    return {
      ...slide,
      source: merged,
    };
  });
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

export function setSlideBackgroundImage(
  document: DeckDocument,
  slideId: string,
  imageUrl?: string,
): DeckDocument {
  return withSlide(document, slideId, (slide) => {
    const existingObj =
      slide.background && typeof slide.background === 'object' && !Array.isArray(slide.background)
        ? slide.background
        : { fill: typeof slide.background === 'string' ? slide.background : '#ffffff' };
    if (!imageUrl || !imageUrl.trim()) {
      const { imageUrl: _removed, ...rest } = existingObj;
      void _removed;
      return { ...slide, background: { fill: rest.fill || '#ffffff' } };
    }
    return {
      ...slide,
      background: {
        fill: existingObj.fill || '#ffffff',
        imageUrl: imageUrl.trim(),
      },
    };
  });
}

export function setSlideTransition(
  document: DeckDocument,
  slideId: string,
  transition: string,
): DeckDocument {
  return withSlide(document, slideId, (slide) => ({
    ...slide,
    transition,
  }));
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
  return reorderSlideToIndex(document, slideId, to);
}

/** Move a slide directly to `toIndex` (used by drag-and-drop filmstrip and grid reordering). */
export function reorderSlideToIndex(
  document: DeckDocument,
  slideId: string,
  toIndex: number,
): DeckDocument {
  const slides = slidesOf(document);
  const from = slideIndex(document, slideId);
  if (from < 0 || slides.length < 2) return document;
  const clamped = Math.max(0, Math.min(slides.length - 1, Math.round(toIndex)));
  if (clamped === from) return document;
  const next = slides.slice();
  const [moved] = next.splice(from, 1);
  next.splice(clamped, 0, moved);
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

  // Deep-clone elements and remap ids + group memberships so clones never share references
  // or break group referential integrity on server validation.
  const idMap = new Map<string, string>();
  const sourceElements = Array.isArray(source.elements) ? (cloneJson(source.elements) as PresentationElement[]) : [];
  sourceElements.sort((a, b) => Number(a.layerIndex ?? 0) - Number(b.layerIndex ?? 0));
  sourceElements.forEach((el, idx) => {
    const nextElId = newChildId('el');
    if (el.id) idMap.set(el.id, nextElId);
    el.id = nextElId;
    el.layerIndex = idx;
    delete el.groupId;
  });

  const sourceGroups = Array.isArray(source.groups) ? (cloneJson(source.groups) as ElementGroup[]) : [];
  const clonedGroups: ElementGroup[] = sourceGroups.map((grp) => {
    const nextGrpId = newChildId('grp');
    const children = (Array.isArray(grp.children) ? grp.children : [])
      .map((cid) => idMap.get(cid))
      .filter((cid): cid is string => Boolean(cid));
    children.forEach((cid) => {
      const target = sourceElements.find((e) => e.id === cid);
      if (target) target.groupId = nextGrpId;
    });
    return {
      ...grp,
      id: nextGrpId,
      slideId: cloneId,
      children,
    };
  }).filter((grp) => grp.children.length > 0);

  const hasNonEmptySource = Boolean(source.source && (source.source.html?.trim() || source.source.js?.trim()));

  const clone: Slide = {
    ...cloneJson(source),
    id: cloneId,
    name: source.name ? `${source.name} copy` : undefined,
    background:
      source.background && typeof source.background === 'object'
        ? { ...source.background }
        : source.background,
    elements: sourceElements,
    groups: clonedGroups,
  };
  if (hasNonEmptySource && source.source) {
    clone.source = { ...source.source };
  } else {
    delete clone.source;
  }

  slides.splice(index + 1, 0, clone);
  return { document: { ...document, slides }, slideId: cloneId };
}

export function addSlide(
  document: DeckDocument,
  afterSlideId?: string,
): { document: DeckDocument; slideId: string } {
  const id = newSlideId();
  const fill = document.theme?.tokens?.bg || '#ffffff';
  // Never emit blank `source: { html: '', css: '', js: '' }` — the canonical
  // server validator (`validator.ts`) rejects empty slide sources with HTTP 422.
  const slide: Slide = {
    id,
    name: `Slide ${slidesOf(document).length + 1}`,
    background: { fill },
    elements: [],
    groups: [],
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

export function deleteSlides(document: DeckDocument, slideIds: string[]): DeckDocument {
  const targetSet = new Set(slideIds);
  const current = slidesOf(document);
  const remaining = current.filter((s) => !targetSet.has(s.id));
  if (remaining.length === 0) {
    return current.length > 0 ? { ...document, slides: [current[0]] } : document;
  }
  return { ...document, slides: remaining };
}

export function duplicateSlides(
  document: DeckDocument,
  slideIds: string[],
): { document: DeckDocument; slideIds: string[] } {
  const targetSet = new Set(slideIds);
  const ordered = slidesOf(document).filter((s) => targetSet.has(s.id)).map((s) => s.id);
  let nextDoc = document;
  const createdIds: string[] = [];
  for (const id of ordered) {
    const res = duplicateSlide(nextDoc, id);
    nextDoc = res.document;
    createdIds.push(res.slideId);
  }
  return { document: nextDoc, slideIds: createdIds };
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
