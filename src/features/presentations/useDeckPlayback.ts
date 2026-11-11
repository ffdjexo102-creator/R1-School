// R1 Presentation Studio: deck playback �����������������������������������
// ONE navigation/playback lifecycle for every surface.
//
// The Studio's Present Mode and the PUBLIC presentation viewer share this
// hook, so a slide advances, builds, plays its exit animations and resets its
// entrance animations in exactly the same way in both. No surface can
// accidentally invent a second playback state.
//
// Rules that the hook owns (they were bugs once, so they are explicit here):
//   * Navigation state lives in refs as well as React state, so a held key or
//     a rapid click derives from the CURRENT position instead of queueing
//     stale transitions.
//   * A pending exit-animation timer is always cleared before an explicit
//     jump, otherwise a single keypress would navigate twice and replay the
//     animations of the new slide.
//   * Manual build slides reveal one step per press before the slide changes.

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Presentation } from '@/lib/presentations/schema';
import { buildPresenterModel, visibleSlides, type PresenterModel } from '@/lib/presentations/presenter';
import type { BuildPlan } from '@/lib/presentations/build';
import { buildPlan, clampStep, exitMap, revealsNextStep } from '@/lib/presentations/build';

/** How long the exit animations of a slide are given before the next slide. */
export const LEAVE_MS = 260;

const EMPTY_PLAN: BuildPlan = { mode: 'auto', order: [], total: 0, groups: [] };

/**
 * Respect the operating system's "reduce motion" preference.
 *
 * The animation engine is NOT replaced when motion is reduced - the same
 * keyframes are configured - the caller simply skips the transition/animation
 * and renders the settled state, exactly like Present Mode does.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    setReduced(!!mq?.matches);
    if (!mq?.addEventListener) return;
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

export interface DeckPlayback {
  /** Slides the audience sees (hidden slides excluded). */
  slides: ReturnType<typeof visibleSlides>;
  /** Index of the current slide inside `slides`. */
  idx: number;
  /** Build step of the current slide. */
  step: number;
  /** True while the current slide plays its exit animations. */
  leaving: boolean;
  model: PresenterModel;
  plan: BuildPlan;
  advance: () => void;
  retreat: () => void;
  goTo: (idx: number, step?: number) => void;
  canAdvance: boolean;
  canRetreat: boolean;
}

export function useDeckPlayback(doc: Presentation, reduced: boolean): DeckPlayback {
  const slides = visibleSlides(doc);
  const [idx, setIdx] = useState(0);
  const [step, setStep] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stepRef = useRef(step);
  stepRef.current = step;
  const idxRef = useRef(idx);
  idxRef.current = idx;

  const model = useMemo(() => buildPresenterModel(doc, idx, step), [doc, idx, step]);
  const plan = useMemo(() => (model.slide ? buildPlan(model.slide) : EMPTY_PLAN), [model.slide]);
  const hasExits = useMemo(() => (model.slide ? exitMap(model.slide, false).size > 0 : false), [model.slide]);

  const goTo = useCallback(
    (nextIdx: number, nextStep = 0) => {
      // Never let a pending exit-animation timer fire after an explicit jump:
      // it would navigate a second time and replay animations on the new slide.
      if (leaveTimer.current) {
        clearTimeout(leaveTimer.current);
        leaveTimer.current = null;
      }
      setLeaving(false);
      const i = Math.max(0, Math.min(slides.length - 1, nextIdx));
      idxRef.current = i;
      stepRef.current = nextStep;
      setIdx(i);
      setStep(nextStep);
    },
    [slides.length],
  );

  const advance = useCallback(() => {
    const s = stepRef.current;
    // A manual build reveals one step per press before the slide changes.
    if (revealsNextStep(plan, s)) {
      const next = clampStep(plan, s + 1);
      stepRef.current = next;
      setStep(next);
      return;
    }
    // Leaving a slide plays any exit animations before the next one.
    if (!reduced && hasExits) {
      setLeaving(true);
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
      leaveTimer.current = setTimeout(() => {
        leaveTimer.current = null;
        setLeaving(false);
        goTo(idxRef.current + 1, 0);
      }, LEAVE_MS);
      return;
    }
    goTo(idxRef.current + 1, 0);
  }, [plan, reduced, hasExits, goTo]);

  const retreat = useCallback(() => {
    // Going back is immediate: playing an exit animation first would make the
    // backwards gesture feel laggy, and there is nothing to un-wind.
    if (leaveTimer.current) {
      clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    setLeaving(false);
    if (stepRef.current > 0) {
      const next = Math.max(0, stepRef.current - 1);
      stepRef.current = next;
      setStep(next);
      return;
    }
    goTo(idxRef.current - 1, 0);
  }, [goTo]);

  // Cleanup: a pending exit timer must never fire after unmount.
  useEffect(
    () => () => {
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
    },
    [],
  );

  return {
    slides,
    idx,
    step,
    leaving,
    model,
    plan,
    advance,
    retreat,
    goTo,
    canAdvance: !(model.position >= model.total && model.buildStep >= plan.total),
    canRetreat: !(model.position <= 1 && model.buildStep <= 0),
  };
}
