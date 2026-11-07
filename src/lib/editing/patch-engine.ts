// ─── Visual Editing: Code Patching Engine ────────────────────────────────────
// Translates safe visual edits into ops/commands. It NEVER regenerates a
// slide, string-patches HTML/CSS, or writes rendered DOM back to state.
//
// Every patch operation is:
//   1. validated against the canonical schema,
//   2. expressed as Command(s) the store dispatches (history + persistence
//      come for free),
//   3. reversible (undo restores whole-document snapshots).
//
// Unsupported classes of edit (canvas/WebGL/custom code internals) return
// { ok: false } — the UI hides them instead of breaking the deck.

import type { Command } from '@/lib/presentations/commands';
import type { PresentationElement, TextContent } from '@/lib/presentations/schema';
import { textFromString } from '@/lib/presentations/schema';
import { classifyProperties, type PropertyClass } from './element-registry';

export type PatchResult = { ok: true; commands: Command[] } | { ok: false; error: string };

function fail(error: string): PatchResult {
  return { ok: false, error };
}

/** Class of a property for this element kind (UI gating). */
export function propertyClass(kind: string, property: string): PropertyClass {
  const found = classifyProperties(kind).find((p) => p.name === property);
  return found?.claim ?? 'unsupported';
}

function findElement(slide: { elements: PresentationElement[] }, elementId: string): PresentationElement | undefined {
  return slide.elements.find((e) => e.id === elementId);
}

export function buildTextPatch(slide: { elements: PresentationElement[]; id?: string }, elementId: string, text: string): PatchResult {
  const el = findElement(slide, elementId);
  if (!el) return fail(`Unknown element ${elementId}`);
  if (propertyClass(el.kind, 'text') !== 'editable') return fail(`Text is not editable for kind "${el.kind}"`);
  const prev: TextContent = el.text ?? textFromString('');
  // Preserve paragraph/run styling: replace only the text of the first run
  // when there is a single paragraph, otherwise rebuild plain (lossless text).
  let next: TextContent;
  if (prev.paragraphs.length === 1 && prev.paragraphs[0].runs.length === 1) {
    next = {
      ...prev,
      paragraphs: [{ ...prev.paragraphs[0], runs: [{ ...prev.paragraphs[0].runs[0], text }] }],
    };
  } else {
    next = textFromString(text);
    next.alignment = prev.alignment;
    next.lineHeight = prev.lineHeight;
  }
  return { ok: true, commands: [{ type: 'update_text', label: 'Edit text', payload: { slideId: slideIdOf(slide), elementId, text: next } }] };
}

function slideIdOf(slide: { id?: string }): string {
  return slide.id ?? '';
}

export function buildRunPatch(
  slide: { elements: PresentationElement[]; id?: string },
  elementId: string,
  patch: { fontSize?: number; color?: string; weight?: 'normal' | 'bold'; fontFamily?: string }
): PatchResult {
  const el = findElement(slide, elementId);
  if (!el) return fail(`Unknown element ${elementId}`);
  if (!el.text) return fail(`Element has no text`);
  const clean: Record<string, unknown> = {};
  if (typeof patch.fontSize === 'number' && patch.fontSize > 0 && patch.fontSize <= 800) clean.fontSize = patch.fontSize;
  if (typeof patch.color === 'string' && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(patch.color.trim())) clean.color = patch.color.trim();
  if (patch.weight === 'normal' || patch.weight === 'bold') clean.weight = patch.weight;
  if (typeof patch.fontFamily === 'string' && patch.fontFamily.trim()) clean.fontFamily = patch.fontFamily.trim().slice(0, 120);
  if (!Object.keys(clean).length) return fail('No valid run patch fields.');
  return { ok: true, commands: [{ type: 'update_run', label: 'Edit typography', payload: { slideId: slideIdOf(slide), elementId, paragraph: 0, run: 0, patch: clean } }] };
}

export function buildMovePatch(
  slide: { elements: PresentationElement[]; id?: string },
  elementId: string,
  x: number,
  y: number
): PatchResult {
  const el = findElement(slide, elementId);
  if (!el) return fail(`Unknown element ${elementId}`);
  if (propertyClass(el.kind, 'position') !== 'editable') return fail('Position is not editable for this element');
  if (!Number.isFinite(x) || !Number.isFinite(y)) return fail('Invalid position');
  return { ok: true, commands: [{ type: 'move_element', label: 'Move element', payload: { slideId: slideIdOf(slide), moves: { [elementId]: { x: Math.round(x), y: Math.round(y) } } } }] };
}

