import { describe, expect, it } from 'vitest';
import { applyCommand } from '../ops';
import { createPresentation } from '../schema';
import type { Presentation } from '../schema';
import { runPipeline } from './pipeline';
import type { AgentOp } from './ops-schema';

function seeded(): { doc: Presentation; slideId: string; titleId: string; rectId: string } {
  let doc = createPresentation('Pipe');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
  const slideId = doc.slides[0].id;
  doc = applyCommand(doc, { type: 'add_element', label: 't', payload: { slideId, kind: 'heading', x: 96, y: 80 } });
  doc = applyCommand(doc, { type: 'add_element', label: 'r', payload: { slideId, kind: 'rect', x: 96, y: 300 } });
  const [titleId, rectId] = doc.slides[0].elements.map((e) => e.id);
  return { doc, slideId, titleId, rectId };
}

const textOf = (s: string) => ({
  paragraphs: [{ id: '', runs: [{ text: s, weight: 'normal' as const, italic: false, underline: false }] }],
  alignment: 'start' as const, lineHeight: 1.2, letterSpacing: 0, overflow: 'visible' as const, autoFit: false,
});

describe('agent pipeline', () => {
  it('applies a small edit directly (no preview)', () => {
    const { doc, slideId, titleId } = seeded();
    const ops: AgentOp[] = [{ op: 'update_text', slideId, elementId: titleId, text: textOf('Bigger') }];
    const res = runPipeline(doc, ops, slideId, false);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.needsPreview).toBe(false);
    expect(res.document.slides[0].elements[0].text?.paragraphs[0].runs[0].text).toBe('Bigger');
    expect(res.summary.modifiedElements).toBe(1);
    expect(res.summary.lines.length).toBeGreaterThan(0);
  });

  it('requires preview for broad changes', () => {
    const { doc, slideId, titleId, rectId } = seeded();
    const ops: AgentOp[] = [
      { op: 'move_element', slideId, moves: { [titleId]: { x: 10, y: 10 } } },
      { op: 'resize_element', slideId, elementId: rectId, w: 300, h: 200 },
      { op: 'add_element', slideId, kind: 'paragraph' },
      { op: 'add_element', slideId, kind: 'image-slot', props: { imageSlot: { subject: 'Map' } } },
    ];
    const res = runPipeline(doc, ops, slideId, false);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.needsPreview).toBe(true);
    expect(res.summary.createdElements).toBe(2);
  });

  it('requires preview for deletions and theme changes', () => {
    const { doc, slideId, titleId } = seeded();
    const del = runPipeline(doc, [{ op: 'remove_element', slideId, elementIds: [titleId] }], slideId, false);
    expect(del.ok && del.needsPreview).toBe(true);
    const theme = runPipeline(doc, [{ op: 'apply_theme', theme: 'R1 Ink' }], slideId, false);
    expect(theme.ok && theme.needsPreview).toBe(true);
    if (theme.ok) expect(theme.document.theme.name).toBe('R1 Ink');
  });

  it('aborts the whole transaction on one bad op (no partial commit)', () => {
    const { doc, slideId, titleId } = seeded();
    const before = JSON.stringify(doc);
    const ops: AgentOp[] = [
      { op: 'update_text', slideId, elementId: titleId, text: textOf('Good') },
      { op: 'resize_element', slideId, elementId: 'el-missing', w: 10, h: 10 },
    ];
    const res = runPipeline(doc, ops, slideId, false);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors[0].index).toBe(1);
    expect(JSON.stringify(doc)).toBe(before);
  });

  it('rejects capability violations (text ops on shapes)', () => {
    const { doc, slideId, rectId } = seeded();
    const res = runPipeline(doc, [{ op: 'update_text', slideId, elementId: rectId, text: textOf('x') }], slideId, false);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors[0].message).toMatch(/typography/);
  });

  it('rejects unknown ids and unknown themes', () => {
    const { doc, slideId } = seeded();
    expect(runPipeline(doc, [{ op: 'remove_element', slideId, elementIds: ['nope'] }], slideId, false).ok).toBe(false);
    expect(runPipeline(doc, [{ op: 'apply_theme', theme: 'Neon Dreams' }], slideId, false).ok).toBe(false);
  });

  it('chains refs across a batch (slide ref + element ref)', () => {
    const { doc } = seeded();
    const ops: AgentOp[] = [
      { op: 'create_slide', ref: 's2', name: 'Second' },
      { op: 'add_element', slideRef: 's2', kind: 'slide-title', ref: 't2', props: { text: textOf('Hello') } },
      { op: 'update_text', slideRef: 's2', elementId: 't2', text: textOf('Hello edited') },
    ];
    // default slide resolves non-scoped ops; slideRef/ref carry the rest.
    const res = runPipeline(doc, ops, doc.slides[0].id, false);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.document.slides).toHaveLength(2);
    const second = res.document.slides[1];
    expect(second.elements[0].text?.paragraphs[0].runs[0].text).toBe('Hello edited');
    expect(res.summary.createdSlides).toBe(1);
  });

  it('builds every slide of a multi-slide deck as its own slide', () => {
    // Bug B regression: a deck request arrives as N create_slide ops plus one
    // scene per slide. Each slide must keep its OWN scene — one slide, one
    // idea — instead of everything landing on (and overwriting) slide 1.
    const { doc } = seeded();
    const ops: AgentOp[] = [1, 2, 3, 4].flatMap((n) => [
      { op: 'create_slide', ref: `s${n}`, name: `Slide ${n}` },
      {
        op: 'set_slide_source',
        slideRef: `s${n}`,
        source: {
          html: `<section class="scene"><h1>Slide ${n}</h1></section>`,
          css: `.scene{color:#111}.scene h1{animation:reveal .5s ease-out infinite}`,
        },
      },
    ]) as AgentOp[];
    const res = runPipeline(doc, ops, doc.slides[0].id, false);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.document.slides).toHaveLength(5); // the seeded slide + four created
    const created = res.document.slides.slice(1);
    expect(new Set(created.map((s) => s.id)).size).toBe(4);
    created.forEach((slide, i) => {
      expect(slide.source?.html, `slide ${i + 1}`).toContain(`Slide ${i + 1}`);
      // and the scene it kept is the one written for it, not a shared copy
      expect(slide.source?.sourceVersion).toBe(1);
    });
    // The slide that already existed is untouched by the batch.
    expect(res.document.slides[0].source).toBeUndefined();
    expect(res.summary.createdSlides).toBe(4);
  });

  it('bounds an animation loop the agent wrote into a slide scene', () => {
    // Bug A regression: `infinite` would replay the reveal forever in Present
    // mode ("the animations never stop restarting"). The agent's own CSS is
    // bounded deterministically, on every path that emits code.
    const { doc, slideId } = seeded();
    const ops: AgentOp[] = [{
      op: 'set_slide_source',
      slideId,
      // Type-only assertion (same convention as design-command.test.ts): the
      // agent-op variant types the defaulted js field as required, while the
      // runtime schema (zod default '') treats its absence as an empty
      // string. Staying keyless keeps the exact runtime behavior this
      // regression pins against.
      source: {
        html: '<section class="scene"><h1 class="reveal">Title</h1></section>',
        css: '.scene .reveal{animation:reveal-up 0.6s ease-out infinite}',
      },
    } as unknown as AgentOp];
    const res = runPipeline(doc, ops, slideId, false);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const css = res.document.slides[0].source?.css ?? '';
    expect(css).not.toMatch(/\binfinite\b/);
    expect(css).toMatch(/animation:\s*reveal-up 0\.6s ease-out 1 forwards\b/);
  });

  it('holds the end state of a hidden reveal in a slide scene', () => {
    // Bug B regression: a reveal that starts from `opacity: 0` with a finite
    // animation and no fill mode plays once and then snaps back to hidden — the
    // slide paints, then empties. The agent's CSS is repaired at the one place
    // every code path passes through, so the stored scene keeps its content.
    const { doc, slideId } = seeded();
    const ops: AgentOp[] = [{
      op: 'set_slide_source',
      slideId,
      source: {
        html: '<section class="scene"><h1 class="reveal">Title</h1></section>',
        css: '.scene .reveal{opacity:0;animation:reveal-up 0.6s ease-out}',
      },
    } as unknown as AgentOp];
    const res = runPipeline(doc, ops, slideId, false);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const css = res.document.slides[0].source?.css ?? '';
    expect(css).toMatch(/animation:\s*reveal-up 0\.6s ease-out forwards\b/);
    expect(css).toMatch(/opacity:\s*0/); // the starting state is preserved
  });

  it('creates image slots with subjects, never URLs', () => {
    const { doc, slideId } = seeded();
    const ops: AgentOp[] = [{ op: 'add_element', slideId, kind: 'image-slot', props: { imageSlot: { subject: 'Modern wind farm at dusk' } } }];
    const res = runPipeline(doc, ops, slideId, false);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const slot = res.document.slides[0].elements.find((e) => e.kind === 'image-slot');
    expect(slot?.imageSlot?.subject).toBe('Modern wind farm at dusk');
    expect(slot?.imageSlot?.status).toBe('missing');
    expect(res.summary.lines.some((l) => /image slot/i.test(l))).toBe(true);
  });

  it('aligns and distributes through composition ops', () => {
    const { doc, slideId, titleId, rectId } = seeded();
    const res = runPipeline(doc, [
      { op: 'align', slideId, elementIds: [titleId, rectId], alignOp: 'left' },
    ], slideId, false);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const [a, b] = res.document.slides[0].elements;
    expect(a.x).toBe(b.x);
  });

  it('sets and clears animation through the agent op', () => {
    const { doc, slideId, titleId } = seeded();
    const set = runPipeline(doc, [
      { op: 'set_animation', slideId, elementId: titleId, animation: { entrance: { type: 'slide-up', duration: 0.6 } } },
    ], slideId, false);
    expect(set.ok).toBe(true);
    if (!set.ok) return;
    expect(set.document.slides[0].elements[0].animation?.entrance?.type).toBe('slide-up');
    const clear = runPipeline(set.document, [
      { op: 'set_animation', slideId, elementId: titleId, animation: null },
    ], slideId, false);
    expect(clear.ok).toBe(true);
    if (!clear.ok) return;
    expect(clear.document.slides[0].elements[0].animation).toBeUndefined();
  });
});
