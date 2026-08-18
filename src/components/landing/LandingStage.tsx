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

/**
 * The continuous scroll stage for the landing page.
 *
 * Native page scrolling is disabled (document overflow hidden while
 * mounted). A single continuous virtual position (scroll-controller.ts)
 * moves the whole stack of h-screen panels vertically — every input
 * (wheel, swipe, keyboard, hash anchors) routes into that position, and
 * the rAF loop chases it with a physical ease: real travel time, no
 * jumps. When input goes idle the position snaps to the nearest section
 * boundary.
 *
 * The persistent logo and the progress bar read the same position each
 * frame, so the logo physically travels in perfect sync with the page.
 */
export default function LandingStage({
  nav,
  children,
}: {
  nav?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const [settled, setSettled] = useState(true);
  const stageRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // ── Continuous outer position → stage transform (per frame) ────────────
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const unreg = registerRenderHook(() => {
      const { position } = getScrollState();
      stage.style.transform = `translate3d(0, ${-position}px, 0)`;
    });
    return unreg;
  }, []);

  // ── Controller lifecycle: scroll lock, deep link ───────────────────────
  useEffect(() => {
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
  }, []);

  // ── Input: wheel, keyboard, hash anchors ───────────────────────────────
  useEffect(() => {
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
  }, []);

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  };
  const onTouchEnd = (e: React.TouchEvent) => {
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
        style={{ touchAction: 'none' }}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <ScrollProgress />
        {nav ? <div className="relative z-30">{nav}</div> : null}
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