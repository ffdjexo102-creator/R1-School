import { describe, expect, it } from 'vitest';
import {
  buildAppearancePatch,
  buildDeletePatch,
  buildDuplicatePatch,
  buildImagePatch,
  buildLayerPatch,
  buildLockPatch,
  buildMovePatch,
  buildResizePatch,
  buildRunPatch,
  buildTextPatch,
  propertyClass,
} from './patch-engine';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation, createSlide, textFromString } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';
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
    text: textFromString('Hello world'),
  } as never);
  slide.elements.push({
    id: 'el-img',
    kind: 'image',
    layerIndex: 1,
    x: 500,
    y: 100,
    w: 200,
    h: 200,
    rotation: 0,
    imageUrl: 'https://example.com/old.jpg',
  } as never);
  doc.slides.push(slide);
  return doc;
}

describe('patch engine → real commands → real ops (round trip)', () => {
  it('text patch edits content, validates, and is a single undoable command', () => {
    const doc = deck();
    const slide = doc.slides[0];
    const r = buildTextPatch(slide, 'el-text', 'Hello there');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const next = applyCommand(doc, r.commands[0]);
    const el = next.slides[0].elements.find((e) => e.id === 'el-text') as any;
    expect(el.text.paragraphs[0].runs[0].text).toBe('Hello there');
    expect(validatePresentation(next).valid).toBe(true);
  });

  it('geometry patches move and resize within schema limits', () => {
    const doc = deck();
    const slide = doc.slides[0];
    const moved = buildMovePatch(slide, 'el-text', 200, 250);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    const afterMove = applyCommand(doc, moved.commands[0]);
    const el1 = afterMove.slides[0].elements.find((e) => e.id === 'el-text') as any;
    expect(el1.x).toBe(200);
    expect(el1.y).toBe(250);

    const resized = buildResizePatch(slide, 'el-text', 500, 200);
    expect(resized.ok).toBe(true);
    if (!resized.ok) return;
    const afterResize = applyCommand(doc, resized.commands[0]);
    expect(validatePresentation(afterResize).valid).toBe(true);
  });

  it('appearance, run, layer, lock, duplicate, delete all round-trip', () => {
    let doc = deck();
    const slide = doc.slides[0];

    const run = buildRunPatch(slide, 'el-text', { fontSize: 32, color: '#ff0000', weight: 'bold' });
    expect(run.ok).toBe(true);
    if (run.ok) doc = applyCommand(doc, run.commands[0]);

    const app = buildAppearancePatch(slide, 'el-text', { opacity: 0.5, radius: 8 });
    expect(app.ok).toBe(true);
    if (app.ok) doc = applyCommand(doc, app.commands[0]);

    const img = buildImagePatch(slide, 'el-img', 'https://example.com/a.jpg');
    expect(img.ok).toBe(true);
    if (img.ok) doc = applyCommand(doc, img.commands[0]);

    const layer = buildLayerPatch(slide, 'el-text', 'front');
    expect(layer.ok).toBe(true);
    if (layer.ok) doc = applyCommand(doc, layer.commands[0]);

    const lock = buildLockPatch(slide, 'el-text', true);
    expect(lock.ok).toBe(true);
    if (lock.ok) {
      doc = applyCommand(doc, lock.commands[0]);
      // Locked elements refuse moves (ops no-op) — patch engine still emits
      // the command; the canonical op is the safety boundary. Verify the lock.
      expect((doc.slides[0].elements.find((e) => e.id === 'el-text') as any).locked).toBe(true);
    }

    const dup = buildDuplicatePatch(slide, 'el-text');
    expect(dup.ok).toBe(true);
    if (dup.ok) doc = applyCommand(doc, dup.commands[0]);
    expect(doc.slides[0].elements.length).toBe(3);

    const del = buildDeletePatch(slide, 'el-img');
    expect(del.ok).toBe(true);
    if (del.ok) doc = applyCommand(doc, del.commands[0]);
    expect(doc.slides[0].elements.some((e) => e.id === 'el-img')).toBe(false);
    expect(validatePresentation(doc).valid).toBe(true);
  });

  it('refuses unsafe edits with honest errors', () => {
    const doc = deck();
    const slide = doc.slides[0];
    expect(buildTextPatch(slide, 'nope', 'x').ok).toBe(false);
    expect(buildImagePatch(slide, 'el-text', 'https://x/y.jpg').ok).toBe(false); // text element
    expect(buildResizePatch(slide, 'el-text', -5, 10).ok).toBe(false);
    expect(buildRunPatch(slide, 'el-img', { fontSize: 20 }).ok).toBe(false); // image has no text
    expect(buildAppearancePatch(slide, 'el-text', {}).ok).toBe(false);
  });

  it('gates properties by class (UI never offers unsupported edits)', () => {
    expect(propertyClass('paragraph', 'text')).toBe('editable');
    expect(propertyClass('html', 'innerHTML')).toBe('unsupported');
    expect(propertyClass('image', 'imageUrl')).toBe('editable');
    expect(propertyClass('paragraph', 'imageUrl')).toBe('unsupported');
  });
});
