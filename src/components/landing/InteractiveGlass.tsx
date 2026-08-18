'use client';

import { forwardRef, useEffect, useRef, type ReactNode } from 'react';
import { isFinePointer, isMotionReduced } from './pointer-motion';

export type GlassMethod = 'sheen' | 'spotlight' | 'parallax' | 'magnet' | 'ripple' | 'glow';

interface InteractiveGlassProps {
  children: ReactNode;
  className?: string;
  method?: GlassMethod;
  intensity?: number;
  sweep?: boolean;
}

/**
 * Interactive Liquid Glass surface. Each zone uses ONE distinct interaction
 * method so the page feels crafted rather than uniform:
 *
 *  - sheen      : a light sweep crosses the surface on hover (nav pill)
 *  - spotlight  : a border light chases the cursor around the edge (hero)
 *  - parallax   : the panel drifts against the cursor — inner depth (AI)
 *  - magnet     : the panel leans toward the cursor, easing back (gamification)
 *  - ripple     : a soft pulse radiates from every click (platform)
 *  - glow       : the glass washes brighter under the cursor (final CTA)
 *
 * All pointer math runs in one rAF loop with smoothing. Disabled entirely
 * on touch devices and when reduced motion is requested — the zones stay
 * static glass.
 */
const InteractiveGlass = forwardRef<HTMLDivElement, InteractiveGlassProps>(function InteractiveGlass(
  { children, className = '', method = 'spotlight', intensity = 1, sweep = false },
  ref
) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  const setRefs = (node: HTMLDivElement | null) => {
    rootRef.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) (ref as React.MutableRefObject<HTMLDivElement | null>).current = node;
  };

  useEffect(() => {
    const el = rootRef.current;
    if (!el || isMotionReduced() || !isFinePointer()) return;

    let raf = 0;
    let cx = 0.5;
    let cy = 0.5;
    let tx = 0;
    let ty = 0;
    const K = 0.14;

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      cx = (e.clientX - r.left) / r.width;
      cy = (e.clientY - r.top) / r.height;
    };
    const onEnter = () => {
      el.classList.add('glass-hot');
      if (method === 'sheen') {
        el.classList.remove('glass-sheen');
        void el.offsetWidth;
        el.classList.add('glass-sheen');
      }
    };
    const onLeave = () => {
      el.classList.remove('glass-hot');
      cx = 0.5;
      cy = 0.5;
    };
    const onDown = (e: PointerEvent) => {
      if (method !== 'ripple') return;
      const r = el.getBoundingClientRect();
      const dot = document.createElement('span');
      dot.className = 'glass-ripple-dot';
      dot.style.left = `${e.clientX - r.left}px`;
      dot.style.top = `${e.clientY - r.top}px`;
      const layer = el.querySelector('.glass-decor-ripple');
      (layer ?? el).appendChild(dot);
      dot.addEventListener('animationend', () => dot.remove());
    };

    const loop = () => {
      raf = requestAnimationFrame(loop);
      tx += (cx - 0.5 - tx) * K;
      ty += (cy - 0.5 - ty) * K;

      if (method === 'spotlight' || method === 'glow') {
        el.style.setProperty('--gx', `${(cx * 100).toFixed(2)}%`);
        el.style.setProperty('--gy', `${(cy * 100).toFixed(2)}%`);
      } else if (method === 'parallax') {
        el.style.transform = `translate3d(${(tx * -16 * intensity).toFixed(2)}px, ${
          (ty * -11 * intensity).toFixed(2)
        }px, 0)`;
      } else if (method === 'magnet') {
        el.style.transform = `translate3d(${(tx * 18 * intensity).toFixed(2)}px, ${
          (ty * 12 * intensity).toFixed(2)
        }px, 0)`;
      }
    };

    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerenter', onEnter);
    el.addEventListener('pointerleave', onLeave);
    if (method === 'ripple') el.addEventListener('pointerdown', onDown);
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerenter', onEnter);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('pointerdown', onDown);
      el.classList.remove('glass-hot', 'glass-sheen');
      el.style.transform = '';
    };
  }, [method, intensity]);

  return (
    <div ref={setRefs} className={`relative ${className}`}>
      {children}
      {(method === 'spotlight' || method === 'glow') && (
        <span aria-hidden="true" className="glass-decor-spotlight" />
      )}
      {method === 'glow' && <span aria-hidden="true" className="glass-decor-glow" />}
      {(method === 'sheen' || sweep) && (
        <span aria-hidden="true" className="glass-decor-sheen" />
      )}
      {method === 'ripple' && <span aria-hidden="true" className="glass-decor-ripple" />}
    </div>
  );
});

export default InteractiveGlass;