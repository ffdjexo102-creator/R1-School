// ─── R1 Presentation Studio: editor shell (M1) ───────────────────────────────
'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Presentation } from '@/lib/presentations/schema';
import { newId } from '@/lib/presentations/schema';
import { PresentationStoreProvider, usePresentationStore } from './store';
import { SlideCanvas } from './SlideCanvas';
import { SlideNavigator } from './SlideNavigator';
import { Inspector } from './Inspector';
import { AgentPanel } from './AgentPanel';
import { VersionHistory } from './VersionHistory';
import { Toolbar } from './Toolbar';
import { SHORTCUTS, isTextEditingTarget } from './shortcuts';
import { ElementView } from './ElementView';
import { entranceCss, MOTION_KEYFRAMES_CSS, slideTransitionCss } from '@/lib/presentations/motion';
import { buildPresenterModel, formatElapsed, visibleSlides } from '@/lib/presentations/presenter';
import { buildOrder, buildPlan, clampStep, exitMap, revealCss, revealsNextStep, visibleElementIds } from '@/lib/presentations/build';
import { validatePresentation } from '@/lib/presentations/validator';
import { loadPortableFile, portableFilename } from '@/lib/presentations/portable';
import { useAutosave } from './useAutosave';
import { snapshotVersion } from '@/lib/presentations/client';

export interface StudioContextValue {
  presentationId: string;
  /** Format version of the open document (M7 fail-closed versioning). */
  formatVersion: number | null;
  /** Element currently in crop mode (viewport-local, not history). */
  cropId: string | null;
  setCropId: (id: string | null) => void;
  /** Upload a file and attach it: new image, or replace/fill target element. */
  uploadFor: (target: { kind: 'new' } | { kind: 'replace'; elementId: string }, file: File) => Promise<void>;
}

export const StudioContext = React.createContext<StudioContextValue>({
  presentationId: '',
  formatVersion: null,
  cropId: null,
  setCropId: () => {},
  uploadFor: async () => {},
});

export function useStudio(): StudioContextValue {
  return React.useContext(StudioContext);
}

function SlideStage({ slideId, reduced, muted, step, leaving }: { slideId: string; reduced: boolean; muted?: boolean; step?: number; leaving?: boolean }) {
  const { doc } = usePresentationStore();
  const slide = doc.slides.find((s) => s.id === slideId);
  if (!slide) return null;
  const transition = reduced ? null : slideTransitionCss(slide);
  const revealed = step === undefined ? null : visibleElementIds(slide, step);
  const exits = leaving ? exitMap(slide, reduced) : null;
  return (
    <div
      key={slide.id}
      className="relative aspect-video max-h-full w-full max-w-6xl overflow-hidden rounded bg-white text-black"
      style={{
        background: slide.background?.fill ?? '#fff',
        ...(transition ? { animation: transition } : {}),
        ...(muted ? { opacity: 0.55 } : {}),
      }}
    >
      <style>{MOTION_KEYFRAMES_CSS}</style>
      {[...slide.elements].sort((a, b) => a.layerIndex - b.layerIndex)
        .filter((e) => !e.hidden && (revealed === null || revealed.has(e.id)))
        .map((e) => (
          <PresentElement key={e.id} id={e.id} slideId={slide.id} reduced={reduced} leave={exits?.get(e.id)} />
        ))}
    </div>
  );
}

