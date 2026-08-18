'use client';

import { useEffect, useRef } from 'react';
import { getScrollState, registerRenderHook, setDragRatio, endDrag } from './scroll-controller';
import { SECTION_COUNT } from './section-nav';

/**
 * Custom draggable scrollbar for the virtual scroll stage.
 *
 * Because the page never scrolls natively, the scrollbar is rendered and
 * driven by hand: its thumb tracks the continuous position, and dragging
 * moves the position freely (any intermediate page position is allowed
 * while dragging — this is the one "free scroll" surface on the page).
 * On release the page snaps to the nearest section boundary.
 */
export default function LandingScrollbar() {
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    const unreg = registerRenderHook(() => {
      const { position, max, vh } = getScrollState();
      const track = trackRef.current;
      const thumb = thumbRef.current;
      if (!track || !thumb || max <= 0) return;
      const trackH = track.clientHeight;
      const thumbH = Math.max(22, Math.min(trackH, (vh / max) * trackH));
      const ratio = position / max;
      thumb.style.height = `${thumbH}px`;
      thumb.style.transform = `translate3d(0, ${ratio * (trackH - thumbH)}px, 0)`;
    });
    return unreg;
  }, []);

  const pointTo = (clientY: number) => {
    const track = trackRef.current;
    if (!track) return;
    const r = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientY - r.top) / r.height));
    setDragRatio(ratio);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    draggingRef.current = true;
    pointTo(e.clientY);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    pointTo(e.clientY);
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    endDrag();
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label="Scroll through R1 University"
      aria-valuemin={0}
      aria-valuemax={SECTION_COUNT - 1}
      aria-orientation="vertical"
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className="landing-scrollbar fixed right-2.5 top-1/2 z-40 h-[34vh] w-1.5 -translate-y-1/2 cursor-grab rounded-full bg-white/10 active:cursor-grabbing md:right-4"
      style={{ touchAction: 'none' }}
    >
      <div ref={thumbRef} className="w-full rounded-full bg-white/35" />
    </div>
  );
}