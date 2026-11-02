// ─── The empty-final-slide guard ─────────────────────────────────────────────
// `create_slide` must keep creating a genuinely empty slide — that is what a
// human adding a slide expects. The guard only cleans up after a GENERATION
// batch that created a trailing slide and never filled it.
import { describe, expect, it } from 'vitest';
import { createElement } from '../registry';
import { createPresentation, createSlide, textFromString } from '../schema';
import type { Presentation, PresentationElement, Slide } from '../schema';
import { applyCommand } from '../ops';
import { runPipeline } from './pipeline';
import type { AgentOp } from './ops-schema';
import { isRenderablyEmptySlide, pruneEmptyCreatedTrailingSlides } from './slide-hygiene';

function docWith(slides: Slide[]): Presentation {
  const doc = createPresentation('Hygiene');
  return { ...doc, slides };
}

function slide(id: string, patch: Partial<Slide> = {}): Slide {
  return { ...createSlide(`Slide ${id}`), id, ...patch };
}

function element(id = 'e1'): PresentationElement {
  return createElement('heading', { id, text: textFromString('Filled'), x: 96, y: 96, w: 600, h: 120 });
}

describe('legitimate empty editing state', () => {
  it('create_slide still produces an empty slide on purpose', () => {
    const before = docWith([slide('s1', { elements: [element()] })]);
    const after = applyCommand(before, {
      type: 'create_slide',
      label: 'new slide',
      payload: { name: 'New slide', slideId: 'slide-new' },
    } as never);
    const created = after.slides[after.slides.length - 1];
    expect(created.id).toBe('slide-new');
    expect(created.elements).toEqual([]);
    expect(created.source).toBeUndefined();
    // The guard *classifies* it as empty, which is exactly what lets the
    // post-build pass recognise an accident — the op itself is unchanged.
    expect(isRenderablyEmptySlide(created)).toBe(true);
  });
});

describe('post-build cleanup', () => {
  it('drops trailing slides this batch created after it finished filling one', () => {
    const before = docWith([slide('s1', { elements: [element('e0')] })]);
    const after = docWith([
      ...before.slides,
      slide('s2', { elements: [element('e1')] }),
      slide('s3'),
      slide('s4'),
    ]);
    const result = pruneEmptyCreatedTrailingSlides(before, after);
    expect(result.removedSlideIds).toEqual(['s3', 's4']);
    expect(result.document.slides.map((s) => s.id)).toEqual(['s1', 's2']);
  });

  it('keeps a batch that only creates blank slides — that is a legitimate request', () => {
    const before = docWith([slide('s1', { elements: [element('e0')] })]);
    const after = docWith([...before.slides, slide('s2'), slide('s3')]);
    const result = pruneEmptyCreatedTrailingSlides(before, after);
    expect(result.removedSlideIds).toEqual([]);
    expect(result.document.slides).toHaveLength(3);
  });

  it('keeps a filled created slide', () => {
    const before = docWith([slide('s1')]);
    const after = docWith([...before.slides, slide('s2', { elements: [element()] })]);
    expect(pruneEmptyCreatedTrailingSlides(before, after).removedSlideIds).toEqual([]);
  });

  it('keeps a theme-background slide — it is a design choice, not an accident', () => {
    const before = docWith([slide('s1')]);
    const after = docWith([...before.slides, slide('s2', { background: { fill: '#0b1020' } })]);
    expect(isRenderablyEmptySlide(after.slides[1])).toBe(false);
    expect(pruneEmptyCreatedTrailingSlides(before, after).removedSlideIds).toEqual([]);
  });

  it('keeps a slide whose content lives in an authored scene', () => {
    const before = docWith([slide('s1')]);
    const after = docWith([
      ...before.slides,
      slide('s2', { source: { html: '<div class="scene"><h1>Authored</h1></div>', css: '', js: '', sourceVersion: 1 } }),
    ]);
    expect(pruneEmptyCreatedTrailingSlides(before, after).removedSlideIds).toEqual([]);
  });

  it('keeps a hidden created slide (hidden on purpose is not empty)', () => {
    const before = docWith([slide('s1')]);
    const after = docWith([...before.slides, slide('s2', { hidden: true })]);
    expect(pruneEmptyCreatedTrailingSlides(before, after).removedSlideIds).toEqual([]);
  });

  it('never touches a slide that existed before this batch', () => {
    const before = docWith([slide('s0'), slide('s1', { elements: [element('e1')] })]);
    const after = docWith([...before.slides, slide('s2', { elements: [element('e2')] }), slide('s3')]);
    const result = pruneEmptyCreatedTrailingSlides(before, after);
    expect(result.removedSlideIds).toEqual(['s3']);
    expect(result.document.slides.map((s) => s.id)).toEqual(['s0', 's1', 's2']);
  });

  it('never empties the deck', () => {
    const before = docWith([]);
    const after = docWith([slide('s1')]);
    expect(pruneEmptyCreatedTrailingSlides(before, after).removedSlideIds).toEqual([]);
  });

  it('only removes the trailing run, not an accidental gap in the middle', () => {
    const before = docWith([slide('s1')]);
    const after = docWith([...before.slides, slide('s2'), slide('s3', { elements: [element()] })]);
    expect(pruneEmptyCreatedTrailingSlides(before, after).removedSlideIds).toEqual([]);
  });

  it('returns the same document object when nothing qualifies', () => {
    const before = docWith([slide('s1')]);
    const after = docWith([...before.slides, slide('s2', { elements: [element()] })]);
    expect(pruneEmptyCreatedTrailingSlides(before, after).document).toBe(after);
  });
});

describe('preview and commit stay in lockstep', () => {
  it('replays the build plus the guard deletes to the pruned document', () => {
    const base = docWith([slide('existing', { elements: [element()] })]);
    const ops: AgentOp[] = [
      { op: 'create_slide', ref: 'filled', name: 'Filled' },
      { op: 'create_slide', ref: 'orphan', name: 'Orphan' },
      { op: 'add_element', slideRef: 'filled', kind: 'rounded-rect', ref: 'shape', x: 100, y: 100, w: 240, h: 160 },
    ];
    const build = runPipeline(base, ops, 'existing');
    expect(build.ok).toBe(true);
    if (!build.ok) return;

    const hygiene = pruneEmptyCreatedTrailingSlides(base, build.document);
    expect(hygiene.removedSlideIds).toHaveLength(1);
    const guardOps: AgentOp[] = hygiene.removedSlideIds.map((slideId) => ({ op: 'delete_slide', slideId }));

    // This is exactly what the route appends for the client to replay.
    const replay = runPipeline(base, [...ops, ...guardOps], 'existing');
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.document.slides.map((s) => s.id)).toEqual(hygiene.document.slides.map((s) => s.id));
    expect(replay.document.slides.map((s) => s.id)).not.toContain(hygiene.removedSlideIds[0]);
    expect(replay.document.slides).toHaveLength(2);
  });
});