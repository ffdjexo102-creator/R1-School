// ─── R1 Presentation Studio: build steps (M8) ────────────────────────────────
// A slide's build is the ordered set of elements that carry an entrance
// animation. With `buildMode: 'auto'` (the M4 behaviour, and the default for
// every migrated document) they all play on slide entry. With
// `buildMode: 'manual'` the audience sees them revealed one per advance.
//
// Order is derived from PresentationState — never stored twice: stacking order
// (layerIndex, then id) is the author's build order, and only elements that
// actually have an entrance take part.

import type { PresentationElement, Slide } from './schema';
import { motionStepEnabled } from './motion';

export type BuildMode = 'auto' | 'manual';

export interface BuildPlan {
  mode: BuildMode;
  /** Element ids in reveal order (1-based positions are `index + 1`). */
  order: string[];
  total: number;
}

export function buildMode(slide: Pick<Slide, 'buildMode'>): BuildMode {
  return slide.buildMode === 'manual' ? 'manual' : 'auto';
}

/** Element ids that participate in this slide's build, in reveal order. */
export function buildOrder(slide: Slide): string[] {
  return slide.elements
    .filter((el) => !el.hidden && motionStepEnabled(el.animation?.entrance))
    .sort((a, b) => (a.layerIndex - b.layerIndex) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((el) => el.id);
}

export function buildPlan(slide: Slide): BuildPlan {
  const order = buildOrder(slide);
  const mode = buildMode(slide);
  return { mode, order, total: mode === 'manual' ? order.length : 0 };
}

export function clampStep(plan: BuildPlan, step: number): number {
  if (plan.total <= 0) return 0;
  return Math.min(Math.max(Math.floor(step), 0), plan.total);
}

/** Element ids visible on this slide after `step` reveals. */
export function visibleElementIds(slide: Slide, step: number): Set<string> {
  const plan = buildPlan(slide);
  const visible = new Set<string>();
  for (const el of slide.elements) {
    if (el.hidden) continue;
    if (plan.total === 0 || !motionStepEnabled(el.animation?.entrance)) {
      visible.add(el.id);
      continue;
    }
    const position = plan.order.indexOf(el.id);
    if (position >= 0 && position < clampStep(plan, step)) visible.add(el.id);
  }
  return visible;
}

/** True when advancing should reveal the next build element instead of the next slide. */
export function revealsNextStep(plan: BuildPlan, step: number): boolean {
  return plan.total > 0 && step < plan.total;
}

/** Human label for the presenter, e.g. `Step 2 of 3` or `No build`. */
export function buildLabel(plan: BuildPlan, step: number): string {
  if (plan.mode !== 'manual' || plan.total === 0) return '';
  return `Step ${clampStep(plan, step)} of ${plan.total}`;
}

export function hasBuildElements(slide: Slide): boolean {
  return buildOrder(slide).length > 0;
}

export type { PresentationElement };
