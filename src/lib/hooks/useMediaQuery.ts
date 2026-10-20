'use client';

/**
 * R1 University: SSR-safe media-query subscriptions for the creative and
 * engineering workspaces (Presentation Studio, CAD Lab, Circuit Lab,
 * Construction Lab).
 *
 * Why this exists: every one of those four pages is a fixed-viewport
 * application workspace with a desktop geometry that cannot survive a 360px
 * viewport. Each needs to ask "am I a phone / tablet / touch device?"
 * BEFORE the first paint of its own layout, and it needs the same answer the
 * stylesheets use, otherwise JavaScript and CSS disagree about which layout is
 * live and the user gets a flicker or a half-broken grid.
 *
 * The three queries below are exactly the breakpoints the codebase already
 * uses — they are NOT new ones:
 *
 *   MOBILE_LAYOUT_QUERY   768px  the `md:` boundary used by the shared mobile
 *                                 shell (Agent 1) and by every `md:hidden`
 *                                 chrome element in the app.
 *   COMPACT_LAYOUT_QUERY 1024px  the boundary the laboratories already use to
 *                                 swap their fixed three-column grid for the
 *                                 stacked/tabbed layout (see workspace.css).
 *   COARSE_POINTER_QUERY          "finger, not mouse" — drives hit-target
 *                                 enlargement and pinch/pan gestures, which
 *                                 must NOT be keyed to width alone: a tablet in
 *                                 landscape is wide but still touch-only.
 *
 * Hydration: `fallback` is returned for the first render on the server AND the
 * first client render, so markup matches. If a caller needs the desktop layout
 * to be the safe default (it always is — desktop must never regress), pass
 * `false`. The real value lands in the effect immediately after mount.
 */

import { useEffect, useState } from 'react';

/** Sub-`md` viewport: the shared mobile shell's boundary. */
export const MOBILE_LAYOUT_QUERY = '(max-width: 767.98px)';
/** Sub-`lg` viewport: the laboratories' desktop-workspace boundary. */
export const COMPACT_LAYOUT_QUERY = '(max-width: 1023.98px)';
/** Finger input, no precision mouse. */
export const COARSE_POINTER_QUERY = '(pointer: coarse)';

/**
 * Subscribe to a media query. Returns `fallback` until the component has
 * mounted, then the live value.
 */
export function useMediaQuery(query: string, fallback = false): boolean {
  const [matches, setMatches] = useState(fallback);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia(query);
    const sync = () => setMatches(mql.matches);
    sync();
    // Safari < 14 only has the deprecated add/removeListener pair.
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', sync);
      return () => mql.removeEventListener('change', sync);
    }
    mql.addListener(sync);
    return () => mql.removeListener(sync);
  }, [query]);

  return matches;
}

/** True on a phone-width viewport (below the shared shell's `md` boundary). */
export function useIsPhoneLayout(): boolean {
  return useMediaQuery(MOBILE_LAYOUT_QUERY);
}

/**
 * True below the laboratories' 1024px workspace boundary — i.e. the stacked /
 * tabbed layout is the live one.
 */
export function useIsCompactLayout(): boolean {
  return useMediaQuery(COMPACT_LAYOUT_QUERY);
}

/** True when the primary pointer is a finger (touch tablet or phone). */
export function useIsCoarsePointer(): boolean {
  return useMediaQuery(COARSE_POINTER_QUERY);
}

/**
 * Best-effort "is this device primarily touch-driven" probe. Delegated to the
 * gesture module, which owns input-classification for the engineering canvases
 * — the probe is a pointer-time concern, not a layout concern.
 */
export { isCoarsePointerNow } from '@/lib/labs/shared/gestures';