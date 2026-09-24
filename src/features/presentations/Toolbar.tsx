// ─── R1 Presentation Studio: insert + arrange toolbar (M1) ───────────────────
'use client';

import React, { useState } from 'react';
import { listComponentDefs } from '@/lib/presentations/registry';
import type { ComponentKind } from '@/lib/presentations/schema';
import { usePresentationStore } from './store';

export function Toolbar() {
  const { selection, dispatch, undo, redo, canUndo, canRedo } = usePresentationStore();
  const [menu, setMenu] = useState<string | null>(null);
  const defs = listComponentDefs();
  const cats = ['text', 'shape', 'media', 'data', 'chrome', 'diagram'] as const;

  const insert = (kind: ComponentKind) => {
    if (!selection.slideId) return;
    dispatch({
      type: 'add_element',
      label: `Insert ${kind}`,
      payload: { slideId: selection.slideId, kind, x: 160 + Math.floor(Math.random() * 120), y: 140 + Math.floor(Math.random() * 80) },
    });
    setMenu(null);
  };

  const btn = 'rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40';

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
      {cats.map((c) => (
        <div key={c} className="relative">
          <button className={btn} onClick={() => setMenu(menu === c ? null : c)}>+ {c}</button>
          {menu === c && (
            <div className="absolute left-0 top-8 z-30 w-52 rounded-lg border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              {defs.filter((d) => d.category === c).map((d) => (
                <button key={d.kind} onClick={() => insert(d.kind)} className="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800">
                  {d.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />
      <button className={btn} disabled={!canUndo} onClick={undo}>Undo</button>
      <button className={btn} disabled={!canRedo} onClick={redo}>Redo</button>
      <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />
      <button
        className={btn}
        title="Group (Ctrl+G)"
        aria-label="Group selected elements"
        disabled={selection.elementIds.length < 2}
        onClick={() => selection.slideId && dispatch({ type: 'group', label: 'Group', payload: { slideId: selection.slideId, elementIds: selection.elementIds } })}
      >
        Group
      </button>
      <button
        className={btn}
        title="Stack horizontally"
        aria-label="Stack horizontally"
        disabled={selection.elementIds.length < 2}
        onClick={() => selection.slideId && dispatch({ type: 'stack', label: 'Stack horizontally', payload: { slideId: selection.slideId, elementIds: selection.elementIds, direction: 'row', gap: 16, align: 'start' } })}
      >
        Stack →
      </button>
      <button
        className={btn}
        title="Stack vertically"
        aria-label="Stack vertically"
        disabled={selection.elementIds.length < 2}
        onClick={() => selection.slideId && dispatch({ type: 'stack', label: 'Stack vertically', payload: { slideId: selection.slideId, elementIds: selection.elementIds, direction: 'column', gap: 16, align: 'start' } })}
      >
        Stack ↓
      </button>
      <button
        className={btn}
        disabled={selection.elementIds.length === 0}
        onClick={() => selection.slideId && dispatch({ type: 'duplicate_element', label: 'Duplicate', payload: { slideId: selection.slideId, elementIds: selection.elementIds } })}
      >
        Duplicate
      </button>
      <button
        className={btn}
        disabled={selection.elementIds.length === 0}
        onClick={() => selection.slideId && dispatch({ type: 'remove_element', label: 'Delete', payload: { slideId: selection.slideId, elementIds: selection.elementIds } })}
      >
        Delete
      </button>
    </div>
  );
}
