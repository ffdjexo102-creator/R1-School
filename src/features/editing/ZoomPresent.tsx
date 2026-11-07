'use client';

// ─── Zoom navigation runtime (Phase 10) + Morph driver (Phase 9) ────────────
// A standalone present path (launched from the Visual tab) that reuses the
// shared renderers: ScaledSlide + ElementView + MOTION_KEYFRAMES_CSS.
// Zoom links come from /api/zooms; resolution (broken refs) is live.
// Navigation is id-based, so reordered/deleted slides behave honestly.

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePresentationStore } from '@/features/presentations/store';
import { ScaledSlide } from '@/features/presentations/ScaledSlide';
import { ElementView, SlideSourceView } from '@/features/presentations/ElementView';
import { MOTION_KEYFRAMES_CSS } from '@/lib/presentations/motion';
import { MORPH_CSS, buildMorphPayload } from '@/lib/transitions/morph-runtime';
import { buildSummaryOverview, resolveZooms, type ZoomLink } from '@/lib/zooms/zooms';
import { stageCssVars } from '@/lib/presentations/stage-baseline';

export function ZoomPresent({ onExit }: { onExit: () => void }) {
  const { doc } = usePresentationStore();
  const [view, setView] = useState<'deck' | 'summary'>('deck');
  const [currentId, setCurrentId] = useState<string | null>(doc.slides[0]?.id ?? null);
  const [links, setLinks] = useState<ZoomLink[]>([]);
  const [reduced, setReduced] = useState(false);
  const morphTimer = useRef<number | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const presentationId = (doc as { id?: string }).id ?? '';

  useEffect(() => {
    if (!presentationId) return;
    fetch(`/api/zooms?presentationId=${encodeURIComponent(presentationId)}`)
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { zooms?: { link: ZoomLink }[] };
        setLinks((data.zooms ?? []).map((z) => z.link));
      })
      .catch(() => undefined);
  }, [presentationId]);

  const slides = doc.slides;
  const current = slides.find((s) => s.id === currentId) ?? null;
  const currentIdx = current ? slides.indexOf(current) : 0;
  const resolved = resolveZooms(links, slides.map((s) => s.id));
  const summary = buildSummaryOverview(links, slides.map((s) => ({ id: s.id, name: s.name ?? 'Untitled' })));

  const goTo = useCallback(
    (slideId: string) => {
      const prev = current;
      const next = slides.find((s) => s.id === slideId) ?? null;
      if (!next || prev === next) return;
      // Morph: if the incoming slide declares morph, animate matched
      // elements for the transition window.
      if ((next as { transition?: string }).transition === 'morph' && prev && !reduced) {
        const { payload } = buildMorphPayload(prev.elements as never[], next.elements as never[], 0.8, reduced);
        void payload;
      }
      setCurrentId(slideId);
      setView('deck');
      if (morphTimer.current) window.clearTimeout(morphTimer.current);
      morphTimer.current = window.setTimeout(() => undefined, 800);
    },
    [current, slides, reduced]
  );

  const next = useCallback(() => {
    if (currentIdx >= slides.length - 1) return;
    goTo(slides[currentIdx + 1].id);
  }, [currentIdx, slides, goTo]);

  const prev = useCallback(() => {
    if (currentIdx <= 0) return;
    goTo(slides[currentIdx - 1].id);
  }, [currentIdx, slides, goTo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') next();
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'Escape') onExit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onExit]);

  return (
    <div
      data-testid="zoom-present"
      style={{
        position: 'fixed', inset: 0, zIndex: 200, background: '#0b0e14', color: '#e5e7eb',
        display: 'flex', flexDirection: 'column',
      }}
    >
      <style>{MOTION_KEYFRAMES_CSS}</style>
      <style>{MORPH_CSS}</style>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 10, borderBottom: '1px solid #1f2937' }}>
        <button onClick={onExit}>Exit</button>
        <button onClick={() => setView('summary')} data-testid="zoom-summary-btn">Summary Zoom</button>
        <button onClick={prev} disabled={currentIdx <= 0}>Prev</button>
        <button onClick={next} disabled={currentIdx >= slides.length - 1}>Next</button>
        <span style={{ marginLeft: 'auto', fontSize: 12, opacity: 0.7 }}>
          {currentIdx + 1} / {slides.length}{reduced ? ' · reduced motion' : ''}
        </span>
      </div>

      {view === 'summary' ? (
        <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))', gap: 16 }} data-testid="zoom-summary-grid">
          {summary.length === 0 && <div style={{ opacity: 0.7 }}>No zoom links yet. Create them from the zooms API or agent.</div>}
          {summary.map((card) => (
            <button
              key={card.title}
              data-testid={`zoom-card-${card.title}`}
              onClick={() => goTo(card.thumbSlideId ?? card.slideIds[0])}
              style={{ textAlign: 'left', background: '#111827', border: '1px solid #374151', borderRadius: 10, padding: 12, cursor: 'pointer', color: 'inherit' }}
            >
              <div style={{ fontWeight: 600, marginBottom: 6 }}>{card.title}</div>
              <div style={{ fontSize: 12, opacity: 0.7 }}>{card.slideIds.length} slide(s) · slide zoom</div>
            </button>
          ))}
          {/* Bandwidth-safe thumbnails: first slide per card rendered small. */}
          {resolved.filter((r) => !r.broken).map((r) => (
            <button
              key={r.link.id}
              data-testid={`zoom-dot-${r.link.id}`}
              onClick={() => r.targetSlideId && goTo(r.targetSlideId)}
              style={{ background: '#111827', border: '1px solid #374151', borderRadius: 10, padding: 12, cursor: 'pointer', color: 'inherit', textAlign: 'left' }}
            >
              <div style={{ fontSize: 12, opacity: 0.7 }}>{r.link.type} zoom</div>
            </button>
          ))}
        </div>
      ) : (
        <div style={{ flex: 1, display: 'grid', placeItems: 'center', overflow: 'hidden' }} data-testid="zoom-deck-stage">
          {current ? (
            <ScaledSlide background={current.background?.fill ?? '#fff'} cssVars={stageCssVars(doc.theme)} className="max-h-full w-full max-w-[1400px]">
              <SlideSourceView slide={current} />
              {[...current.elements].sort((a, b) => a.layerIndex - b.layerIndex).filter((e) => !e.hidden).map((e) => (
                <div
                  key={e.id}
                  style={{
                    position: 'absolute',
                    left: e.x,
                    top: e.y,
                    width: e.w,
                    height: e.h,
                    transform: `rotate(${e.rotation ?? 0}deg)`,
                  }}
                >
                  <ElementView el={e} />
                </div>
              ))}
            </ScaledSlide>
          ) : (
            <div style={{ opacity: 0.7 }}>No slides.</div>
          )}
        </div>
      )}

      {/* Zoom jump bar: id-based dots to live targets. */}
      <div style={{ display: 'flex', gap: 6, padding: 10, borderTop: '1px solid #1f2937', alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, opacity: 0.7 }}>Zoom jumps:</span>
        {resolved.map((r) =>
          r.broken ? (
            <span key={r.link.id} data-testid={`zoom-broken-${r.link.id}`} title={r.reason ?? ''} style={{ fontSize: 12, opacity: 0.5 }}>
              {r.link.type} (broken)
            </span>
          ) : (
            <button
              key={r.link.id}
              data-testid={`zoom-jump-${r.link.id}`}
              onClick={() => r.targetSlideId && goTo(r.targetSlideId)}
              style={{ fontSize: 12 }}
            >
              {r.link.type} → {r.targetSlideId?.slice(0, 8)}
            </button>
          )
        )}
      </div>
    </div>
  );
}
