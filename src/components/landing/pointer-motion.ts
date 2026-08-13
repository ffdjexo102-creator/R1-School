'use client';

/**
 * One centralized pointer source for the whole landing page.
 * No React state — animation loops read the latest values directly.
 */
export const pointer = { x: 0, y: 0, nx: 0, ny: 0 };

let inited = false;

export function initPointer() {
  if (inited || typeof window === 'undefined') return;
  inited = true;
  window.addEventListener(
    'pointermove',
    (e) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.nx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ny = (e.clientY / window.innerHeight) * 2 - 1;
    },
    { passive: true }
  );
}

/**
 * Site-controlled motion preference.
 *
 * The landing page ships with scroll/reveal animations ON by default —
 * they are part of the product experience and must not be silently
 * disabled by the OS-level `prefers-reduced-motion` flag (which is off
 * on many Windows machines). Users who want reduced motion for the site
 * can opt out with `setSiteReducedMotion(true)` (stored locally).
 */
const MOTION_STORAGE_KEY = 'r1-motion-reduced';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(MOTION_STORAGE_KEY) === 'true';
}

export function setSiteReducedMotion(reduced: boolean) {
  if (reduced) localStorage.setItem(MOTION_STORAGE_KEY, 'true');
  else localStorage.removeItem(MOTION_STORAGE_KEY);
}

/** True on desktop-class pointers (mouse/trackpad); false on touch. */
export function isFinePointer(): boolean {
  return typeof window === 'undefined' || !window.matchMedia('(pointer: coarse)').matches;
}

/**
 * Whether motion should be avoided: the site-level opt-out flag OR the
 * OS-level `prefers-reduced-motion` media query.
 */
export function isMotionReduced(): boolean {
  return (
    prefersReducedMotion() ||
    (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  );
}