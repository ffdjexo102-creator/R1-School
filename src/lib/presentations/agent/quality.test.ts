// ─── M10 quality loop ───────────────────────────────────────────────────────
import { describe, expect, it, vi } from 'vitest';
import { inspectPresentation, runRefineLoop } from './quality';
import { applyCommand } from '../ops';
import { createElement } from '../registry';
import { createPresentation, createSlide, newId, textFromString } from '../schema';
import type { Presentation } from '../schema';
import type { AgentOp } from './ops-schema';

function docWith(elements: ReturnType<typeof createElement>[]): Presentation {
  const slide = createSlide('S');
  slide.elements = elements;
  return { ...createPresentation('Deck'), slides: [slide] };
}

const heading = (over: Partial<ReturnType<typeof createElement>> = {}) => {
  const el = createElement('heading', { x: 96, y: 96, w: 600, h: 120, ...over });
  el.id = newId('el');
  return el;
};

describe('deterministic inspection', () => {
  it('finds nothing wrong with a sane slide', () => {
    const el = heading();
    el.text = textFromString('Photosynthesis');
    el.text.paragraphs[0].runs[0].fontSize = 64;
    const doc = docWith([el]);
    const report = inspectPresentation(doc);
    expect(report.weaknesses.filter((w) => w.severity >= 50)).toHaveLength(0);
  });

  it('flags an element that leaves the canvas', () => {
    const el = heading({ x: 1200, y: 96 });
    const report = inspectPresentation(docWith([el]));
    expect(report.weaknesses.some((w) => w.kind === 'off-canvas')).toBe(true);
  });

  it('flags overlapping content elements', () => {
    const a = heading({ x: 100, y: 100, w: 400, h: 300 });
    const b = heading({ x: 200, y: 200, w: 400, h: 300 });
    const report = inspectPresentation(docWith([a, b]));
    expect(report.weaknesses.some((w) => w.kind === 'overlap')).toBe(true);
  });

  it('flags unreadably small text', () => {
    const el = heading();
    el.text = textFromString('tiny');
    el.text.paragraphs[0].runs[0].fontSize = 8;
    const report = inspectPresentation(docWith([el]));
    expect(report.weaknesses.some((w) => w.kind === 'tiny-text')).toBe(true);
  });

  it('flags low contrast text against the slide background', () => {
    const el = heading();
    el.text = textFromString('hard to read');
    el.text.paragraphs[0].runs[0].fontSize = 40;
    el.text.paragraphs[0].runs[0].color = '#eeeeee';
    const doc = docWith([el]);
    doc.slides[0].background = { fill: '#ffffff' };
    const report = inspectPresentation(doc);
    expect(report.weaknesses.some((w) => w.kind === 'low-contrast')).toBe(true);
  });

  it('flags an empty slide and an unnamed slide', () => {
    const doc = docWith([]);
    doc.slides[0].name = '';
    const kinds = inspectPresentation(doc).weaknesses.map((w) => w.kind);
    expect(kinds).toContain('thin-content');
    expect(kinds).toContain('inconsistent-name');
  });

  it('flags a custom block that cannot render anything', () => {
    const el = createElement('html', { x: 96, y: 96, w: 600, h: 300 });
    el.id = newId('el');
    el.code = { html: '', css: '.a{color:red}', js: '' };
    const report = inspectPresentation(docWith([el]));
    expect(report.weaknesses.some((w) => w.kind === 'broken-code')).toBe(true);
  });

  it('produces a report the model can read', () => {
    const report = inspectPresentation(docWith([heading({ x: 1300 })]));
    expect(report.report).toContain('slide 1');
    expect(report.report.length).toBeGreaterThan(10);
  });
});

