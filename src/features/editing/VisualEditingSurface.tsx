'use client';

// ─── Visual Editing: surface wrapper ─────────────────────────────────────────
// Mounted around <SlideCanvas/> in Studio. Canvas keeps doing its own
// selection/drag/text-edit work; this surface adds:
//  - a selection outline (canonical geometry × measured scale),
//  - a point is the resize handle (corner drag → resize_element),
//  - the right-click context menu (EditContextMenu).
// Every mutation is a patch-engine command through the shared store —
// undo/redo/autosave/persistence are inherited.
//
// Outline geometry comes from canonical document coords, so it stays correct
// even when registry discovery has no DOM id for an element.

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePresentationStore } from '@/features/presentations/store';
import type { PresentationElement } from '@/lib/presentations/schema';
import { buildResizePatch } from '@/lib/editing/patch-engine';
import { EditContextMenu } from './EditContextMenu';

export function VisualEditingSurface({ children }: { children: React.ReactNode }) {
  const { doc, selection, dispatch, readOnly } = usePresentationStore();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  // Measure the stage: scale = cssWidth / 1280.
  useEffect(() => {
    const root = wrapRef.current;
    if (!root) return;
    const update = () => {
      const r = root.getBoundingClientRect();
      if (r.width > 0) setScale(r.width / 1280);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(root);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  const slide = selection.slideId ? doc.slides.find((s) => s.id === selection.slideId) ?? null : null;
  const selectedId = selection.elementIds[0] ?? null;
  const el = slide && selectedId ? slide.elements.find((e) => e.id === selectedId) ?? null : null;
  const locked = !!(el as { locked?: boolean } | undefined)?.locked;

  const dragRef = useRef<{ startX: number; startY: number; el: PresentationElement } | null>(null);
  const onHandleDown = useCallback(
    (e: React.PointerEvent) => {
      e.stopPropagation();
      if (!el || locked || readOnly) return;
      dragRef.current = { startX: e.clientX, startY: e.clientY, el };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    [el, locked, readOnly]
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current || !slide) return;
      const { startX, startY, el: target } = dragRef.current;
      const dx = (e.clientX - startX) / scale;
      const dy = (e.clientY - startY) / scale;
      const r = buildResizePatch(slide, target.id, Math.max(10, target.w + dx), Math.max(10, target.h + dy));
      if (r.ok) r.commands.forEach(dispatch);
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dispatch, scale, slide]);

  return (
    <div ref={wrapRef} style={{ position: 'relative', width: '100%', height: '100%' }}>
      <EditContextMenu slide={slide} selectedId={selectedId} dispatch={dispatch} readOnly={readOnly}>
        {children}
      </EditContextMenu>
      {/* Selection outline + resize handle (pointer-events none except handle) */}
      {el && slide && (
        <div
          data-testid="ve-outline"
          style={{
            position: 'absolute',
            left: el.x * scale,
            top: el.y * scale,
            width: el.w * scale,
            height: el.h * scale,
            outline: '2px solid #2563eb',
            outlineOffset: 1,
            pointerEvents: 'none',
            zIndex: 60,
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {!locked && !readOnly && (
            <div
              data-testid="ve-resize-handle"
              onPointerDown={onHandleDown}
              style={{
                position: 'absolute',
                right: -7,
                bottom: -7,
                width: 14,
                height: 14,
                background: '#2563eb',
                borderRadius: 3,
                cursor: 'nwse-resize',
                pointerEvents: 'auto',
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

// Re-export for callers that want the scale-aware panel pairing.
export { VisualEditingSurface as default };
