// ─── R1 Presentation Studio: build steps (M8, M11 DeckCraft parity) ─────────
// A slide's build is the ordered set of elements that carry an entrance
// animation. With `buildMode: 'auto'` they all play on slide entry. With
// `buildMode: 'manual'` the audience sees them revealed one step per advance.
//
// M11: animations carry a DeckCraft-style `start` trigger:
//   onClick       — its own build step (the default; legacy behaviour)
//   withPrevious  — joins the current step (plays with the click)
//   afterPrevious — joins the current step, delayed until the previous
//                   animation in the step has finished
// Order comes from the optional `order` field (set by the Animations panel's
// reorder), falling back to stacking order (layerIndex, then id) — which is
// what every pre-M11 document does.

import type { ElementMotion, PresentationElement, Slide } from './schema';
import { emphasisCss, entranceCss, exitCss, motionStepEnabled } from './motion';

export type BuildMode = 'auto' | 'manual';

export interface BuildStepGroup {
  /** Element ids in reveal order within this step. */
  elementIds: string[];
}

export interface BuildPlan {
  mode: BuildMode;
  /** Element ids in reveal order (1-based positions are `index + 1`). */
  order: string[];
  /** Number of manual steps (0 for auto). */
  total: number;
  /** Step groups in order (empty in auto mode). */
  groups: BuildStepGroup[];
}

export function buildMode(slide: Pick<Slide, 'buildMode'>): BuildMode {
  return slide.buildMode === 'manual' ? 'manual' : 'auto';
}

function entranceOrder(el: PresentationElement): number {
  const o = el.animation?.entrance?.order;
  return typeof o === 'number' ? o : el.layerIndex;
}

/** Element ids that participate in this slide's build, in reveal order. */
export function buildOrder(slide: Slide): string[] {
  return slide.elements
    .filter((el) => !el.hidden && motionStepEnabled(el.animation?.entrance))
    .sort((a, b) => (entranceOrder(a) - entranceOrder(b)) || (a.layerIndex - b.layerIndex) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((el) => el.id);
}

/** Group the build order into reveal steps (onClick starts a new step). */
export function buildGroups(slide: Slide): BuildStepGroup[] {
  const byId = new Map(slide.elements.map((el) => [el.id, el]));
  const groups: BuildStepGroup[] = [];
  for (const id of buildOrder(slide)) {
    const start = byId.get(id)?.animation?.entrance?.start ?? 'onClick';
    if (start !== 'onClick' && groups.length > 0) {
      groups[groups.length - 1].elementIds.push(id);
    } else {
      groups.push({ elementIds: [id] });
    }
  }
  return groups;
}

/**
 * Extra delay (seconds) to add to an element's own delay when it starts
 * `afterPrevious`: the summed durations of what plays before it within its
 * step. Elements not in the map need no offset.
 */
export function groupDelayOffsets(slide: Slide): Map<string, number> {
  const offsets = new Map<string, number>();
  const byId = new Map(slide.elements.map((el) => [el.id, el]));
  for (const group of buildGroups(slide)) {
    let cursor = 0;
    for (const id of group.elementIds) {
      const el = byId.get(id);
      const entrance = el?.animation?.entrance;
      const start = entrance?.start ?? 'onClick';
      const own = (entrance?.delay ?? 0) + (entrance?.duration ?? 0.4);
      if (start === 'afterPrevious') offsets.set(id, Math.max(0, cursor));
      cursor += own;
    }
  }
  return offsets;
}

const HTML_FRAGMENT_RE = /\bdata-fragment\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/gi;

/**
 * Parse unique positive fragment step indices (`1..24`) declared via `data-fragment="N"`
 * in `slide.source?.html`, sorted ascending.
 */
export function htmlFragmentSteps(slide: Slide): number[] {
  const html = slide.source?.html;
  if (!html) return [];
  const steps = new Set<number>();
  HTML_FRAGMENT_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = HTML_FRAGMENT_RE.exec(html)) !== null) {
    const raw = match[1] ?? match[2] ?? match[3] ?? '';
    const num = Number.parseInt(raw, 10);
    if (Number.isFinite(num) && num >= 1 && num <= 24) {
      steps.add(num);
    }
  }
  return Array.from(steps).sort((a, b) => a - b);
}

/** Count distinct manual fragment reveal stops declared in `slide.source?.html`. */
export function countHtmlFragments(slide: Slide): number {
  return htmlFragmentSteps(slide).length;
}

export function buildPlan(slide: Slide): BuildPlan {
  const order = buildOrder(slide);
  const mode = buildMode(slide);
  const groups = mode === 'manual' ? buildGroups(slide) : [];
  const htmlFragments = mode === 'manual' ? countHtmlFragments(slide) : 0;
  return { mode, order, total: Math.max(groups.length, htmlFragments), groups };
}

export function clampStep(plan: BuildPlan, step: number): number {
  if (plan.total <= 0) return 0;
  return Math.min(Math.max(Math.floor(step), 0), plan.total);
}

/** Element ids visible on this slide after `step` reveals. */
export function visibleElementIds(slide: Slide, step: number): Set<string> {
  const plan = buildPlan(slide);
  const visible = new Set<string>();
  const steps = clampStep(plan, step);
  const revealed = new Set(plan.groups.slice(0, steps).flatMap((g) => g.elementIds));
  for (const el of slide.elements) {
    if (el.hidden) continue;
    if (plan.total === 0 || !motionStepEnabled(el.animation?.entrance)) {
      visible.add(el.id);
      continue;
    }
    if (revealed.has(el.id)) visible.add(el.id);
  }
  return visible;
}

/** True when advancing should reveal the next build step instead of the next slide. */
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

/**
 * When an element appears, its entrance plays and its emphasis — if the
 * author set one — plays with it, as one deterministic CSS list (legacy
 * reveal behavior preserved). `extraDelay` (seconds) shifts timing for
 * afterPrevious grouping.
 */
export function revealCss(motion: ElementMotion | undefined, _position: number, reduced: boolean, extraDelay = 0): string | null {
  if (reduced) return null;
  const entrance = entranceCss(motion, extraDelay).animation;
  const emphasis = emphasisCss(motion, extraDelay).animation;
  if (entrance && emphasis) return `${entrance}, ${emphasis}`;
  return entrance ?? emphasis;
}

/**
 * M9: elements leaving a built slide exit with their exit animation, if any.
 * Returns a CSS `animation` value per element id; elements without an exit
 * animation are absent from the map (they simply disappear).
 */
export function exitMap(slide: Slide, reduced: boolean): Map<string, string> {
  const out = new Map<string, string>();
  if (reduced) return out;
  for (const el of slide.elements) {
    if (el.hidden) continue;
    const css = exitCss(el.animation).animation;
    if (css) out.set(el.id, css);
  }
  return out;
}

export type { PresentationElement };