function PresentOverlay({ onExit }: { onExit: () => void }) {
  const { doc } = usePresentationStore();
  const [idx, setIdx] = useState(0);
  const [step, setStep] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [view, setView] = useState<'stage' | 'presenter'>('stage');
  const [showNotes, setShowNotes] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startedAt = useRef(Date.now());
  const rootRef = useRef<HTMLDivElement>(null);
  const slides = visibleSlides(doc);
  const model = buildPresenterModel(doc, idx, step);
  const plan = useMemo(
    () => (model.slide ? buildPlan(model.slide) : { mode: 'auto' as const, order: [], total: 0 }),
    [model.slide],
  );
  const stepRef = useRef(step);
  stepRef.current = step;
  // M8: advancing reveals the next build element of a manual slide before the
  // next slide is shown; going back un-reveals in reverse.
  const hasExits = useMemo(() => (model.slide ? exitMap(model.slide, false).size > 0 : false), [model.slide]);
  const advance = useCallback(() => {
    setStep((s) => {
      if (revealsNextStep(plan, s)) return clampStep(plan, s + 1);
      // M9: leaving a slide plays any exit animations before the next one.
      if (!reduced && hasExits) {
        setLeaving(true);
        if (leaveTimer.current) clearTimeout(leaveTimer.current);
        leaveTimer.current = setTimeout(() => {
          setLeaving(false);
          setIdx((i) => Math.min(slides.length - 1, i + 1));
        }, 260);
        return s;
      }
      setIdx((i) => Math.min(slides.length - 1, i + 1));
      return 0;
    });
  }, [plan, reduced, hasExits, slides.length]);
  const retreat = useCallback(() => {
    if (stepRef.current > 0) {
      setStep((s) => Math.max(0, s - 1));
      return;
    }
    setIdx((i) => Math.max(0, i - 1));
  }, []);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    setReduced(!!mq?.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq?.addEventListener?.('change', onChange);
    return () => mq?.removeEventListener?.('change', onChange);
  }, []);
  useEffect(() => {
    const t = setInterval(() => setElapsed(Date.now() - startedAt.current), 1000);
    return () => {
      clearInterval(t);
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onExit();
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') advance();
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') retreat();
      if (e.key === 'Home') { setIdx(0); setStep(0); }
      if (e.key === 'End') { setIdx(slides.length - 1); setStep(clampStep(plan, plan.total)); }
      if (e.key === 'n' || e.key === 'N') setShowNotes((v) => !v);
      if (e.key === 'p' || e.key === 'P') setView((v) => (v === 'stage' ? 'presenter' : 'stage'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onExit, slides.length, advance, retreat, plan]);
  const timer = (
    <span className="tabular-nums" data-testid="present-timer" aria-label="Elapsed time">
      {formatElapsed(elapsed)}
    </span>
  );
  return (
    <div ref={rootRef} className="fixed inset-0 z-50 flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={`Presenting ${doc.title}`}>
      <p className="sr-only" role="status" aria-live="polite" data-testid="present-announcement">
        {`Slide ${model.position} of ${model.total}${model.buildLabel ? `, ${model.buildLabel}` : ''}`}
      </p>
      <div className="flex items-center justify-between px-4 py-2 text-sm">
        <span>
          {doc.title} · Slide {model.position} of {model.total}{model.hiddenCount > 0 ? ` (${model.hiddenCount} hidden)` : ''}
          {model.buildLabel ? ` · ${model.buildLabel}` : ''}
        </span>
        <span className="flex items-center gap-2">
          {timer}
          <button
            onClick={() => setView((v) => (v === 'stage' ? 'presenter' : 'stage'))}
            className={`rounded px-3 py-1 text-xs ${view === 'presenter' ? 'bg-white text-black' : 'bg-white/10'}`}
            aria-label="Toggle presenter view"
          >{view === 'presenter' ? 'Stage view' : 'Presenter view'}</button>
          <button
            onClick={() => setShowNotes((v) => !v)}
            aria-pressed={showNotes}
            className={`rounded px-3 py-1 text-xs ${showNotes ? 'bg-white text-black' : 'bg-white/10'}`}
            aria-label="Toggle speaker notes"
          >Notes (N)</button>
          <button
            onClick={retreat}
            disabled={model.position <= 1 && model.buildStep <= 0}
            className="rounded bg-white/10 px-3 py-1 text-xs disabled:opacity-40"
            aria-label="Previous slide"
          >← Prev</button>
          <button
            onClick={advance}
            disabled={model.position >= model.total && model.buildStep >= plan.total}
            className="rounded bg-white/10 px-3 py-1 text-xs disabled:opacity-40"
            aria-label="Next slide"
          >{revealsNextStep(plan, model.buildStep) ? 'Reveal →' : 'Next →'}</button>
          <button
            onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void rootRef.current?.requestFullscreen?.().catch(() => {}); }}
            className="rounded bg-white/10 px-3 py-1 text-xs"
          >Fullscreen</button>
          <button onClick={onExit} className="rounded bg-white px-3 py-1 text-xs text-black">Exit (Esc)</button>
        </span>
      </div>
      {view === 'presenter' ? (
        <div className="grid min-h-0 flex-1 grid-cols-[2fr_1fr] gap-4 p-4" data-testid="presenter-view">
          <div className="flex min-h-0 items-center justify-center overflow-hidden rounded bg-white/5">
            {model.slide ? <SlideStage slideId={model.slide.id} reduced={reduced} step={model.buildStep} leaving={leaving} /> : <p className="text-slate-400">No visible slides.</p>}
          </div>
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
            <section className="rounded bg-white/5 p-3" aria-label="Build steps">
              <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-300">Build</h2>
              {plan.total > 0 ? (
                <p className="text-sm" data-testid="build-progress">{model.buildLabel || 'Step 0 of 0'}</p>
              ) : (
                <p className="text-sm text-slate-400">No build steps on this slide.</p>
              )}
            </section>
            <section className="rounded bg-white/5 p-3" aria-label="Speaker notes">
              <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-300">Speaker notes</h2>
              {model.hasNotes ? (
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{model.notes}</p>
              ) : (
                <p className="text-sm text-slate-400">No notes for this slide.</p>
              )}
            </section>
            <section className="rounded bg-white/5 p-3" aria-label="Next slide">
              <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-300">Up next</h2>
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
        <div className="flex flex-1 items-center justify-center overflow-hidden p-4" onClick={advance}>
          {model.slide ? <SlideStage slideId={model.slide.id} reduced={reduced} step={model.buildStep} leaving={leaving} /> : <p>No visible slides.</p>}
        </div>
      )}
      {showNotes && (
        <div className="max-h-[30vh] overflow-y-auto border-t border-white/10 bg-black/90 px-4 py-3 text-sm" data-testid="notes-overlay" aria-label="Speaker notes overlay">
          <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-300">Speaker notes · {model.slide?.name || `Slide ${model.position}`}</h2>
          {model.hasNotes ? <p className="whitespace-pre-wrap leading-relaxed">{model.notes}</p> : <p className="text-slate-400">No notes for this slide.</p>}
        </div>
      )}
      <p className="px-4 py-1 text-[11px] text-slate-500" aria-hidden="true">
        {revealsNextStep(plan, model.buildStep) ? '→ reveal next step' : '→ next slide'} · ← back · N notes · P presenter view · F fullscreen · Esc exit
      </p>
    </div>
  );
}

