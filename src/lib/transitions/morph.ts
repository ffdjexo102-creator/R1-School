// ─── Morph engine ────────────────────────────────────────────────────────────
// Matches elements between two slides and interpolates geometry. Stable ids
// win; geometry similarity is the fallback; unreliable matches degrade to a
// crossfade (safe). Pure functions — the runtime consumes these directly.

import type { PresentationElement } from '@/lib/presentations/schema';

export interface MorphMatch {
  fromId: string;
  toId: string;
  /** 0..1 confidence (id match = 1). */
  confidence: number;
  /** True when the pair is trusted for interpolation. */
  trusted: boolean;
}

export interface MorphPlan {
  matches: MorphMatch[];
  /** Elements present only on the previous slide (fade out). */
  removed: string[];
  /** Elements present only on the next slide (fade in). */
  added: string[];
  /** Confidence of the plan (min over trusted matches, 0 when none). */
  confidence: number;
}

function centerOf(e: Pick<PresentationElement, 'x' | 'y' | 'w' | 'h'>) {
  return { x: e.x + e.w / 2, y: e.y + e.h / 2 };
}

function scorePair(a: PresentationElement, b: PresentationElement): { score: number; dist: number } {
  const ca = centerOf(a);
  const cb = centerOf(b);
  const dist = Math.hypot(ca.x - cb.x, ca.y - cb.y);
  const posScore = Math.max(0, 1 - dist / 600); // 600px slide-space radius
  const sizeRatio = Math.min(a.w, b.w) / Math.max(a.w, b.w, 1) + Math.min(a.h, b.h) / Math.max(a.h, b.h, 1);
  const sizeScore = sizeRatio / 2;
  const kindScore = a.kind === b.kind ? 0.2 : 0;
  return { score: posScore * 0.6 + sizeScore * 0.2 + (kindScore || 0), dist };
}

/**
 * Match previous → next slide elements for morph.
 * 1. Identity match (same element id) — confidence 1, trusted.
 * 2. Geometry fallback — trusted only when both kinds match and score ≥ 0.5.
 */
export function planMorph(previous: PresentationElement[], next: PresentationElement[]): MorphPlan {
  const prevById = new Map(previous.map((e) => [e.id, e]));
  const usedPrev = new Set<string>();
  const matchedNext = new Set<string>();
  const matches: MorphMatch[] = [];

  for (const b of next) {
    if (prevById.has(b.id)) {
      matches.push({ fromId: b.id, toId: b.id, confidence: 1, trusted: true });
      usedPrev.add(b.id);
      matchedNext.add(b.id);
    }
  }

  const freePrev = previous.filter((e) => !usedPrev.has(e.id));
  const freeNext = next.filter((e) => !matchedNext.has(e.id));
  for (const b of freeNext) {
    let best: PresentationElement | null = null;
    let bestScore = -1;
    let bestDist = Infinity;
    for (const a of freePrev) {
      if (usedPrev.has(a.id)) continue;
      const { score, dist } = scorePair(a, b);
      if (score > bestScore) {
        bestScore = score;
        bestDist = dist;
        best = a;
      }
    }
    // Geometry fallback only matches nearby elements: far-apart elements are
    // genuinely different (added/removed), never morphed across the slide.
    if (best && bestDist < 400 && bestScore >= 0.3) {
      const trusted = best.kind === b.kind && bestScore >= 0.5;
      matches.push({ fromId: best.id, toId: b.id, confidence: Math.round(bestScore * 100) / 100, trusted });
      usedPrev.add(best.id);
      matchedNext.add(best.id);
    }
  }

  const removed = previous.filter((e) => !usedPrev.has(e.id)).map((e) => e.id);
  const added = next.filter((e) => !matchedNext.has(e.id)).map((e) => e.id);
  const confidence = matches.length ? Math.min(...matches.map((m) => m.confidence)) : 0;
  return { matches, removed, added, confidence };
}

/** Linear interpolation between two geometries at t (0→1). */
export function interpolateGeometry(
  from: Pick<PresentationElement, 'x' | 'y' | 'w' | 'h' | 'rotation'>,
  to: Pick<PresentationElement, 'x' | 'y' | 'w' | 'h' | 'rotation'>,
  t: number
): { x: number; y: number; w: number; h: number; rotation: number } {
  const c = Math.max(0, Math.min(1, t));
  const lerp = (a: number, b: number) => a + (b - a) * c;
  return {
    x: Math.round(lerp(from.x, to.x) * 10) / 10,
    y: Math.round(lerp(from.y, to.y) * 10) / 10,
    w: Math.round(lerp(from.w, to.w) * 10) / 10,
    h: Math.round(lerp(from.h, to.h) * 10) / 10,
    rotation: Math.round(lerp(from.rotation ?? 0, to.rotation ?? 0) * 10) / 10,
  };
}

/** CSS transform string for a geometry at interpolation time. */
export function geometryToTransform(g: { x: number; y: number; rotation: number }): string {
  return `translate(${g.x}px, ${g.y}px) rotate(${g.rotation}deg)`;
}
