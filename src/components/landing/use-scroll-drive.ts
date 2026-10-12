'use client';

import { useLayoutEffect, useRef } from 'react';
import { useSectionIndex } from './section-nav';
import { getScrollState, registerRenderHook } from './scroll-controller';
import { isFinePointer, isMotionReduced, pointer } from './pointer-motion';

const DESKTOP_MQ = '(min-width: 768px)';

function desktopMatches(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(DESKTOP_MQ).matches;
}

/**
 * Writes the section's scroll progress onto its root element, once per
 * frame, as two custom properties — CSS does the actual movement:
 *
 *   --sp   signed progress: 0 = the section is centred in the viewport,
 *          -1 = fully above, +1 = fully below (screen-height units)
 *   --spd  the absolute value of --sp, clamped to 1, for fade curves
 *
 * On the mobile flow stage there is no virtual position, so both stay at
 * their 0 default and every `.ink-scroll-*` rule resolves to its resting
 * state — sections are simply present, which is what native scrolling
 * wants.
 */
export function useScrollDrive<T extends HTMLElement = HTMLDivElement>() {
  const index = useSectionIndex();
  const ref = useRef<T | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!desktopMatches() || isMotionReduced()) {
      el.style.setProperty('--sp', '0');
      el.style.setProperty('--spd', '0');
      return;
    }
    let raf = 0;
    const unreg = registerRenderHook(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const s = getScrollState();
        if (!s.vh || !el.isConnected) return;
        const rel = (s.position - index * s.vh) / s.vh;
        const clamped = Math.max(-1.5, Math.min(1.5, rel));
        el.style.setProperty('--sp', clamped.toFixed(4));
        el.style.setProperty('--spd', Math.min(1, Math.abs(clamped)).toFixed(4));
      });
    });
    const onResize = () => {
      if (!desktopMatches()) {
        el.style.setProperty('--sp', '0');
        el.style.setProperty('--spd', '0');
      }
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (raf) cancelAnimationFrame(raf);
      unreg();
    };
  }, [index]);

  return ref;
}

/**
 * Cursor-tracked tilt: pointer position over the element lands in --gx /
 * --gy (0..1), which `.ink-reactive` turns into a small perspective tilt
 * plus a radial wash. Desktop pointers only; transform-only so hover
 * never costs a paint.
 */
export function useReactiveSurface<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || isMotionReduced() || !isFinePointer()) return;

    let raf = 0;
    let next = { x: 0.5, y: 0.5 };

    const apply = () => {
      raf = 0;
      el.style.setProperty('--gx', `${(next.x * 100).toFixed(2)}%`);
      el.style.setProperty('--gy', `${(next.y * 100).toFixed(2)}%`);
    };

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      next = {
        x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
        y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
      };
      if (!raf) raf = requestAnimationFrame(apply);
    };

    const onLeave = () => {
      next = { x: 0.5, y: 0.5 };
      if (!raf) raf = requestAnimationFrame(apply);
    };

    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave, { passive: true });
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return ref;
}

/**
 * Magnetic pull: the element eases a few pixels toward the cursor while
 * it is over it and springs back on exit. Applied to CTAs and the
 * primary nav action — small, local, and skipped entirely on touch or
 * reduced motion.
 */
export function useMagnetic<T extends HTMLElement = HTMLButtonElement>(reach = 14) {
  const ref = useRef<T | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || isMotionReduced() || !isFinePointer()) return;

    let raf = 0;
    const onMove = (e: PointerEvent) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = el.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const d = Math.hypot(dx, dy);
        const radius = Math.max(r.width, r.height) * 1.4;
        if (d > radius) {
          el.style.transform = '';
          return;
        }
        const f = (1 - d / radius) * (reach / Math.max(d, 1));
        el.style.transform = `translate3d(${(dx * f).toFixed(2)}px, ${(dy * f).toFixed(2)}px, 0)`;
      });
    };
    const onLeave = () => {
      el.style.transform = '';
    };

    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave, { passive: true });
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      if (raf) cancelAnimationFrame(raf);
      el.style.transform = '';
    };
  }, [reach]);

  return ref;
}
