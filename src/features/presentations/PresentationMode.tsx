// ─── R1 Presentation Studio: presentation mode ───────────────────────────────
// A real presentation environment, not the editor with panels hidden.
//
//   · the actual HTML presentation is rendered (same ElementView, same motion)
//   · fullscreen is requested on entry and released on exit, best-effort
//   · chrome auto-hides while presenting and returns on any pointer movement
//   · navigation: → / Space / Enter / PageDown / left click = next
//                 ← / PageUp / right click = previous
//   · the browser context menu is suppressed only while presenting, so
//     right-click navigation never fights the native menu
//   · Esc leaves, F toggles fullscreen, N notes, P presenter view

'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePresentationStore } from './store';
import { SlideStage } from './PresentationStage';
import { useDeckPlayback, usePrefersReducedMotion } from './useDeckPlayback';
import { formatElapsed } from '@/lib/presentations/presenter';
import { buildPlan, clampStep, revealsNextStep } from '@/lib/presentations/build';
import { playTransitionSound } from '@/lib/presentations/transition-sound';
import { requestFullscreenBestEffort } from './fullscreen';
import { ToolButton } from './editor-ui';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, MonitorPlay, StickyNote, X } from 'lucide-react';

const CHROME_IDLE_MS = 2600;

/**
 * Ask the browser for fullscreen from inside a user gesture (the Present
 * button's click handler). Re-exported from `./fullscreen` so the public
 * viewer and the Studio share one implementation.
 */
export { requestFullscreenBestEffort };

