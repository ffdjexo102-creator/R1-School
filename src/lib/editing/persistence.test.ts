import { describe, expect, it } from 'vitest';
import * as history from '@/lib/presentations/commands';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation, createSlide, textFromString } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';
import { buildTextPatch, buildResizePatch } from './patch-engine';
import { validatePresentation } from '@/lib/presentations/validator';

function deck(): Presentation {
  const doc = createPresentation('Deck');
  const slide = createSlide('S1');
  slide.elements.push({
    id: 'el-text',
    kind: 'paragraph',
    layerIndex: 0,
    x: 100,
    y: 100,
    w: 400,
    h: 120,
    rotation: 0,
    text: textFromString('Hello'),
  } as never);
  doc.slides.push(slide);
  return doc;
}

describe('visual edits through history: undo/redo/persistence semantics', () => {
  it('undo restores pre-edit state; redo replays', () => {
    let h = history.createHistory(deck());
    const slide = h.present.slides[0];
    const patch = buildTextPatch(slide, 'el-text', 'Changed');
    expect(patch.ok).toBe(true);
    if (!patch.ok) return;
    const next = applyCommand(h.present, patch.commands[0]);
    expect(validatePresentation(next).valid).toBe(true);
    h = history.pushHistory(h, next, 'Edit text');

    expect((h.present.slides[0].elements[0] as never as { text: { paragraphs: { runs: { text: string }[] }[] } }).text.paragraphs[0].runs[0].text).toBe('Changed');
    expect(history.canUndo(h)).toBe(true);

    const undone = history.undo(h);
    expect((undone.present.slides[0].elements[0] as never as { text: { paragraphs: { runs: { text: string }[] }[] } }).text.paragraphs[0].runs[0].text).toBe('Hello');
    expect(history.canRedo(undone)).toBe(true);

    const redone = history.redo(undone);
    expect((redone.present.slides[0].elements[0] as never as { text: { paragraphs: { runs: { text: string }[] }[] } }).text.paragraphs[0].runs[0].text).toBe('Changed');
  });

  it('geometry edits survive snapshot-based persistence (JSON round trip)', () => {
    const doc = deck();
    const slide = doc.slides[0];
    const r = buildResizePatch(slide, 'el-text', 500, 200);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const next = applyCommand(doc, r.commands[0]);
    const revived = JSON.parse(JSON.stringify(next)) as Presentation;
    expect(validatePresentation(revived).valid).toBe(true);
    const el = revived.slides[0].elements[0] as never as { w: number; h: number };
    expect(el.w).toBe(500);
    expect(el.h).toBe(200);
  });
});
