// ─── R1 Presentation Studio: align / distribute / stack grid ─────────────────
// One grid, two consumers: the properties panel and the Align tool panel.
// Localised here so both surfaces always read the same words.

'use client';

import React from 'react';
import { AlignHorizontalJustifyCenter } from 'lucide-react';
import { usePresentationStore } from './store';
import { useI18n, type MessageKey } from '@/lib/i18n/provider';
import { ToolButton } from './editor-ui';

type AlignOp = 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom';

const ALIGN_TITLES: Record<AlignOp, MessageKey> = {
  left: 'studio.align.left',
  'center-h': 'studio.align.centerH',
  right: 'studio.align.right',
  top: 'studio.align.top',
  'center-v': 'studio.align.centerV',
  bottom: 'studio.align.bottom',
};

export function AlignIcon({ d }: { d: string }) {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function AlignmentGrid({ slideId, ids }: { slideId: string; ids: string[] }) {
  const { doc, dispatch } = usePresentationStore();
  const { t } = useI18n();
  const slide = doc.slides.find((s) => s.id === slideId);
  const centreOnSlide = (): Record<string, { x: number; y: number }> => {
    const moves: Record<string, { x: number; y: number }> = {};
    for (const e of slide?.elements ?? []) {
      if (!ids.includes(e.id) || e.locked) continue;
      moves[e.id] = { x: Math.round(640 - e.w / 2), y: Math.round(360 - e.h / 2) };
    }
    return moves;
  };
  const boxes: { op: AlignOp; icon: React.ReactNode }[] = [
    { op: 'left', icon: <AlignIcon d="M1 1h3v14H1zM6 4h3v8H6z" /> },
    { op: 'center-h', icon: <AlignIcon d="M3.5 1h3v14h-3zM1 4h8v8H1z" /> },
    { op: 'right', icon: <AlignIcon d="M6 1h3v14H6zM1 4h3v8H1z" /> },
    { op: 'top', icon: <AlignIcon d="M1 1h14v3H1zM4 6h8v3H4z" /> },
    { op: 'center-v', icon: <AlignIcon d="M1 3.5h14v3H1zM4 1h8v8H4z" /> },
    { op: 'bottom', icon: <AlignIcon d="M1 6h14v3H1zM4 1h8v3H4z" /> },
  ];
  const distH = t('studio.align.distH');
  const distV = t('studio.align.distV');
  const stackRow = t('studio.align.stackRow');
  const stackCol = t('studio.align.stackCol');
  const centre = t('studio.align.centre');
  return (
    <div className="grid grid-cols-3 gap-1">
      {boxes.map((b) => {
        const title = t(ALIGN_TITLES[b.op]);
        return (
          <ToolButton
            key={b.op}
            label={title}
            iconOnly
            tip="top"
            onClick={() => dispatch({ type: 'align', label: title, payload: { slideId, elementIds: ids, op: b.op } })}
            icon={b.icon}
          />
        );
      })}
      <ToolButton
        label={distH}
        iconOnly
        tip="top"
        disabled={ids.length < 3}
        icon={<AlignIcon d="M1 1v14M15 1v14M7 4h2v8H7z" />}
        onClick={() => dispatch({ type: 'distribute', label: distH, payload: { slideId, elementIds: ids, orientation: 'horizontal' } })}
      />
      <ToolButton
        label={distV}
        iconOnly
        tip="top"
        disabled={ids.length < 3}
        icon={<AlignIcon d="M1 1h14M1 15h14M4 7h8v2H4z" />}
        onClick={() => dispatch({ type: 'distribute', label: distV, payload: { slideId, elementIds: ids, orientation: 'vertical' } })}
      />
      <ToolButton
        label={stackRow}
        iconOnly
        tip="top"
        disabled={ids.length < 2}
        icon={<AlignIcon d="M1 3h4v10H1zM11 3h4v10h-4zM6 7h4v2H6z" />}
        onClick={() => dispatch({ type: 'stack', label: stackRow, payload: { slideId, elementIds: ids, direction: 'row', gap: 16, align: 'start' } })}
      />
      <ToolButton
        label={stackCol}
        iconOnly
        tip="top"
        disabled={ids.length < 2}
        icon={<AlignIcon d="M3 1h10v4H3zM3 11h10v4H3zM7 6h2v4H7z" />}
        onClick={() => dispatch({ type: 'stack', label: stackCol, payload: { slideId, elementIds: ids, direction: 'column', gap: 16, align: 'start' } })}
      />
      <ToolButton
        label={centre}
        iconOnly
        tip="top"
        icon={<AlignHorizontalJustifyCenter size={13} aria-hidden="true" />}
        onClick={() => dispatch({ type: 'move_element', label: centre, payload: { slideId, moves: centreOnSlide() } })}
      />
      <span />
    </div>
  );
}