describe('bounded refine loop', () => {
  const offCanvas = () => docWith([heading({ x: 1200, y: 96, w: 400, h: 200 })]);

  it('adopts a refinement that reduces weaknesses', async () => {
    const seed = offCanvas();
    const target = seed.slides[0].elements[0];
    const slideId = seed.slides[0].id;
    const loop = await runRefineLoop(seed, (ops) => applyCommand(seed, { ...ops[0], type: 'move_element', label: 'r', payload: { slideId, moves: (ops[0] as { moves: unknown }).moves } } as never), {
      maxPasses: 1,
      refiner: async () => [{ op: 'move_element', moves: { [target.id]: { x: 96, y: 96 } } }],
    });
    expect(loop.passes).toBe(1);
    expect(loop.resolved).toBeGreaterThan(0);
    expect(loop.document.slides[0].elements[0].x).toBe(96);
  });

  it('keeps the first valid result when the refinement cannot be applied', async () => {
    const seed = offCanvas();
    const before = JSON.stringify(seed);
    const loop = await runRefineLoop(seed, () => null, {
      maxPasses: 2,
      refiner: async () => [{ op: 'move_element', moves: { nope: { x: 1, y: 1 } } }],
    });
    expect(loop.passes).toBe(0);
    expect(JSON.stringify(loop.document)).toBe(before);
    expect(loop.notes.join(' ')).toContain('invalid document');
  });

  it('discards a refinement that makes the deck worse', async () => {
    const seed = offCanvas();
    // Strictly worse: the same off-canvas element plus two more defects.
    const worse = docWith([
      heading({ x: 1250, y: 700, w: 400, h: 200 }),
      heading({ x: -900, y: 40, w: 300, h: 200 }),
      heading({ x: 60, y: 600, w: 300, h: 200 }),
    ]);
    const loop = await runRefineLoop(seed, () => worse, {
      maxPasses: 1,
      refiner: async () => [{ op: 'noop' } as unknown as AgentOp],
    });
    expect(loop.passes).toBe(0);
    expect(loop.document.slides[0].elements).toHaveLength(1);
    expect(loop.document.slides[0].elements[0].x).toBe(1200);
    expect(loop.notes.join(' ')).toContain('worse');
  });

  it('stops after the configured number of passes', async () => {
    const seed = offCanvas();
    const slideId = seed.slides[0].id;
    const refiner = vi.fn(async (): Promise<AgentOp[]> => [
      { op: 'move_element', slideId, moves: { [seed.slides[0].elements[0].id]: { x: 96, y: 96 } } },
    ]);
    const loop = await runRefineLoop(seed, (ops) => applyCommand(seed, { ...ops[0], type: 'move_element', label: 'r', payload: { slideId, moves: (ops[0] as { moves: unknown }).moves } } as never), { maxPasses: 3, refiner });
    // One move fixes the only weakness, so the loop must stop early.
    expect(refiner.mock.calls.length).toBeLessThanOrEqual(1);
    expect(loop.passes).toBeLessThanOrEqual(3);
  });

  it('survives a refiner that throws', async () => {
    const seed = offCanvas();
    const loop = await runRefineLoop(seed, () => null, {
      maxPasses: 1,
      refiner: async () => { throw new Error('model exploded'); },
    });
    expect(loop.passes).toBe(0);
    expect(loop.notes.join(' ')).toContain('model exploded');
  });

  it('does nothing when there is nothing to fix', async () => {
    const el = heading();
    el.text = textFromString('Fine');
    el.text.paragraphs[0].runs[0].fontSize = 64;
    const seed = docWith([el]);
    const refiner = vi.fn(async (): Promise<AgentOp[]> => []);
    const loop = await runRefineLoop(seed, (ops) => applyCommand(seed, { ...ops[0], type: 'rename_slide', label: 'r', payload: { slideId: seed.slides[0].id, name: 'x' } } as never), { maxPasses: 2, refiner });
    expect(refiner).not.toHaveBeenCalled();
    expect(loop.passes).toBe(0);
  });

  it('keeps refining while recheck reports outstanding requirements', async () => {
    const el = heading();
    el.text = textFromString('Fine');
    el.text.paragraphs[0].runs[0].fontSize = 64;
    const seed = docWith([el]);
    let unmet = ['requirement not satisfied: "Include a chart of magma volume."'];
    let seenIssues: string[] | undefined;
    const refiner = vi.fn(async (input: { extraIssues?: string[] }): Promise<AgentOp[]> => {
      seenIssues = input.extraIssues;
      unmet = [];
      return [{ op: 'rename_slide', slideId: seed.slides[0].id, name: 'Renamed' }];
    });
    const loop = await runRefineLoop(seed, (ops) => applyCommand(seed, { ...ops[0], type: 'rename_slide', label: 'r', payload: { slideId: seed.slides[0].id, name: 'x' } } as never), {
      maxPasses: 2,
      refiner,
      recheck: () => unmet,
    });
    expect(refiner).toHaveBeenCalledTimes(1);
    expect(seenIssues).toEqual(['requirement not satisfied: "Include a chart of magma volume."']);
    expect(loop.passes).toBe(1);
    expect(loop.extraRemaining).toBe(0);
  });

  it('discards a pass that fixes layout by dropping a requirement', async () => {
    const seed = offCanvas();
    let calls = 0;
    const loop = await runRefineLoop(seed, (ops) => applyCommand(seed, { ...ops[0], type: 'move_element', label: 'r', payload: { slideId: seed.slides[0].id, moves: (ops[0] as { moves: unknown }).moves } } as never), {
      maxPasses: 1,
      refiner: async () => [{ op: 'move_element', moves: { [seed.slides[0].elements[0].id]: { x: 96, y: 96 } } }],
      recheck: () => {
        calls += 1;
        return calls === 1 ? [] : ['requirement not satisfied: "keep the chart"'];
      },
    });
    expect(loop.passes).toBe(0);
    expect(loop.notes.join(' ')).toContain('worse');
    expect(loop.document.slides[0].elements[0].x).toBe(1200);
  });
});
