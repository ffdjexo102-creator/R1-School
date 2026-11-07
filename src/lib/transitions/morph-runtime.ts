// ─── Morph runtime driver ────────────────────────────────────────────────────
// Builds the animation payload for a morph transition between two slides.
// The present runtime renders both slides' elements during the window;
// matched pairs interpolate geometry, removed pairs fade out, added pairs
// fade in. Pure + tested; the component applies it.

import type { PresentationElement } from '@/lib/presentations/schema';
import { planMorph, type MorphPlan } from './morph';

export interface MorphKeyframes {
  /** Per-matched-element keyframe set (0→50→100%). */
  animated: {
    elementId: string;
    to: { x: number; y: number; w: number; h: number; rotation: number };
    from: { x: number; y: number; w: number; h: number; rotation: number };
    mid: { x: number; y: number; w: number; h: number; rotation: number };
    trusted: boolean;
  }[];
  removedIds: string[];
  addedIds: string[];
  duration: number;
}

export function buildMorphPayload(
  previous: PresentationElement[],
  next: PresentationElement[],
  duration = 0.8,
  reduced = false
): { plan: MorphPlan; payload: MorphKeyframes | null } {
  const plan = planMorph(previous, next);
  if (reduced || plan.confidence === 0 || !plan.matches.length) {
    // Safe fallback: crossfade only (no interpolation claimed).
    return {
      plan,
      payload: { animated: [], removedIds: plan.removed, addedIds: plan.added, duration: 0.4 },
    };
  }
  const prevById = new Map(previous.map((e) => [e.id, e]));
  const nextById = new Map(next.map((e) => [e.id, e]));
  const animated = plan.matches.map((m) => {
    const fromEl = prevById.get(m.fromId)!;
    const toEl = nextById.get(m.toId)!;
    const from = { x: fromEl.x, y: fromEl.y, w: fromEl.w, h: fromEl.h, rotation: fromEl.rotation ?? 0 };
    const to = { x: toEl.x, y: toEl.y, w: toEl.w, h: toEl.h, rotation: toEl.rotation ?? 0 };
    const mid = {
      x: (from.x + to.x) / 2,
      y: (from.y + to.y) / 2,
      w: (from.w + to.w) / 2,
      h: (from.h + to.h) / 2,
      rotation: (from.rotation + to.rotation) / 2,
    };
    return { elementId: m.toId, from, mid, to, trusted: m.trusted };
  });
  return { plan, payload: { animated, removedIds: plan.removed, addedIds: plan.added, duration } };
}

export const MORPH_CSS = `
@keyframes r1-morph-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes r1-morph-out { from { opacity: 1; } to { opacity: 0; } }
.r1-morph-in { animation: r1-morph-in var(--r1-morph-dur, .8s) ease both; }
.r1-morph-out { animation: r1-morph-out var(--r1-morph-dur, .8s) ease both; }
`;
