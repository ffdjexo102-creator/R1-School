'use client';

import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { useSectionIndex } from './section-nav';
import { isMotionReduced } from './pointer-motion';
import { getScrollState, registerRenderHook } from './scroll-controller';

/**
 * Plays the section's reveal choreography the moment the section starts
 * entering the viewport (the virtual position crosses the section's start
 * boundary), so the elements spawn with their animations WHILE the user
 * scrolls toward the section — no empty waiting state at arrival, no
 * hide-and-respawn cycle. Each section plays exactly once; after that
 * its content stays visible forever. Reduced-motion users always see
 * full content with no animation.
 *
 * The build callback receives the section's root element and is wrapped
 * in a gsap.context (selector text is scoped to that element).
 */
export function useSectionReveal(build: (el: HTMLElement) => void) {
  const index = useSectionIndex();
  const ref = useRef<HTMLElement | null>(null);
  const playedRef = useRef(false);
  const buildRef = useRef(build);
  buildRef.current = build;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || isMotionReduced() || playedRef.current) return;
    let unreg: () => void = () => {};
    let fired = false;
    const tryFire = () => {
      if (fired) return;
      const s = getScrollState();
      if (s.position >= (index - 1) * s.vh + 1) {
        fired = true;
        playedRef.current = true;
        unreg();
        try {
          gsap.context(() => buildRef.current(el), el);
        } catch (err) {
          console.error('[useSectionReveal] reveal failed, content stays visible:', err);
        }
      }
    };
    unreg = registerRenderHook(tryFire);
    tryFire();
    return unreg;
  }, [index]);

  return ref;
}