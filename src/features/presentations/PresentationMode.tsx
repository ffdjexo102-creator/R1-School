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

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePresentationStore } from './store';
import { ElementView, SlideSourceView } from './ElementView';
import { ScaledSlide } from './ScaledSlide';
import { entranceCss, MOTION_KEYFRAMES_CSS, slideTransitionCss } from '@/lib/presentations/motion';
import { buildPresenterModel, formatElapsed, visibleSlides } from '@/lib/presentations/presenter';
import { buildOrder, buildPlan, clampStep, exitMap, groupDelayOffsets, revealCss, revealsNextStep, visibleElementIds } from '@/lib/presentations/build';
import { playTransitionSound } from '@/lib/presentations/transition-sound';
import { stageCssVars } from '@/lib/presentations/stage-baseline';
import { ToolButton } from './editor-ui';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, MonitorPlay, StickyNote, X } from 'lucide-react';

const CHROME_IDLE_MS = 2600;
const LEAVE_MS = 260;

/**
 * Ask the browser for fullscreen from inside a user gesture (the Present
 * button's click handler). Failure is expected and harmless — some browsers and
 * embedded contexts refuse it — so it is swallowed and presentation mode simply
 * runs windowed. Call this synchronously from a click handler, never from an
 * effect.
 */
export function requestFullscreenBestEffort(target?: HTMLElement | null): void {
  try {
    const el = target ?? document.documentElement;
    if (!el || document.fullscreenElement) return;
    const result = el.requestFullscreen?.();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch {
    /* fullscreen refused: present windowed */
  }
}

function usePrefersReducedMotion(): [boolean, (v: boolean) => void] {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    setReduced(!!mq?.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq?.addEventListener?.('change', onChange);
    return () => mq?.removeEventListener?.('change', onChange);
  }, []);
  return [reduced, setReduced];
}

/** One slide, rendered exactly as the exported HTML renders it. */
function SlideStage({ slideId, reduced, step, leaving, muted }: { slideId: string; reduced: boolean; step?: number; leaving?: boolean; muted?: boolean }) {
  const { doc } = usePresentationStore();
  const slide = doc.slides.find((s) => s.id === slideId);
  if (!slide) return null;
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
  const transition = reduced ? null : slideTransitionCss(slide, rtl);
  const revealed = step === undefined ? null : visibleElementIds(slide, step);
  const exits = leaving ? exitMap(slide, reduced) : null;
  return (
    <ScaledSlide
      background={slide.background?.fill ?? '#fff'}
      cssVars={stageCssVars(doc.theme)}
      className="max-h-full w-full max-w-[1600px]"
      style={{
        ...(transition ? { animation: transition } : {}),
        ...(muted ? { opacity: 0.5 } : {}),
      }}
    >
      <style>{MOTION_KEYFRAMES_CSS}</style>
      <SlideSourceView slide={slide} />
      {[...slide.elements]
        .sort((a, b) => a.layerIndex - b.layerIndex)
        .filter((e) => !e.hidden && (revealed === null || revealed.has(e.id)))
        .map((e) => (
          <PresentElement key={e.id} id={e.id} slideId={slide.id} reduced={reduced} leave={exits?.get(e.id)} />
        ))}
    </ScaledSlide>
  );
}

function PresentElement({ id, slideId, reduced, leave }: { id: string; slideId: string; reduced: boolean; leave?: string }) {
  const { doc } = usePresentationStore();
  const slide = doc.slides.find((s) => s.id === slideId);
  const el = slide?.elements.find((e) => e.id === id);
  if (!el || !slide) return null;
  const position = Math.max(buildOrder(slide).indexOf(id), 0);
  const extraDelay = groupDelayOffsets(slide).get(el.id) ?? 0;
  const animation = leave ?? revealCss(el.animation, position, reduced, extraDelay);
  // Slide pixels, not percentages: the stage is a real 1280×720 surface that
  // scales as one unit, so geometry and type stay locked together.
  return (
    <div
      style={{
        position: 'absolute',
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        transform: `rotate(${el.rotation ?? 0}deg)`,
        ...(animation ? { animation } : {}),
      }}
    >
      <ElementView el={el} />
    </div>
  );
}

export function PresentationMode({ onExit }: { onExit: () => void }) {
  const { doc } = usePresentationStore();
  const [idx, setIdx] = useState(0);
  const [step, setStep] = useState(0);
  const [reduced, setReduced] = usePrefersReducedMotion();
  const [view, setView] = useState<'stage' | 'presenter'>('stage');
  const [showNotes, setShowNotes] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [laserOn, setLaserOn] = useState(false);
  const [laserPos, setLaserPos] = useState<{ x: number; y: number } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chromeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startedAt = useRef(Date.now());

  const slides = visibleSlides(doc);
  const model = buildPresenterModel(doc, idx, step);
  const plan = useMemo(
    () => (model.slide ? buildPlan(model.slide) : { mode: 'auto' as const, order: [], total: 0, groups: [] }),
    [model.slide],
  );
  const stepRef = useRef(step);
  stepRef.current = step;
  const idxRef = useRef(idx);
  idxRef.current = idx;
  const hasExits = useMemo(() => (model.slide ? exitMap(model.slide, false).size > 0 : false), [model.slide]);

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
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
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
   */
  const goTo = useCallback((nextIdx: number, nextStep: number) => {
    // Never let a pending exit-animation timer fire after an explicit jump:
    // it would navigate a second time and replay animations on the new slide.
    if (leaveTimer.current) {
      clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    setLeaving(false);
    const i = Math.max(0, Math.min(slides.length - 1, nextIdx));
    idxRef.current = i;
    stepRef.current = nextStep;
    setIdx(i);
    setStep(nextStep);
  }, [slides.length]);

  const advance = useCallback(() => {
    const s = stepRef.current;
    // A manual build reveals one step per press before the slide changes.
    if (revealsNextStep(plan, s)) {
      const next = clampStep(plan, s + 1);
      stepRef.current = next;
      setStep(next);
      return;
    }
    // Leaving a slide plays any exit animations before the next one.
    if (!reduced && hasExits) {
      setLeaving(true);
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
      leaveTimer.current = setTimeout(() => {
        setLeaving(false);
        goTo(idxRef.current + 1, 0);
      }, LEAVE_MS);
      return;
    }
    goTo(idxRef.current + 1, 0);
  }, [plan, reduced, hasExits, goTo]);

  const retreat = useCallback(() => {
    // Going back is immediate: playing an exit animation first would make the
    // backwards gesture feel laggy, and there is nothing to un-wind.
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    setLeaving(false);
    if (stepRef.current > 0) {
      const next = Math.max(0, stepRef.current - 1);
      stepRef.current = next;
      setStep(next);
      return;
    }
    goTo(idxRef.current - 1, 0);
  }, [goTo]);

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
