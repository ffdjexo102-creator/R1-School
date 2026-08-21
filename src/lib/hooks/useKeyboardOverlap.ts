'use client';

import { useEffect, useState } from 'react';

/**
 * Soft-keyboard overlap for iOS Safari (and other browsers without
 * `interactive-widget=resizes-content` support).
 *
 * On iOS the layout viewport does NOT resize when the keyboard opens — the
 * visual viewport shrinks instead and Safari pans the window, leaving fixed
 * bottom-anchored composers (AI Tutor / Chat) hidden behind the keyboard.
 * This hook measures how far the visual viewport bottom sits above the
 * layout viewport bottom while an editor is focused and reports that
 * distance in px (0 when no meaningful overlap — keyboard closed).
 *
 * Consumers apply it as dynamic padding-bottom on the composer container so
 * the input lifts above the keyboard. Android/Chromium report 0 here because
 * the layout viewport already resizes; the CSS `.workspace-mobile-bottom`
 * rules keep handling those platforms.
 */
export function useKeyboardOverlap(threshold = 120): number {
  const [overlap, setOverlap] = useState(0);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    const update = () => {
      // While the keyboard is open: layout viewport height stays constant,
      // visual viewport height shrinks and may be offset upward by panning.
      const value = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setOverlap(value > threshold ? Math.round(value) : 0);
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('orientationchange', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('orientationchange', update);
    };
  }, [threshold]);

  return overlap;
}
