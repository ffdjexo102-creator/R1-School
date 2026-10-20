'use client';

// ─── R1 University: smart Back for mobile full-screen surfaces ──────────────
// The full-screen mobile surfaces (the assistant, the labs, the presentation
// editor) hide the bottom bar, so their own Back control is the way out.
// `router.back()` is the right move when the user arrived by pushing INTO the
// surface (e.g. Dashboard → Assistant). But these routes are also
// deep-linkable / refreshable,
// where history has nothing to pop and `back()` silently does nothing — the
// user taps Back and stays put, which reads as a broken button.
//
// The fix is the standard deferred check: call `back()`, then on the next beat
// compare the pathname. If it never changed, the entry was the first one in
// this tab — push the fallback instead. The check runs after a short delay so
// the popstate + App Router transition have time to land; 160ms matches the
// conversation transition in globals.css and is imperceptible when the pop
// works (focus/paint of the previous page already happened).

import { useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/** Delay before deciding the history pop did nothing. */
const HISTORY_CHECK_MS = 160;

export function useSmartBack(fallbackHref: string): () => void {
  const router = useRouter();
  const pathname = usePathname();

  return useCallback(() => {
    router.back();
    window.setTimeout(() => {
      // A successful `back()` swaps the pathname; an empty history leaves it
      // untouched. Compare lazily so this stays correct across re-renders.
      if (window.location.pathname === pathname) {
        router.push(fallbackHref);
      }
    }, HISTORY_CHECK_MS);
  }, [router, pathname, fallbackHref]);
}
