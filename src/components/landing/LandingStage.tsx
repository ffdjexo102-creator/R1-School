'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import PersistentLogo from './PersistentLogo';
import ScrollProgress from './ScrollProgress';
import LandingScrollbar from './LandingScrollbar';

import {
  LandingNavContext,
  SECTION_COUNT,
  SectionIndexContext,
  hashForIndex,
  sectionIndexFromHash,
} from './section-nav';
import {
  destroyScrollController,
  getScrollState,
  initScrollController,
  registerRenderHook,
  routeVerticalInput,
  scrollToIndex,
} from './scroll-controller';
import { StageVariantContext } from './stage-variant';

/**
 * The landing page shell — two rendering strategies behind one component:
 *
 *  - ≥768px (desktop): the continuous virtual scroll stage. Native page
 *    scrolling is disabled and one eased virtual position moves a stack of
 *    exactly-one-viewport-tall panels (wheel / swipe / keyboard / hash).
 *    This is the original experience, unchanged.
 *
 *  - <768px (phones): plain document flow. Each section stacks at its
 *    natural height (min-h 100svh) and scrolls natively. Fixed h-screen
 *    panels physically cannot show overflowing content behind mobile
 *    browser chrome, so compact devices get honest scrolling while keeping
 *    the exact same section components and visual identity.
 *
 * Both variants stay mounted (CSS-hidden) so there is no hydration flash;
 * only the ACTIVE variant runs effects — in particular the document scroll
 * lock is gated by the media query, so phones always keep native scrolling.
 * Section reveal choreography keys off the virtual position: in flow mode
 * reveals never fire, which leaves every section fully visible and static
 * (the reveal builds start from the natural state), exactly what we want.
 */
export default function LandingStage({
  nav,
  children,
}: {
  nav?: React.ReactNode;
  children: React.ReactNode;
}) {
  const isDesktop = useIsDesktopStage();

  return (
    <>
      {nav ? (
        <div className="safe-pt fixed inset-x-0 top-0 z-30">{nav}</div>
      ) : null}
      {/* Desktop: virtual continuous stage (effects gated to ≥768px).
          The desktop copy demotes its <h1>s via stage-variant so the
          document carries exactly one real <h1> (the mobile-flow copy). */}
      <div className="hidden md:block">
        <StageVariantContext.Provider value="desktop">
          <VirtualStage active={isDesktop}>{children}</VirtualStage>
        </StageVariantContext.Provider>
      </div>
      {/* Phones: natural stacked flow, native scrolling. Flow is the
          context default — the copy that owns the document's <h1>. */}
      <div className="md:hidden">
        <FlowStage>{children}</FlowStage>
      </div>
    </>
  );
}

/** Tracks the desktop-stage breakpoint so effects only run when visible. */
function useIsDesktopStage(): boolean {
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return isDesktop;
}

/* ── Desktop virtual scroll stage ─────────────────────────────────────── */

