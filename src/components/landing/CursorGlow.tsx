'use client';

import { useEffect, useRef } from 'react';
import { isFinePointer, isMotionReduced } from './pointer-motion';

/**
 * The landing's only ambient light: a soft ember glow that trails the
 * cursor with a lazy lerp. It is a single fixed-size radial moved by
 * `transform` every frame — the layer never repaints, it only moves, so
 * the light is free to run while everything else scrolls.
 *
 * Desktop, fine-pointer only; disabled under reduced motion (the pointer
 * position still drives the reactive tilt through `useReactiveSurface`,
 * which is cheap enough to keep).
 */
export default function CursorGlow() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isMotionReduced() || !isFinePointer()) return;
    const el = ref.current;
    if (!el) return;

    let x = window.innerWidth / 2;
    let y = window.innerHeight / 2;
    let tx = x;
    let ty = y;
    let raf = 0;
    let running = true;

    const onMove = (e: PointerEvent) => {
      tx = e.clientX;
      ty = e.clientY;
    };

    const tick = () => {
      if (!running) return;
      x += (tx - x) * 0.12;
      y += (ty - y) * 0.12;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      raf = requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    raf = requestAnimationFrame(tick);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  return <div ref={ref} aria-hidden="true" className="ink-cursor-light fixed left-0 top-0 z-0" />;
}
