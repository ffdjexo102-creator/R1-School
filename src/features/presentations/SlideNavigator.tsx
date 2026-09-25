// ─── R1 Presentation Studio: slide filmstrip (workspace layout) ───────────────
// Far-left navigation surface: one compact, memoised thumbnail per slide in
// canonical order, with the selected slide marked. It reads the presentation
// store only — there is no second slide model — and every action dispatches the
// same commands the editor already used.

'use client';

import React, { memo } from 'react';
import { usePresentationStore } from './store';
import type { PresentationElement, Slide } from '@/lib/presentations/schema';

const SLIDE_W = 1280;
const SLIDE_H = 720;

/** Cheap, deterministic per-kind tone so a thumbnail reads like its slide. */
function tone(el: PresentationElement): string {
  if (el.kind === 'image' || el.kind === 'image-slot' || el.kind === 'media-frame') return '#c7d2fe';
  if (el.kind.endsWith('-chart')) return '#bfdbfe';
  if (el.kind === 'table') return '#cffafe';
  if (el.kind === 'timeline') return '#bbf7d0';
  if (el.kind === 'flowchart' || el.kind === 'diagram-node' || el.kind === 'diagram-connector') return '#e9d5ff';
  if (el.kind === 'line' || el.kind === 'arrow' || el.kind === 'divider') return '#94a3b8';
  if (el.kind === 'rect' || el.kind === 'rounded-rect' || el.kind === 'circle' || el.kind === 'ellipse' || el.kind === 'polygon') {
    return el.appearance?.fill ?? '#e5e7eb';
  }
  return '#e2e8f0';
}

const SlideThumb = memo(function SlideThumb({ slide }: { slide: Slide }) {
  return (
    <span
      className="relative block w-full overflow-hidden rounded bg-white"
      style={{ aspectRatio: `${SLIDE_W} / ${SLIDE_H}`, background: slide.background?.fill ?? '#fff' }}
    >
      {[...slide.elements]
        .sort((a, b) => a.layerIndex - b.layerIndex)
        .filter((e) => !e.hidden)
        .map((e) => (
          <span
            key={e.id}
            style={{
              position: 'absolute',
              left: `${(e.x / SLIDE_W) * 100}%`,
              top: `${(e.y / SLIDE_H) * 100}%`,
              width: `${(e.w / SLIDE_W) * 100}%`,
              height: `${(e.h / SLIDE_H) * 100}%`,
              background: tone(e),
              borderRadius: 2,
              transform: e.rotation ? `rotate(${e.rotation}deg)` : undefined,
            }}
          />
        ))}
    </span>
  );
});

export function SlideNavigator() {
  const { doc, selection, select, dispatch } = usePresentationStore();
  return (
    <div className="flex h-full flex-col" data-testid="slide-filmstrip">
      <div className="flex items-center justify-between px-2 py-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Slides · {doc.slides.length}</span>
        <button
          onClick={() => dispatch({ type: 'create_slide', label: 'Add slide', payload: { afterSlideId: selection.slideId } })}
          className="rounded bg-slate-900 px-2 py-1 text-xs text-white dark:bg-slate-100 dark:text-slate-900"
        >
          + Slide
        </button>
      </div>
      <ol
        className="flex-1 space-y-2 px-2 pb-3"
        style={{ overflowY: 'auto' }}
        data-testid="filmstrip-list"
      >
        {doc.slides.map((s, i) => {
          const active = s.id === selection.slideId;
          return (
            <li key={s.id} data-slide-id={s.id} data-slide-index={i + 1} data-active={active}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => select({ slideId: s.id, elementIds: [] })}
                onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') select({ slideId: s.id, elementIds: [] }); }}
                className={`block w-full cursor-pointer rounded-lg border p-1.5 text-left transition-colors ${active ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900 dark:border-slate-100 dark:bg-slate-800' : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800'}`}
                aria-label={`Slide ${i + 1}${s.name ? `: ${s.name}` : ''}`}
                aria-pressed={active}
                aria-current={active ? 'true' : undefined}
              >
                <span className="mb-1 flex items-center justify-between gap-1 text-[11px] text-slate-500">
                  <span className="truncate font-semibold">{i + 1}{s.name ? ` · ${s.name}` : ''}</span>
                  {s.hidden && <span className="shrink-0 text-[10px] uppercase">hidden</span>}
                </span>
                <SlideThumb slide={s} />
                <span className="mt-1 flex flex-wrap gap-1" onClick={(ev) => ev.stopPropagation()}>
                  <button
                    onClick={() => dispatch({ type: 'reorder_slide', label: 'Move slide up', payload: { slideId: s.id, toIndex: Math.max(0, i - 1) } })}
                    disabled={i === 0}
                    className="rounded px-1 text-[11px] text-slate-400 hover:text-slate-700 disabled:opacity-30"
                    title="Move slide up"
                  >
                    ↑
                  </button>
                  <button
                    onClick={() => dispatch({ type: 'reorder_slide', label: 'Move slide down', payload: { slideId: s.id, toIndex: i + 1 } })}
                    disabled={i === doc.slides.length - 1}
                    className="rounded px-1 text-[11px] text-slate-400 hover:text-slate-700 disabled:opacity-30"
                    title="Move slide down"
                  >
                    ↓
                  </button>
                  <button
                    onClick={() => dispatch({ type: 'duplicate_slide', label: 'Duplicate slide', payload: { slideId: s.id } })}
                    className="rounded px-1 text-[11px] text-slate-400 hover:text-slate-700"
                    title="Duplicate slide"
                  >
                    Duplicate
                  </button>
                  <button
                    onClick={() => dispatch({ type: 'toggle_slide_hidden', label: s.hidden ? 'Show slide' : 'Hide slide', payload: { slideId: s.id, hidden: !s.hidden } })}
                    className="rounded px-1 text-[11px] text-slate-400 hover:text-slate-700"
                    title={s.hidden ? 'Show slide' : 'Hide slide (skipped in presentation)'}
                  >
                    {s.hidden ? 'Show' : 'Hide'}
                  </button>
                  <button
                    onClick={() => { if (confirm(`Delete slide ${i + 1}?`)) dispatch({ type: 'delete_slide', label: 'Delete slide', payload: { slideId: s.id } }); }}
                    className="rounded px-1 text-[11px] text-slate-400 hover:text-red-600"
                    title="Delete slide"
                  >
                    Delete
                  </button>
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
