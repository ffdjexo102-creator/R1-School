'use client';

import { useEffect, useRef } from 'react';
import { getScrollState, registerRenderHook } from './scroll-controller';

/**
 * Slim gradient progress bar fixed to the top of the page. It mirrors
 * the continuous virtual scroll position: the fill equals
 * position/max, written every frame straight to the DOM.
 */
export default function ScrollProgress() {
  const fillRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unreg = registerRenderHook(() => {
      const { position, max } = getScrollState();
      const fill = fillRef.current;
      if (!fill || max <= 0) return;
      fill.style.transform = `scaleX(${Math.min(1, Math.max(0, position / max))})`;
    });
    return unreg;
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] bg-white/[0.06]">
      <div
        ref={fillRef}
        className="h-full w-full origin-left scale-x-0 bg-gradient-to-r from-blue-400 via-sky-400 to-indigo-400"
      />
    </div>
  );
}