export function PresentationMode({ onExit }: { onExit: () => void }) {
  const { doc } = usePresentationStore();
  const reduced = usePrefersReducedMotion();
  const [view, setView] = useState<'stage' | 'presenter'>('stage');
  const [showNotes, setShowNotes] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [chrome, setChrome] = useState(true);
  const [laserOn, setLaserOn] = useState(false);
  const [laserPos, setLaserPos] = useState<{ x: number; y: number } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const chromeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startedAt = useRef(Date.now());

  // One playback lifecycle for every surface (Present Mode and the public
  // viewer share it): navigation state, build steps, exit animations and the
  // "no double navigation" guarantees all live in the hook.
  const { slides, idx, step, leaving, model, plan, advance, retreat, goTo } = useDeckPlayback(doc, reduced);

  const idxRef = useRef(idx);
  idxRef.current = idx;

  // ── fullscreen: entered by the Present button's own click, observed here ───
  // Browsers only allow requestFullscreen() from inside a user gesture, so this
  // component must never ask for it on mount: by the time this effect runs the
  // click that opened the mode has already been consumed and the call would be
  // rejected ("API can only be initiated by a user gesture"). The Studio
  // Present button requests fullscreen in its own handler, via
  // requestFullscreenBestEffort(); here we only mirror the resulting state and
  // release fullscreen when the mode closes. Presenting without fullscreen is a
  // perfectly normal state, never an error.
  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    onChange();
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      if (chromeTimer.current) clearTimeout(chromeTimer.current);
    };
  }, []);

  // M11: DeckCraft plays the transition sound as the slide comes in (every entry, including the first).
  const slidesRef = useRef(slides);
  slidesRef.current = slides;
  useEffect(() => {
    const s = slidesRef.current[idxRef.current];
    playTransitionSound(s?.transitionSound, s?.transitionSoundLoop);
  }, [idx]);

  const wake = useCallback(() => {
    setChrome(true);
    if (chromeTimer.current) clearTimeout(chromeTimer.current);
    chromeTimer.current = setTimeout(() => {
      // Chrome stays put while the pointer is over it or a menu is open.
      if (view === 'stage' && !showNotes) setChrome(false);
    }, CHROME_IDLE_MS);
  }, [view, showNotes]);

  useEffect(() => {
    wake();
  }, [wake]);

  /**
   * Navigation state lives in refs as well as React state.
   *
   * `advance` used to call setIdx() from inside a setStep() updater. That is a
   * side effect inside a state updater, and React runs updaters twice under
   * StrictMode — so one keypress skipped a slide in development. Deriving the
   * next position from the current value also makes held keys and rapid
   * clicks behave, instead of queueing stale transitions.
   *
   * The behaviour itself now lives in `useDeckPlayback`, shared with the
   * public presentation viewer.
   */

  useEffect(() => {
    const t = setInterval(() => setElapsed(Date.now() - startedAt.current), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'Escape':
          e.preventDefault();
          onExit();
          return;
        case 'ArrowRight':
        case 'PageDown':
        case ' ':
        case 'Spacebar':
        case 'Enter':
          e.preventDefault();
          advance();
          return;
        case 'ArrowLeft':
        case 'PageUp':
          e.preventDefault();
          retreat();
          return;
        case 'Home':
          e.preventDefault();
          goTo(0, 0);
          return;
        case 'End':
          e.preventDefault();
          goTo(slides.length - 1, clampStep(plan, plan.total));
          return;
        case 'l':
        case 'L':
          setLaserOn((v) => !v);
          return;
        case 'n':
        case 'N':
          setShowNotes((v) => !v);
          return;
        case 'p':
        case 'P':
          setView((v) => (v === 'stage' ? 'presenter' : 'stage'));
          return;
        case 'f':
        case 'F':
          if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
          else void rootRef.current?.requestFullscreen?.().catch(() => {});
          return;
        default:
          wake();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onExit, slides.length, advance, retreat, goTo, plan, wake]);

  const progress = model.total > 0 ? (model.position - 1 + (plan.total > 0 ? (model.buildStep / Math.max(1, plan.total)) * 0.5 : 0.5)) / model.total : 0;

  const onStageMove = useCallback((e: React.MouseEvent) => {
    wake();
    if (laserOn) setLaserPos({ x: e.clientX, y: e.clientY });
  }, [wake, laserOn]);

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label={`Presenting ${doc.title}`}
      data-testid="presentation-mode"
      onMouseMove={onStageMove}
      onTouchStart={wake}
      onContextMenu={(e) => {
        // Right-click navigates back; the native menu would swallow it.
        e.preventDefault();
        retreat();
      }}
      style={laserOn ? { cursor: 'none' } : undefined}
    >
      <p className="sr-only" role="status" aria-live="polite" data-testid="present-announcement">
        {`Slide ${model.position} of ${model.total}${model.buildLabel ? `, ${model.buildLabel}` : ''}`}
      </p>

      {view === 'presenter' ? (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,2fr)_minmax(280px,1fr)] gap-3 p-3" data-testid="presenter-view">
          <div className="flex min-h-0 items-center justify-center overflow-hidden rounded bg-white/5">
            {model.slide ? <SlideStage slideId={model.slide.id} reduced={reduced} step={model.buildStep} leaving={leaving} /> : <p className="text-slate-400">No visible slides.</p>}
          </div>
          <div className="flex min-h-0 flex-col gap-2 overflow-y-auto">
            <section className="rounded bg-white/5 p-2.5" aria-label="Build steps">
              <h2 className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Build</h2>
              <p className="text-sm" data-testid="build-progress">{plan.total > 0 ? model.buildLabel || 'Step 0 of 0' : 'No build steps on this slide.'}</p>
            </section>
            <section className="rounded bg-white/5 p-2.5" aria-label="Speaker notes">
              <h2 className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Speaker notes</h2>
              {model.hasNotes ? (
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{model.notes}</p>
              ) : (
                <p className="text-sm text-slate-400">No notes for this slide.</p>
              )}
            </section>
            <section className="rounded bg-white/5 p-2.5" aria-label="Next slide">
              <h2 className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Up next</h2>
              {model.next ? (
                <div className="overflow-hidden rounded bg-white">
                  <SlideStage slideId={model.next.id} reduced={reduced} muted step={buildPlan(model.next).total} />
                </div>
              ) : (
                <p className="text-sm text-slate-400">End of deck.</p>
              )}
            </section>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="flex min-h-0 flex-1 cursor-default items-center justify-center overflow-hidden p-4 text-start"
          onClick={advance}
          aria-label="Presentation stage — activate for the next slide"
        >
          {model.slide ? <SlideStage slideId={model.slide.id} reduced={reduced} step={model.buildStep} leaving={leaving} /> : <p>No visible slides.</p>}
        </button>
      )}

      {showNotes && (
        <div
          className="max-h-[30vh] shrink-0 overflow-y-auto border-t border-white/10 bg-black/95 px-4 py-3 text-sm"
          data-testid="notes-overlay"
          aria-label="Speaker notes overlay"
        >
          <h2 className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            Speaker notes · {model.slide?.name || `Slide ${model.position}`}
          </h2>
          {model.hasNotes ? <p className="whitespace-pre-wrap leading-relaxed">{model.notes}</p> : <p className="text-slate-400">No notes for this slide.</p>}
        </div>
      )}

      {laserOn && laserPos && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[60] rounded-full bg-red-500 shadow-[0_0_0_2px_rgba(255,255,255,0.85),0_0_14px_rgba(239,68,68,0.7)]"
          style={{ left: laserPos.x - 7, top: laserPos.y - 7, width: 14, height: 14 }}
          data-testid="laser-pointer"
        />
      )}

      {/* Chrome: fades away while presenting, returns on any movement. */}
      <div
        className={`shrink-0 transition-opacity duration-200 ${chrome ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        onMouseEnter={wake}
      >
        <div className="flex items-center gap-2 border-b border-white/10 bg-slate-950/80 px-3 py-1.5">
          <span className="min-w-0 flex-1 truncate text-xs text-slate-300">
            {doc.title}
            <span className="text-slate-500"> · </span>
            <span className="tabular-nums" data-testid="present-timer" aria-label="Elapsed time">{formatElapsed(elapsed)}</span>
            {model.hiddenCount > 0 && <span className="text-slate-500"> · {model.hiddenCount} hidden</span>}
          </span>
          <div className="flex items-center gap-1">
            <ToolButton
              label="Previous slide"
              iconOnly
              tip="top"
              className="text-slate-300 hover:bg-white/10 hover:text-white"
              disabled={model.position <= 1 && model.buildStep <= 0}
              onClick={retreat}
              icon={<ChevronLeft size={15} aria-hidden="true" />}
            />
            <ToolButton
              label={revealsNextStep(plan, model.buildStep) ? 'Reveal next step' : 'Next slide'}
              iconOnly
              tip="top"
              className="text-slate-300 hover:bg-white/10 hover:text-white"
              disabled={model.position >= model.total && model.buildStep >= plan.total}
              onClick={advance}
              icon={<ChevronRight size={15} aria-hidden="true" />}
            />
            <span className="mx-1 h-5 w-px bg-white/10" aria-hidden="true" />
            <ToolButton
              label="Speaker notes"
              keys="N"
              iconOnly
              active={showNotes}
              tip="top"
              className="text-slate-300 hover:bg-white/10 hover:text-white"
              onClick={() => setShowNotes((v) => !v)}
              icon={<StickyNote size={14} aria-hidden="true" />}
            />
            <ToolButton
              label="Presenter view"
              keys="P"
              iconOnly
              tip="top"
              className="text-slate-300 hover:bg-white/10 hover:text-white"
              onClick={() => setView((v) => (v === 'stage' ? 'presenter' : 'stage'))}
              icon={<MonitorPlay size={14} aria-hidden="true" />}
            />
            <ToolButton
              label={fullscreen ? 'Leave fullscreen' : 'Enter fullscreen'}
              keys="F"
              iconOnly
              tip="top"
              className="text-slate-300 hover:bg-white/10 hover:text-white"
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
                else void rootRef.current?.requestFullscreen?.().catch(() => {});
              }}
              icon={fullscreen ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
            />
            <ToolButton
              label="Exit presentation"
              keys="Esc"
              iconOnly
              tip="top"
              variant="primary"
              onClick={onExit}
              icon={<X size={14} aria-hidden="true" />}
            />
          </div>
        </div>
        <div className="h-0.5 bg-white/10">
          <div className="h-full bg-white/70 transition-[width] duration-300" style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }} />
        </div>
        <p className="bg-slate-950/80 px-3 py-1 text-[10px] text-slate-500" aria-hidden="true">
          → next · ← back · Space or Enter next · right click back · N notes · P presenter · L laser · F fullscreen · Esc exit
        </p>
      </div>
    </div>
  );
}
