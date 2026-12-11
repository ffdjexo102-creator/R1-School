import { describe, expect, it } from 'vitest';
import { buildLabel, buildOrder, buildPlan, clampStep, countHtmlFragments, exitMap, hasBuildElements, htmlFragmentSteps, revealCss, revealsNextStep, visibleElementIds } from './build';
import { applyCommand } from './ops';
import { createPresentation } from './schema';
import type { Slide } from './schema';

function slideWith(elements: Array<Partial<Slide['elements'][number]> & { id: string }>): Slide {
  let doc = createPresentation('Build');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S' } });
  const slideId = doc.slides[0].id;
  for (const el of elements) {
    doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'heading' } });
    const last = doc.slides[0].elements[doc.slides[0].elements.length - 1];
    const merged = { ...last, ...el, id: el.id, kind: el.kind ?? 'heading' } as Slide['elements'][number];
    doc.slides[0].elements[doc.slides[0].elements.length - 1] = merged;
  }
  return doc.slides[0];
}

const entrance = (type: string, duration = 0.4) => ({ entrance: { type, duration } });

describe('build steps', () => {
  it('only elements with an enabled entrance take part', () => {
    const slide = slideWith([
      { id: 'b1', layerIndex: 0, animation: entrance('fade') },
      { id: 'a1', layerIndex: 1 },
      { id: 'b2', layerIndex: 2, animation: entrance('zoom') },
      { id: 'z1', layerIndex: 3, animation: { entrance: { type: 'fade', duration: 0 } } },
    ]);
    expect(buildOrder(slide)).toEqual(['b1', 'b2']);
    expect(hasBuildElements(slide)).toBe(true);
  });

  it('plays emphasis whenever an element is revealed (M9)', () => {
    const motion = { entrance: { type: 'fade' as const, duration: 0.4 }, emphasis: { type: 'pulse' as const, duration: 0.6 } };
    // Entrance and emphasis land together on every reveal.
    expect(revealCss(motion, 0, false)).toBe('r1-mo-fade 0.4s ease-out 0s both, r1-mo-pulse 0.6s ease-out 0s both');
    expect(revealCss(motion, 2, false)).toBe(revealCss(motion, 0, false));
    // No entrance: emphasis alone still plays.
    expect(revealCss({ emphasis: { type: 'highlight' as const } }, 3, false)).toBe('r1-mo-highlight 0.4s ease-out 0s both');
    // Reduced motion: nothing animates.
    expect(revealCss(motion, 2, true)).toBeNull();
    expect(revealCss(undefined, 0, false)).toBeNull();
  });

  it('maps exits for elements leaving a slide (M9)', () => {
    const slide = slideWith([
      { id: 'x1', layerIndex: 0, animation: { exit: { type: 'fade' } } },
      { id: 'x2', layerIndex: 1 },
      { id: 'x3', layerIndex: 2, hidden: true, animation: { exit: { type: 'fade' } } },
    ]);
    const exits = exitMap(slide, false);
    expect([...exits.keys()]).toEqual(['x1']);
    expect(exits.get('x1')).toBe('r1-mo-fade-out 0.4s ease-out 0s both');
    expect(exitMap(slide, true).size).toBe(0);
  });

  it('orders by stacking, then by id (deterministic, no hidden elements)', () => {
    const slide = slideWith([
      { id: 'zz', layerIndex: 5, animation: entrance('fade') },
      { id: 'aa', layerIndex: 5, animation: entrance('fade') },
      { id: 'mm', layerIndex: 1, animation: entrance('fade') },
      { id: 'hidden-build', layerIndex: 0, hidden: true, animation: entrance('fade') },
    ]);
    expect(buildOrder(slide)).toEqual(['mm', 'aa', 'zz']);
    expect(buildOrder(slide)).toEqual(buildOrder(slide));
  });

  it('auto mode never builds steps (M4 behaviour preserved)', () => {
    const slide = slideWith([{ id: 'b1', layerIndex: 0, animation: entrance('fade') }]);
    const plan = buildPlan(slide);
    expect(plan.mode).toBe('auto');
    expect(plan.total).toBe(0);
    expect(revealsNextStep(plan, 0)).toBe(false);
    expect(buildLabel(plan, 0)).toBe('');
    // Everything is visible immediately, exactly as before M8.
    expect([...visibleElementIds(slide, 0)]).toEqual(['b1']);
  });

  it('manual mode reveals one element per step', () => {
    const slide = slideWith([
      { id: 'b1', layerIndex: 0, animation: entrance('fade') },
      { id: 'plain', layerIndex: 1 },
      { id: 'b2', layerIndex: 2, animation: entrance('slide-up') },
    ]);
    slide.buildMode = 'manual';
    const plan = buildPlan(slide);
    expect(plan.total).toBe(2);

    expect([...visibleElementIds(slide, 0)].sort()).toEqual(['plain']);
    expect(revealsNextStep(plan, 0)).toBe(true);
    expect([...visibleElementIds(slide, 1)].sort()).toEqual(['b1', 'plain']);
    expect([...visibleElementIds(slide, 2)].sort()).toEqual(['b1', 'b2', 'plain']);
    expect(revealsNextStep(plan, 2)).toBe(false);
    expect(buildLabel(plan, 1)).toBe('Step 1 of 2');
  });

  it('clamps out-of-range and fractional steps', () => {
    const slide = slideWith([{ id: 'b1', layerIndex: 0, animation: entrance('fade') }]);
    slide.buildMode = 'manual';
    const plan = buildPlan(slide);
    expect(clampStep(plan, -3)).toBe(0);
    expect(clampStep(plan, 99)).toBe(1);
    expect(clampStep(plan, 1.7)).toBe(1);
    expect(clampStep(buildPlan(slideWith([{ id: 'x' }])), 5)).toBe(0);
  });

  it('a manual slide without entrance animations behaves like an auto slide', () => {
    const slide = slideWith([{ id: 'p1', layerIndex: 0 }]);
    slide.buildMode = 'manual';
    const plan = buildPlan(slide);
    expect(plan.total).toBe(0);
    expect(buildLabel(plan, 0)).toBe('');
    expect([...visibleElementIds(slide, 0)]).toEqual(['p1']);
  });

  it('parses unique 1..24 HTML data-fragment attributes and integrates manual build stepping', () => {
    const slide = slideWith([{ id: 'bg', layerIndex: 0 }]);
    slide.source = {
      html: `<section class="r1-stage">
        <div data-fragment="3">Step 3</div>
        <div data-fragment="1">Step 1</div>
        <div data-fragment="3">Duplicate step 3</div>
        <div data-fragment="0">Out of range low</div>
        <div data-fragment="99">Out of range high</div>
        <div data-fragment="6">Step 6</div>
      </section>`,
      css: '.r1-stage {}',
      js: '',
      sourceVersion: 1,
    };

    expect(htmlFragmentSteps(slide)).toEqual([1, 3, 6]);
    expect(countHtmlFragments(slide)).toBe(3);

    slide.buildMode = 'auto';
    expect(buildPlan(slide).total).toBe(0);

    slide.buildMode = 'manual';
    const manualPlan = buildPlan(slide);
    expect(manualPlan.total).toBe(3);
    expect(buildLabel(manualPlan, 2)).toBe('Step 2 of 3');
  });
});
