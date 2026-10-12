'use client';

import { createContext, useContext } from 'react';

/**
 * Section navigation constants + React contexts for the landing page's
 * continuous scroll stage:
 *
 *   section ids + ordering (the virtual scroll position maps linearly
 *   onto these — section i occupies the viewport range [i, i+1))
 *   the React contexts consumed by sections / progress bar
 *
 * The continuous scroll position itself lives in scroll-controller.ts
 * (a plain module store read every frame by render hooks — no React
 * re-renders).
 */

export const SECTION_IDS = [
  'hero',
  'product',
  'tutor',
  'learn',
  'progress',
  'creator',
  'final',
] as const;

export const SECTION_COUNT = SECTION_IDS.length;

export function hashForIndex(i: number): string {
  return `#${SECTION_IDS[i] ?? 'hero'}`;
}

export function sectionIndexFromHash(hash: string): number {
  const id = hash.replace('#', '');
  const i = SECTION_IDS.indexOf(id as (typeof SECTION_IDS)[number]);
  return i >= 0 ? i : 0;
}

export interface LandingNav {
  index: number;
  count: number;
  transitioning: boolean;
  goNext: () => void;
  goPrev: () => void;
  goTo: (i: number) => void;
}

export const LandingNavContext = createContext<LandingNav | null>(null);

export function useLandingNav(): LandingNav {
  const ctx = useContext(LandingNavContext);
  if (!ctx) throw new Error('useLandingNav must be used inside LandingStage');
  return ctx;
}

export const SectionIndexContext = createContext(0);

export function useSectionIndex(): number {
  return useContext(SectionIndexContext);
}