/**
 * M9: an element revealed by a build step plays its entrance and then its
 * emphasis in one deterministic CSS list; a leaving slide plays exits. The
 * element works out its own build position, so call sites stay unchanged.
 */
function PresentElement({ id, slideId, reduced, leave }: {
  id: string;
  slideId: string;
  reduced: boolean;
  leave?: string;
}) {
  const { doc } = usePresentationStore();
  const slide = doc.slides.find((s) => s.id === slideId);
  const el = slide?.elements.find((e) => e.id === id);
  if (!el || !slide) return null;
  const position = Math.max(buildOrder(slide).indexOf(id), 0);
  const animation = leave ?? revealCss(el.animation, position, reduced);
  return (
    <div style={{ position: 'absolute', left: `${(el.x / 1280) * 100}%`, top: `${(el.y / 720) * 100}%`, width: `${(el.w / 1280) * 100}%`, height: `${(el.h / 720) * 100}%`, transform: `rotate(${el.rotation ?? 0}deg)`, ...(animation ? { animation } : {}) }}>
      <ElementView el={el} />
    </div>
  );
}

function Shell({ presentationId }: { presentationId: string }) {
  const { doc, selection, dispatch, undo, redo, select, commitExternal } = usePresentationStore();
  const { status, saveNow, lastSaved } = useAutosave(presentationId);
  const [presenting, setPresenting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [cropId, setCropId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'inspect' | 'agent' | 'history'>('inspect');
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<{ elementId: string } | null>(null);

  const doExport = useCallback(async () => {
    setExporting(true);
    try {
      const res = await fetch(`/api/presentations/${presentationId}/export`);
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${doc.title || 'presentation'}.html`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  }, [presentationId, doc.title]);

  // M4: canonical .r1presentation download — the exact Presentation State
  // document (validated before download so the file always re-imports cleanly).
  const downloadR1File = useCallback(() => {
    try {
      const check = validatePresentation(doc);
      if (!check.valid) {
        alert(`Cannot export: ${check.issues[0]?.message ?? 'invalid document'}`);
        return;
      }
      const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = portableFilename(doc.title);
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Export failed');
    }
  }, [doc]);

  // M9: production PDF/print output via the browser's own print engine — the
  // deterministic export is loaded in a hidden same-origin frame and printed,
  // so no new dependency and no server-side rendering is introduced.
  const doPrint = useCallback(async () => {
    setPrinting(true);
    try {
      const res = await fetch(`/api/presentations/${presentationId}/export`);
      if (!res.ok) throw new Error('Export failed');
      const url = URL.createObjectURL(await res.blob());
      const frame = document.createElement('iframe');
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1280px;height:720px;opacity:0;pointer-events:none;border:0';
      const cleanup = () => { URL.revokeObjectURL(url); frame.remove(); };
      frame.onload = () => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
        } catch {
          cleanup();
          alert('Printing was blocked. Use Export HTML and print from the file.');
          return;
        }
        setTimeout(cleanup, 60_000);
      };
      frame.src = url;
      document.body.appendChild(frame);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Print failed');
    } finally {
      setPrinting(false);
    }
  }, [presentationId]);

  // M5: import a canonical .r1presentation file. The file is re-validated with
  // the same parse + presentation gates as server state, then committed as ONE
  // undo step (Ctrl+Z returns to the deck that was open).
  const onImportFile = useCallback(async (f: File) => {
    setImportError(null);
    const res = await loadPortableFile(f);
    if (!res.ok) { setImportError(res.error); return; }
    if (!window.confirm(`Replace the current deck with "${res.title}"? You can undo this.`)) return;
    commitExternal(res.doc, 'Import .r1presentation');
    select({ slideId: res.doc.slides[0]?.id ?? null, elementIds: [] });
    saveNow();
  }, [commitExternal, select, saveNow]);

  // ── global shortcuts ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTextEditingTarget(e)) return;
      const hit = SHORTCUTS.find((s) => {
        try { return s.match(e); } catch { return false; }
      });
      if (!hit) return;
      const slide = doc.slides.find((s) => s.id === selection.slideId);
      const ids = selection.elementIds;
      switch (hit.id) {
        case 'undo': e.preventDefault(); undo(); return;
        case 'redo': e.preventDefault(); redo(); return;
        case 'duplicate':
          if (slide && ids.length) { e.preventDefault(); dispatch({ type: 'duplicate_element', label: 'Duplicate', payload: { slideId: slide.id, elementIds: ids } }); }
          return;
        case 'delete':
          if (slide && ids.length) { e.preventDefault(); dispatch({ type: 'remove_element', label: 'Delete', payload: { slideId: slide.id, elementIds: ids } }); }
          return;
        case 'lock':
          if (slide && ids.length) {
            e.preventDefault();
            const anyUnlocked = slide.elements.some((x) => ids.includes(x.id) && !x.locked);
            dispatch({ type: 'set_lock', label: anyUnlocked ? 'Lock' : 'Unlock', payload: { slideId: slide.id, elementIds: ids, locked: anyUnlocked } });
          }
          return;
        case 'hide':
          if (slide && ids.length) { e.preventDefault(); dispatch({ type: 'set_hidden', label: 'Hide', payload: { slideId: slide.id, elementIds: ids, hidden: true } }); }
          return;
        case 'forward':
          if (slide && ids.length === 1) { e.preventDefault(); dispatch({ type: 'set_layer', label: 'Bring forward', payload: { slideId: slide.id, elementId: ids[0], op: 'forward' } }); }
          return;
        case 'backward':
          if (slide && ids.length === 1) { e.preventDefault(); dispatch({ type: 'set_layer', label: 'Send backward', payload: { slideId: slide.id, elementId: ids[0], op: 'backward' } }); }
          return;
        case 'escape':
          if (ids.length) select({ slideId: selection.slideId, elementIds: [] });
          return;
        case 'select-all':
          if (slide) { e.preventDefault(); select({ slideId: slide.id, elementIds: slide.elements.filter((x) => !x.hidden).map((x) => x.id) }); }
          return;
        case 'group':
          if (slide && ids.length >= 2) { e.preventDefault(); dispatch({ type: 'group', label: 'Group', payload: { slideId: slide.id, elementIds: ids } }); }
          return;
        case 'copy':
          if (slide && ids.length) {
            e.preventDefault();
            const els = slide.elements.filter((x) => ids.includes(x.id)).map((x) => JSON.parse(JSON.stringify(x)));
            void navigator.clipboard?.writeText(JSON.stringify({ r1presentation: true, elements: els })).catch(() => {});
            (window as unknown as { __r1clip?: unknown }).__r1clip = els;
          }
          return;
        case 'paste': {
          // Text/image files handled by paste listener; this is element paste.
          const clip = (window as unknown as { __r1clip?: unknown[] }).__r1clip;
          if (slide && Array.isArray(clip) && clip.length) {
            e.preventDefault();
            const raw = clip as unknown as Array<Record<string, unknown>>;
            const copies: Array<Record<string, unknown>> = raw.map((c) => ({
              ...c,
              id: newId('el'),
              x: (typeof c.x === 'number' ? c.x : 96) + 24,
              y: (typeof c.y === 'number' ? c.y : 96) + 24,
            }));
            dispatch({
              type: 'apply_transaction', label: `Paste ${copies.length} element(s)`,
              payload: {
                slideId: slide.id,
                ops: copies.map((c) => ({
                  type: 'add_element', label: 'Paste',
                  payload: {
                    slideId: slide.id,
                    kind: typeof c.kind === 'string' ? c.kind : 'rect',
                    x: c.x, y: c.y, w: c.w, h: c.h, props: c,
                  },
                })),
              },
            });
          }
          return;
        }
        case 'nudge-up': case 'nudge-down': case 'nudge-left': case 'nudge-right': {
          if (slide && ids.length) {
            e.preventDefault();
            const step = e.shiftKey ? 10 : 1;
            const moves: Record<string, { x: number; y: number }> = {};
            for (const el of slide.elements) {
              if (!ids.includes(el.id) || el.locked) continue;
              moves[el.id] = {
                x: el.x + (hit.id === 'nudge-left' ? -step : hit.id === 'nudge-right' ? step : 0),
                y: el.y + (hit.id === 'nudge-up' ? -step : hit.id === 'nudge-down' ? step : 0),
              };
            }
            dispatch({ type: 'move_element', label: 'Nudge', payload: { slideId: slide.id, moves } });
          }
          return;
        }
        case 'prev-slide': case 'next-slide': {
          const i = doc.slides.findIndex((s) => s.id === selection.slideId);
          const n = hit.id === 'prev-slide' ? i - 1 : i + 1;
          if (doc.slides[n]) { e.preventDefault(); select({ slideId: doc.slides[n].id, elementIds: [] }); }
          return;
        }
        default:
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doc, selection, dispatch, undo, redo, select]);

  // ── image paste / file upload ──
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.files;
      if (!items || items.length === 0) return;
      const file = Array.from(items).find((f) => f.type.startsWith('image/'));
      if (!file || !selection.slideId) return;
      e.preventDefault();
      if (file.size > 6 * 1024 * 1024) { alert('Image is larger than 6 MB.'); return; }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      const slide = doc.slides.find((s) => s.id === selection.slideId);
      const selectedSlot = slide?.elements.find((x) => selection.elementIds.includes(x.id) && x.kind === 'image-slot');
      if (selectedSlot && slide) {
        dispatch({ type: 'fill_image_slot', label: 'Fill image slot', payload: { slideId: slide.id, elementId: selectedSlot.id, imageUrl: dataUrl } });
      } else {
        dispatch({
          type: 'add_element', label: 'Paste image',
          payload: { slideId: selection.slideId, kind: 'image', x: 200, y: 150, w: 480, h: 320, props: { imageUrl: dataUrl } },
        });
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [doc, selection, dispatch]);

  const uploadFor = useCallback(async (target: { kind: 'new' } | { kind: 'replace'; elementId: string }, f: File) => {
    if (!selection.slideId) return;
    if (f.size > 6 * 1024 * 1024) { alert('Image is larger than 6 MB.'); return; }
    const fd = new FormData();
    fd.append('file', f);
    const res = await fetch(`/api/presentations/${presentationId}/images`, { method: 'POST', body: fd });
    if (!res.ok) { alert('Upload failed'); return; }
    const { url } = await res.json();
    const slide = doc.slides.find((s) => s.id === selection.slideId);
    if (target.kind === 'replace' && slide) {
      const el = slide.elements.find((e) => e.id === target.elementId);
      if (el?.kind === 'image') {
        dispatch({ type: 'set_image_url', label: 'Replace image', payload: { slideId: slide.id, elementId: el.id, imageUrl: url } });
        return;
      }
      if (el?.kind === 'image-slot') {
        dispatch({ type: 'fill_image_slot', label: 'Fill image slot', payload: { slideId: slide.id, elementId: el.id, imageUrl: url } });
        return;
      }
    }
    dispatch({ type: 'add_element', label: 'Upload image', payload: { slideId: selection.slideId, kind: 'image', x: 200, y: 150, w: 480, h: 320, props: { imageUrl: url } } });
  }, [selection.slideId, presentationId, dispatch, doc.slides]);

  const onUploadFile = async (f: File) => {
    const target = replaceRef.current;
    replaceRef.current = null;
    await uploadFor(target ? { kind: 'replace', elementId: target.elementId } : { kind: 'new' }, f);
  };

  const studioCtx = useMemo<StudioContextValue>(() => ({
    presentationId,
    formatVersion: doc.schemaVersion ?? null,
    cropId,
    setCropId,
    uploadFor: (target, file) => uploadFor(target, file),
  }), [presentationId, doc.schemaVersion, cropId, uploadFor]);

  const doSnapshot = useCallback(async () => {
    try {
      await snapshotVersion(presentationId, `Manual checkpoint`);
      alert('Version saved.');
    } catch {
      alert('Could not save version.');
    }
  }, [presentationId]);

  return (
    <StudioContext.Provider value={studioCtx}>
    <div className="flex h-[calc(100vh-120px)] flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
      <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
        <input
          value={doc.title}
          onChange={(e) => dispatch({ type: 'update_title', label: 'Rename presentation', payload: { title: e.target.value } })}
          className="h-8 min-w-0 flex-1 rounded border border-transparent bg-transparent px-2 font-semibold hover:border-slate-300 dark:hover:border-slate-700"
          aria-label="Presentation title"
        />
        <span className="shrink-0 text-xs text-slate-400" aria-live="polite">
          {status === 'saving' ? 'Saving…' : status === 'error' ? 'Save failed' : lastSaved ? `Saved ${lastSaved}` : 'Local changes'}
        </span>
        <button onClick={saveNow} className="shrink-0 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">Save</button>
        <button onClick={doSnapshot} className="shrink-0 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700" title="Save a version checkpoint">Snapshot</button>
        <button onClick={() => fileRef.current?.click()} className="shrink-0 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">Upload image</button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onUploadFile(f); e.target.value = ''; }} />
        <button onClick={() => setPresenting(true)} className="shrink-0 rounded bg-slate-900 px-3 py-1 text-xs text-white dark:bg-slate-100 dark:text-slate-900">Present</button>
        <button onClick={doExport} disabled={exporting} className="shrink-0 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 disabled:opacity-50">{exporting ? 'Exporting…' : 'Export HTML'}</button>
        <button onClick={doPrint} disabled={printing} title="Print or save as PDF (one page per slide)" className="shrink-0 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 disabled:opacity-50">{printing ? 'Preparing…' : 'Print / PDF'}</button>
        <button onClick={downloadR1File} title="Download canonical .r1presentation state file" className="shrink-0 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">.r1p</button>
        <button onClick={() => importRef.current?.click()} title="Import a canonical .r1presentation state file" className="shrink-0 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">Import .r1p</button>
        <input ref={importRef} type="file" accept=".r1presentation.json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImportFile(f); e.target.value = ''; }} />
        {importError && <span className="shrink-0 text-xs text-rose-600" role="alert">{importError}</span>}
      </div>
      <Toolbar />
      <div className="grid min-h-0 flex-1 grid-cols-[220px_1fr_280px]">
        <aside className="min-h-0 overflow-hidden border-r border-slate-200 dark:border-slate-800">
          <SlideNavigator />
        </aside>
        <main className="min-h-0 min-w-0">
          <SlideCanvas />
        </main>
        <aside className="min-h-0 overflow-y-auto border-l border-slate-200 dark:border-slate-800">
          <div className="sticky top-0 flex gap-1 border-b border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-950">
            {(['inspect', 'agent', 'history'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setRightTab(t)}
                aria-pressed={rightTab === t}
                className={`flex-1 rounded-md px-2 py-1 text-xs font-semibold ${rightTab === t ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
              >
                {t === 'inspect' ? 'Inspector' : t === 'agent' ? '✨ Agent' : 'History'}
              </button>
            ))}
          </div>
          {rightTab === 'inspect' ? <Inspector /> : rightTab === 'agent' ? <AgentPanel /> : <VersionHistory />}
        </aside>
      </div>
      {presenting && <PresentOverlay onExit={() => setPresenting(false)} />}
    </div>
    </StudioContext.Provider>
  );
}

export function Studio({ presentationId, initial }: { presentationId: string; initial: Presentation }) {
  return (
    <PresentationStoreProvider initial={initial}>
      <Shell presentationId={presentationId} />
    </PresentationStoreProvider>
  );
}
