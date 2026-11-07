'use client';

// ─── Visual Editing: Selection overlay ───────────────────────────────────────
// Click-to-select + drag-to-move + corner-drag-to-resize over the rendered
// slide. Every change flows to the store as a patch-engine command — the
// overlay never mutates DOM or state directly.

import { useCallback, useEffect, useRef } from 'react';
import type { Command } from '@/lib/presentations/commands';
import type { RegistryEntry } from '@/lib/editing/element-registry';
import type { Slide } from '@/lib/presentations/schema';
import { buildMovePatch, buildResizePatch } from '@/lib/editing/patch-engine';

interface SelectionOverlayProps {
  /** CSS-pixel size of the rendered (scaled) stage. */
  stage: { w: number; h: number };
  /** Scale from slide space (1280x720) to CSS px. */
  scale: number;
  registry: RegistryEntry[];
  selectedId: string | null;
  slide: Slide | null;
  dispatch: (cmd: Command) => void;
  onSelect: (elementId: string | null) => void;
}

export function SelectionOverlay(props: SelectionOverlayProps) {
  const { stage, scale, registry, selectedId, slide, dispatch, onSelect } = props;
  const dragRef = useRef<{ mode: 'move' | 'resize'; startX: number; startY: number; el: import('@/lib/presentations/schema').PresentationElement } | null>(null);

  const selected = registry.find((r) => r.elementId === selectedId) ?? null;
  const selectedEl = slide?.elements.find((e) => e.id === selectedId) ?? null;

  const handlePointerDown = useCallback(
    (e: React.PointerEvent, entry: RegistryEntry) => {
      if (!entry.elementId || !slide) return;
      e.stopPropagation();
      onSelect(entry.elementId);
      const el = slide.elements.find((x) => x.id === entry.elementId);
      if (!el || (el as { locked?: boolean }).locked) return;
      dragRef.current = { mode: e.shiftKey ? 'resize' : 'move', startX: e.clientX, startY: e.clientY, el };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    [onSelect, slide]
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current || !slide) return;
      const { mode, startX, startY, el } = dragRef.current;
      const dx = (e.clientX - startX) / scale;
      const dy = (e.clientY - startY) / scale;
      if (mode === 'move') {
        const r = buildMovePatch(slide, el.id, el.x + dx, el.y + dy);
        if (r.ok) dispatch(r.commands[0]);
      } else {
        const r = buildResizePatch(slide, el.id, Math.max(10, el.w + dx), Math.max(10, el.h + dy));
        if (r.ok) dispatch(r.commands[0]);
      }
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
    <div
      style={{ position: 'absolute', inset: 0, width: stage.w, height: stage.h, pointerEvents: 'none', zIndex: 50 }}
      onPointerDown={() => onSelect(null)}
    >
      {registry.map((entry) => {
        if (!entry.rect || !entry.elementId) return null;
        const isSelected = entry.elementId === selectedId;
        return (
          <div
            key={entry.elementId}
            data-testid={`sel-${entry.elementId}`}
            onPointerDown={(e) => handlePointerDown(e, entry)}
            style={{
              position: 'absolute',
              left: entry.rect.x * scale,
              top: entry.rect.y * scale,
              width: entry.rect.w * scale,
              height: entry.rect.h * scale,
              pointerEvents: 'auto',
              outline: isSelected ? '2px solid #2563eb' : '1px dashed transparent',
              boxSizing: 'border-box',
            }}
          />
        );
      })}
      {selected?.rect && selectedEl && (
        <div
          data-testid="resize-handle"
          style={{
            position: 'absolute',
            left: (selectedEl.x + selectedEl.w) * scale - 6,
            top: (selectedEl.y + selectedEl.h) * scale - 6,
            width: 12,
            height: 12,
            background: '#2563eb',
            borderRadius: 2,
            pointerEvents: 'auto',
            cursor: 'nwse-resize',
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            dragRef.current = { mode: 'resize', startX: e.clientX, startY: e.clientY, el: selectedEl };
          }}
        />
      )}
    </div>
  );
}