export function buildResizePatch(
  slide: { elements: PresentationElement[]; id?: string },
  elementId: string,
  w: number,
  h: number,
  opts?: { x?: number; y?: number; scaleText?: boolean }
): PatchResult {
  const el = findElement(slide, elementId);
  if (!el) return fail(`Unknown element ${elementId}`);
  if (propertyClass(el.kind, 'size') !== 'editable') return fail('Size is not editable for this element');
  if (!(w > 0) || !(h > 0) || !Number.isFinite(w) || !Number.isFinite(h)) return fail('Width/height must be positive numbers');
  const payload: Record<string, unknown> = { slideId: slideIdOf(slide), elementId, w, h };
  if (opts?.x !== undefined) payload.x = Math.round(opts.x);
  if (opts?.y !== undefined) payload.y = Math.round(opts.y);
  if (opts?.scaleText && el.text) payload.scaleText = 1;
  return { ok: true, commands: [{ type: 'resize_element', label: 'Resize element', payload }] };
}

export function buildAppearancePatch(
  slide: { elements: PresentationElement[]; id?: string },
  elementId: string,
  patch: { fill?: string; stroke?: string; strokeWidth?: number; radius?: number; opacity?: number }
): PatchResult {
  const el = findElement(slide, elementId);
  if (!el) return fail(`Unknown element ${elementId}`);
  const clean: Record<string, unknown> = {};
  for (const key of ['fill', 'stroke'] as const) {
    const v = patch[key];
    if (typeof v === 'string' && v.trim()) clean[key] = v.trim().slice(0, 40);
  }
  if (typeof patch.strokeWidth === 'number' && patch.strokeWidth >= 0 && patch.strokeWidth <= 40) clean.strokeWidth = patch.strokeWidth;
  if (typeof patch.radius === 'number' && patch.radius >= 0 && patch.radius <= 500) clean.radius = patch.radius;
  if (typeof patch.opacity === 'number' && patch.opacity >= 0 && patch.opacity <= 1) clean.opacity = patch.opacity;
  if (!Object.keys(clean).length) return fail('No valid appearance fields.');
  return { ok: true, commands: [{ type: 'update_appearance', label: 'Edit appearance', payload: { slideId: slideIdOf(slide), elementIds: [elementId], appearance: clean } }] };
}

export function buildImagePatch(
  slide: { elements: PresentationElement[]; id?: string },
  elementId: string,
  imageUrl: string
): PatchResult {
  const el = findElement(slide, elementId);
  if (!el) return fail(`Unknown element ${elementId}`);
  const url = imageUrl.trim();
  if (!url) return fail('Image URL is required.');
  if (el.kind === 'image') {
    return { ok: true, commands: [{ type: 'set_image_url', label: 'Replace image', payload: { slideId: slideIdOf(slide), elementId, imageUrl: url } }] };
  }
  if (el.kind === 'image-slot') {
    return { ok: true, commands: [{ type: 'fill_image_slot', label: 'Fill image slot', payload: { slideId: slideIdOf(slide), elementId, imageUrl: url } }] };
  }
  return fail(`Images cannot be replaced for kind "${el.kind}"`);
}

export function buildLayerPatch(
  slide: { elements: PresentationElement[]; id?: string },
  elementId: string,
  op: 'forward' | 'front' | 'backward' | 'back'
): PatchResult {
  const el = findElement(slide, elementId);
  if (!el) return fail(`Unknown element ${elementId}`);
  return { ok: true, commands: [{ type: 'set_layer', label: 'Change layer', payload: { slideId: slideIdOf(slide), elementId, op } }] };
}

export function buildLockPatch(slide: { id?: string }, elementId: string, locked: boolean): PatchResult {  return { ok: true, commands: [{ type: 'set_lock', label: locked ? 'Lock element' : 'Unlock element', payload: { slideId: slideIdOf(slide), elementIds: [elementId], locked } }] };
}

export function buildDeletePatch(slide: { id?: string }, elementId: string): PatchResult {
  return { ok: true, commands: [{ type: 'remove_element', label: 'Delete element', payload: { slideId: slideIdOf(slide), elementIds: [elementId] } }] };
}

export function buildDuplicatePatch(slide: { id?: string }, elementId: string): PatchResult {
  return { ok: true, commands: [{ type: 'duplicate_element', label: 'Duplicate element', payload: { slideId: slideIdOf(slide), elementIds: [elementId] } }] };
}

export function buildPlaybackPatch(
  slide: { elements: PresentationElement[]; id?: string },
  elementId: string,
  patch: { imageUrl?: string; media?: Record<string, unknown> }
): PatchResult {
  const el = findElement(slide, elementId);
  if (!el) return fail(`Unknown element ${elementId}`);
  if (el.kind !== 'media-frame') return fail(`Playback is only editable for kind "media-frame"`);
  if (patch.imageUrl !== undefined && !patch.imageUrl.trim()) return fail('Media URL cannot be empty.');
  const payload: Record<string, unknown> = { slideId: slideIdOf(slide), elementId };
  if (patch.imageUrl !== undefined) payload.imageUrl = patch.imageUrl.trim();
  if (patch.media) payload.media = patch.media;
  return { ok: true, commands: [{ type: 'update_media', label: 'Edit playback', payload }] };
}
