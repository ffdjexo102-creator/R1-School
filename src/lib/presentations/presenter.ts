// ─── R1 Presentation Studio: presenter model (M6) ───────────────────────────
// Speaker notes have been canonical since M1 (`Slide.notes`, written by the
// `set_slide_notes` command, the Inspector, and the AI agent) but were never
// surfaced while actually presenting. These pure helpers derive everything the
// presenter UI needs from PresentationState — no state of their own, so the
// document stays the single source of truth.

import type { Presentation, Slide } from './schema';

/** Slides the audience actually sees: hidden slides are never delivered. */
export function visibleSlides(doc: Presentation): Slide[] {
  return doc.slides.filter((s) => !s.hidden);
}

export interface PresenterModel {
  slide: Slide | null;
  next: Slide | null;
  notes: string;
  /** 1-based position within the visible deck, 0 when the deck is empty. */
  position: number;
  total: number;
  hiddenCount: number;
  hasNotes: boolean;
}

export function buildPresenterModel(doc: Presentation, index: number): PresenterModel {
  const slides = visibleSlides(doc);
  const clamped = slides.length === 0 ? 0 : Math.min(Math.max(index, 0), slides.length - 1);
  const slide = slides[clamped] ?? null;
  const notes = (slide?.notes ?? '').trim();
  return {
    slide,
    next: slides[clamped + 1] ?? null,
    notes,
    position: slide ? clamped + 1 : 0,
    total: slides.length,
    hiddenCount: doc.slides.length - slides.length,
    hasNotes: notes.length > 0,
  };
}

/** `m:ss`, widening to `h:mm:ss` past an hour. Never negative. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const seconds = total % 60;
  const minutes = Math.floor(total / 60) % 60;
  const hours = Math.floor(total / 3600);
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/** Rough speaking-time hint: 130 words/min, minimum one minute. */
export function estimateNotesMinutes(notes: string): number {
  const words = notes.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  return Math.max(1, Math.round(words / 130));
}
