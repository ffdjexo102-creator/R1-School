'use client';

import { useEffect, useRef } from 'react';
import { SECTION_LOGO_TRANSFORMS } from './landing-logo-config';
import { getScrollState, registerRenderHook } from './scroll-controller';

/**
 * ONE persistent <img> rendering the R1 University logo. The image is
 * mounted exactly once and never duplicated when sections change — a
 * render hook reads the continuous scroll position every frame and
 * writes the interpolated transform straight onto the element.
 *
 * The wrapper is fixed full-viewport. Its z-index switches between
 * `back` (behind all section text) and `front` (in front of it) via the
 * `data-layer` attribute — per-section layering with a single element,
 * no duplicates. The layer flips at the midpoint of each boundary
 * crossing so the logo appears to pass through the text plane.
 *
 * The PNG keeps its original colors: no filters, no tinting — the logo
 * simply travels through the page.
 */

export interface LogoState {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  z: number;
  opacity: number;
  layer: 'front' | 'back';
}

export const persistentLogo: { ready: boolean } = { ready: false };

function interpolate(a: LogoState, b: LogoState, f: number): LogoState {
  const i = Math.min(1, Math.max(0, f));
  return {
    x: a.x + (b.x - a.x) * i,
    y: a.y + (b.y - a.y) * i,
    scale: a.scale + (b.scale - a.scale) * i,
    rotate: a.rotate + (b.rotate - a.rotate) * i,
    z: a.z + (b.z - a.z) * i,
    opacity: a.opacity + (b.opacity - a.opacity) * i,
    layer: a.layer === b.layer ? a.layer : i >= 0.5 ? b.layer : a.layer,
  };
}

export default function PersistentLogo() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const img = imgRef.current;
    if (!wrap || !img) return;

    let state: LogoState = { ...SECTION_LOGO_TRANSFORMS[0], layer: 'back' };
    let initialized = false;

    const write = (next: LogoState) => {
      state = next;
      const xExpr = document.documentElement.dir === 'rtl'
        ? `calc(${100 - next.x}vw - 100%)`
        : `${next.x}vw`;
      img.style.transform = `translate3d(${xExpr}, ${next.y}vh, ${next.z}px) rotate(${next.rotate}deg) scale(${next.scale})`;
      img.style.opacity = String(next.opacity);
      wrap.dataset.layer = next.layer;
    };

    const updateFromPosition = (position: number, vh: number) => {
      const idx = Math.floor(position / vh);
      const f = (position - idx * vh) / vh;
      const A = SECTION_LOGO_TRANSFORMS[Math.min(idx, SECTION_LOGO_TRANSFORMS.length - 1)];
      const B = SECTION_LOGO_TRANSFORMS[Math.min(idx + 1, SECTION_LOGO_TRANSFORMS.length - 1)];
      if (!A) return;
      write(B ? interpolate(A, B, f) : { ...A });
    };

    const unreg = registerRenderHook(() => {
      const s = getScrollState();
      updateFromPosition(s.position, s.vh);
      if (!initialized) {
        initialized = true;
        persistentLogo.ready = true;
      }
    });

    // Minimal debug handle used by the E2E landing probes to verify the
    // logo's physical travel and per-section layering.
    const debugHandle = {
      getState: () => ({ ...state, ready: persistentLogo.ready }),
    };
    (window as unknown as Record<string, unknown>).__r1Logo = debugHandle;

    return () => {
      unreg();
      persistentLogo.ready = false;
      delete (window as unknown as Record<string, unknown>).__r1Logo;
    };
  }, []);

  return (
    <div ref={wrapRef} data-layer="back" className="landing-logo" aria-hidden="true">
      <img ref={imgRef} src="/logo.png" alt="" className="landing-logo-img" draggable={false} />
    </div>
  );
}