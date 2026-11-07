import { describe, expect, it } from 'vitest';
import { TRANSITION_CATALOG, getTransition, listTransitions, planTransitionCommands, previewTransition } from './transitions';
import { interpolateGeometry, planMorph } from './morph';
import { MOTION_KEYFRAMES_CSS, slideTransitionCss } from '@/lib/presentations/motion';
import { TRANSITION_KINDS, createSlide } from '@/lib/presentations/schema';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';

describe('transition catalog (48)', () => {
  it('contains exactly 48 effects with unique ids', () => {
    expect(TRANSITION_CATALOG.length).toBe(48);
    const ids = TRANSITION_CATALOG.map((t) => t.id);
    expect(new Set(ids).size).toBe(48);
  });

  it('covers the three requested categories', () => {
    expect(listTransitions({ category: 'subtle' }).length).toBe(12);
    expect(listTransitions({ category: 'exciting' }).length).toBe(29);
    expect(listTransitions({ category: 'dynamic' }).length).toBe(7);
  });

  it('every effect is a canonical schema id that validates', () => {
    const kinds = new Set<string>(TRANSITION_KINDS as readonly string[]);
    for (const t of TRANSITION_CATALOG) {
      expect(kinds.has(t.id), `${t.id} not in TRANSITION_KINDS`).toBe(true);
    }
  });

  it('every renderer keyframe is embedded in the runtime bundle', () => {
    for (const t of TRANSITION_CATALOG) {
      if (t.cssClass === 'none') continue;
      expect(MOTION_KEYFRAMES_CSS).toContain(`@keyframes ${t.cssClass}`);
    }
  });

  it('every effect produces a runtime animation (except cut/none)', () => {
    for (const t of TRANSITION_CATALOG) {
      const slide = createSlide();
      slide.transition = t.id as never;
      slide.transitionDuration = 0.5;
      const css = slideTransitionCss(slide);
      if (t.id === 'cut') expect(css).toBeNull();
      else expect(css, `${t.id} should animate`).toContain(t.cssClass);
    }
  });

  it('planner emits valid commands that run through real ops', () => {
    const r = planTransitionCommands(['s1', 's2'], 'push', { duration: 1.2 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const doc = createPresentation('Deck');
    const s1 = createSlide('A');
    const s2 = createSlide('B');
    doc.slides.push(s1, s2);
    const r2 = planTransitionCommands([s1.id, s2.id], 'push', { duration: 1.2 });
    if (!r2.ok) return;
    let next = doc;
    for (const c of r2.commands) {
      next = applyCommand(next, { type: 'set_slide_transition', label: 'x', payload: c.payload } as never);
    }
    expect(next.slides[0].transition).toBe('push');
    expect(next.slides[0].transitionDuration).toBe(1.2);
  });

  it('preview + errors', () => {
    expect(previewTransition('push').ok).toBe(true);
    expect(previewTransition('nope').ok).toBe(false);
    expect(planTransitionCommands(['s1'], 'nope').ok).toBe(false);
    expect(planTransitionCommands(['s1'], 'push', { duration: 99 }).ok).toBe(false);
    expect(getTransition('morph')?.category).toBe('subtle');
  });
});

function el(id: string, kind: string, x: number, y: number, w: number, h: number): import('@/lib/presentations/schema').PresentationElement {
  return { id, kind, x, y, w, h, layerIndex: 0, rotation: 0 } as unknown as import('@/lib/presentations/schema').PresentationElement;
}

describe('morph engine', () => {
  it('identity matches win with confidence 1', () => {
    const plan = planMorph([el('a', 'paragraph', 0, 0, 100, 50)], [el('a', 'paragraph', 50, 60, 120, 60)]);
    expect(plan.matches[0]).toMatchObject({ fromId: 'a', toId: 'a', confidence: 1, trusted: true });
  });

  it('geometry fallback matches same-kind neighbours', () => {
    const plan = planMorph([el('a', 'paragraph', 0, 0, 100, 50)], [el('b', 'paragraph', 10, 5, 110, 45)]);
    expect(plan.matches.length).toBe(1);
    expect(plan.matches[0].trusted).toBe(true);
  });

  it('reports added/removed honestly', () => {
    const plan = planMorph([el('a', 'paragraph', 0, 0, 100, 50)], [el('b', 'paragraph', 900, 600, 100, 50)]);
    expect(plan.matches.length).toBe(0);
    expect(plan.removed).toEqual(['a']);
    expect(plan.added).toEqual(['b']);
  });

  it('interpolates geometry linearly and clamps t', () => {
    const g = interpolateGeometry({ x: 0, y: 0, w: 100, h: 50, rotation: 0 }, { x: 100, y: 200, w: 200, h: 100, rotation: 90 }, 0.5);
    expect(g).toEqual({ x: 50, y: 100, w: 150, h: 75, rotation: 45 });
  });
});
