'use client';

// ─── R1 University: bottom-bar visibility context ───────────────────────────
// The five-item bottom bar is hidden while a page is in a full-screen state
// that a route alone cannot express — today that is an OPEN Chat conversation.
// Pages declare the state with `useHideMobileBottomNav(boolean)`; the counter
// makes nested callers safe and the effect cleanup restores the bar when the
// page unmounts or the state clears (My Bar returns on every path out).
//
// Route-based hiding (the assistant, the labs, the presentation editor) lives
// in `mobileBarVisible` — this context only carries page-driven state.
//
// The provider renders on every viewport so the same component tree runs on
// desktop; the bar itself is `md:hidden`, so desktop layout is untouched.

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

interface MobileNavVisibility {
  /** True while at least one mounted page requested the bar be hidden. */
  hidden: boolean;
  /** Register a hide request; returns the unregister function. */
  requestHide: () => () => void;
}

const MobileNavVisibilityContext = createContext<MobileNavVisibility | null>(null);

export function MobileNavVisibilityProvider({ children }: { children: React.ReactNode }) {
  const [count, setCount] = useState(0);

  const requestHide = useCallback(() => {
    setCount((c) => c + 1);
    return () => setCount((c) => Math.max(0, c - 1));
  }, []);

  const value = useMemo<MobileNavVisibility>(
    () => ({ hidden: count > 0, requestHide }),
    [count, requestHide],
  );

  return (
    <MobileNavVisibilityContext.Provider value={value}>
      {children}
    </MobileNavVisibilityContext.Provider>
  );
}

/**
 * Page hook: while `hidden` is true the mobile bottom bar does not render.
 * Call it with the page's own state — e.g. `useHideMobileBottomNav(!!activeRoomId)`
 * on the Chat screen — and the bar restores itself on cleanup. Safe outside
 * the provider (no-op), so a page can never crash on a missing wrapper.
 */
export function useHideMobileBottomNav(hidden: boolean): void {
  const ctx = useContext(MobileNavVisibilityContext);
  const requestHide = ctx?.requestHide;

  useEffect(() => {
    if (!hidden || !requestHide) return;
    return requestHide();
  }, [hidden, requestHide]);
}

/** Internal read for the bar itself. */
export function useMobileBottomNavHidden(): boolean {
  return useContext(MobileNavVisibilityContext)?.hidden ?? false;
}