function VirtualStage({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const [settled, setSettled] = useState(true);
  const stageRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // ── Continuous outer position → stage transform (per frame) ────────────
  // The same frame also publishes each panel's distance from the centre of
  // the viewport as `--dist` (0 = the panel fills the screen, 1 = one screen
  // away), which the panel's CSS uses to sink and fade it. Writing two
  // custom properties per panel keeps every panel effect inside one
  // transform/opacity pass.
  useEffect(() => {
    if (!active) return;
    const stage = stageRef.current;
    if (!stage) return;
    const unreg = registerRenderHook(() => {
      const { position, vh } = getScrollState();
      stage.style.transform = `translate3d(0, ${-position}px, 0)`;
      const panels = stage.children;
      for (let i = 0; i < panels.length; i++) {
        const panel = panels[i] as HTMLElement | null;
        if (!panel) continue;
        const dist = vh > 0 ? Math.min(1, Math.abs(position - i * vh) / vh) : 0;
        panel.style.setProperty('--dist', dist.toFixed(4));
      }
    });
    return unreg;
  }, [active]);

  // ── Controller lifecycle: scroll lock, deep link ───────────────────────
  useEffect(() => {
    if (!active) return;
    initScrollController({
      onIndex: (i) => {
        setIndex(i);
        setSettled(false);
      },
      onSettle: (i) => {
        setSettled(true);
        if (window.history.replaceState) window.history.replaceState(null, '', hashForIndex(i));
      },
    });
    const doc = document.documentElement;
    const prevOverflow = doc.style.overflow;
    doc.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    const h = sectionIndexFromHash(window.location.hash);
    if (h > 0) scrollToIndex(h);
    return () => {
      destroyScrollController();
      doc.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = '';
    };
  }, [active]);

  // ── Input: wheel, keyboard, hash anchors ───────────────────────────────
  useEffect(() => {
    if (!active) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 4) return;
      e.preventDefault();
      routeVerticalInput(e.deltaY * 1.25);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) {
        e.preventDefault();
        routeVerticalInput(getScrollState().vh);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) {
        e.preventDefault();
        routeVerticalInput(-getScrollState().vh);
      } else if (e.key === 'Home') {
        e.preventDefault();
        scrollToIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        scrollToIndex(SECTION_COUNT - 1);
      }
    };
    const onAnchor = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[href^="#"]') as HTMLAnchorElement | null;
      if (!a) return;
      const i = sectionIndexFromHash(a.getAttribute('href') ?? '');
      if (i >= 0) {
        e.preventDefault();
        scrollToIndex(i);
      }
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onAnchor, true);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onAnchor, true);
    };
  }, [active]);

  const onTouchStart = (e: React.TouchEvent) => {
    if (!active) return;
    if (e.touches.length === 1) {
      touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!active) return;
    const s = touchStartRef.current;
    touchStartRef.current = null;
    if (!s) return;
    const t = e.changedTouches[0];
    const dy = t.clientY - s.y;
    const dx = t.clientX - s.x;
    if (Math.abs(dy) < 44 || Math.abs(dy) < Math.abs(dx)) return;
    routeVerticalInput(-dy * 1.5);
  };

  const goNext = useCallback(() => scrollToIndex(index + 1), [index]);
  const goPrev = useCallback(() => scrollToIndex(index - 1), [index]);
  const goTo = useCallback((i: number) => scrollToIndex(i), []);

  const contextValue = {
    index,
    count: SECTION_COUNT,
    transitioning: !settled,
    goNext,
    goPrev,
    goTo,
  };

  return (
    <LandingNavContext.Provider value={contextValue}>
      <div
        className="fixed inset-0 z-0"
        style={{ touchAction: active ? 'none' : 'auto' }}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <ScrollProgress />
        <PersistentLogo />
        <LandingScrollbar />
        <div ref={stageRef} className="landing-scroll-stage absolute inset-0 z-10 will-change-transform">
          {React.Children.map(children, (child, i) => (
            <div
              key={i}
              className="landing-scroll-panel relative h-screen overflow-hidden"
              style={{ pointerEvents: i === index ? 'auto' : 'none' }}
              aria-hidden={i !== index}
            >
              <SectionIndexContext.Provider value={i}>{child}</SectionIndexContext.Provider>
            </div>
          ))}
        </div>
      </div>
    </LandingNavContext.Provider>
  );
}

/* ── Mobile natural flow ──────────────────────────────────────────────── */

const FLOW_NAV = {
  index: 0,
  count: SECTION_COUNT,
  transitioning: false,
  goNext: () => {},
  goPrev: () => {},
  goTo: () => {},
};

/**
 * Stacked sections in normal document flow. Panels grow with their content
 * (min-h 100svh keeps each section feeling like a "screen"); the page
 * scrolls natively. Sections render fully revealed — no choreography.
 */
function FlowStage({ children }: { children: React.ReactNode }) {
  return (
    <LandingNavContext.Provider value={FLOW_NAV}>
      <div className="relative z-10">
        {React.Children.map(children, (child, i) => (
          <div key={i} className="landing-flow-panel relative min-h-[100svh]">
            <SectionIndexContext.Provider value={i}>{child}</SectionIndexContext.Provider>
          </div>
        ))}
      </div>
    </LandingNavContext.Provider>
  );
}
