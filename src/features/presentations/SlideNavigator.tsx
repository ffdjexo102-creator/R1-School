// ─── R1 Presentation Studio: slide navigator (M1) ────────────────────────────
'use client';

import React from 'react';
import { usePresentationStore } from './store';

export function SlideNavigator() {
  const { doc, selection, select, dispatch } = usePresentationStore();
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-3 py-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Slides · {doc.slides.length}</span>
        <button
          onClick={() => dispatch({ type: 'create_slide', label: 'Add slide', payload: { afterSlideId: selection.slideId } })}
          className="rounded bg-slate-900 px-2 py-1 text-xs text-white dark:bg-slate-100 dark:text-slate-900"
        >
          + Slide
        </button>
      </div>
      <ol className="flex-1 space-y-2 overflow-y-auto px-3 pb-3">
        {doc.slides.map((s, i) => {
          const active = s.id === selection.slideId;
          return (
            <li key={s.id}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => select({ slideId: s.id, elementIds: [] })}
                onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') select({ slideId: s.id, elementIds: [] }); }}
                className={`block w-full cursor-pointer rounded-lg border p-2 text-left ${active ? 'border-slate-900 ring-1 ring-slate-900 dark:border-slate-100' : 'border-slate-200 dark:border-slate-800'}`}
                aria-label={`Slide ${i + 1}${s.name ? `: ${s.name}` : ''}`}
                aria-pressed={active}
              >
                <span className="mb-1 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-semibold">{i + 1}{s.name ? ` · ${s.name}` : ''}</span>
                  {s.hidden && <span>hidden</span>}
                </span>
                <span
                  className="relative block w-full overflow-hidden rounded bg-white"
                  style={{ aspectRatio: '16 / 9', background: s.background?.fill ?? '#fff' }}
                >
                  {[...s.elements].sort((a, b) => a.layerIndex - b.layerIndex).filter((e) => !e.hidden).map((e) => (
                    <span
                      key={e.id}
                      style={{
                        position: 'absolute',
                        left: `${(e.x / 1280) * 100}%`,
                        top: `${(e.y / 720) * 100}%`,
                        width: `${(e.w / 1280) * 100}%`,
                        height: `${(e.h / 720) * 100}%`,
                        background: e.kind.includes('chart') || e.kind === 'timeline' || e.kind === 'table' ? '#dbeafe'
                          : e.kind === 'image' || e.kind === 'image-slot' ? '#e0e7ff'
                          : e.appearance?.fill ?? '#e5e7eb',
                        borderRadius: 2,
                      }}
                    />
                  ))}
                </span>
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
