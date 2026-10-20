// ─── R1 Presentation Studio: slide filmstrip ────────────────────────────────
// Far-left navigation: one compact, memoised thumbnail per slide in canonical
// order, with the current slide marked and any agent-edited slide briefly
// acknowledged. It reads the presentation store only — there is no second slide
// model — and every action dispatches the same commands the editor already used.

'use client';

import React, { memo } from 'react';
import { usePresentationStore } from './store';
import type { PresentationElement, Slide } from '@/lib/presentations/schema';
import { slideSourceScope } from '@/lib/presentations/custom-code';
import { ToolButton } from './editor-ui';
import { useI18n } from '@/lib/i18n/provider';
import { ConfirmDialog, useConfirm } from '@/components/ui/useConfirm';
import { cn } from '@/lib/utils';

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
      className="relative block w-full overflow-hidden rounded-[3px] bg-white"
      style={{ aspectRatio: `${SLIDE_W} / ${SLIDE_H}`, background: slide.background?.fill ?? '#fff' }}
    >
      {slide.source && (
        <span
          style={{
            position: 'absolute', inset: 0, overflow: 'hidden',
            pointerEvents: 'none', containerType: 'inline-size',
          }}
        >
          <style>{slide.source.css}</style>
          {/* Real scene pixels, scaled to the thumb: a 1280×720 stage shrunk
              by container width. Falls back to a cropped view where container
              queries are unsupported. */}
          <span
            className={slideSourceScope(slide.id)}
            style={{
              display: 'block', width: SLIDE_W, height: SLIDE_H,
              transformOrigin: 'top left', transform: 'scale(calc(100cqw / 1280px))',
            }}
            dangerouslySetInnerHTML={{ __html: slide.source.html }}
          />
        </span>
      )}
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

interface SlideRowProps {
  slide: Slide;
  index: number;
  total: number;
  active: boolean;
  flashing: boolean;
  onSelect: () => void;
  onReorder: (toIndex: number) => void;
  onDuplicate: () => void;
  onToggleHidden: () => void;
  onDelete: () => void;
}

const SlideRow = memo(function SlideRow({
  slide, index, total, active, flashing, onSelect, onReorder, onDuplicate, onToggleHidden, onDelete,
}: SlideRowProps) {
  const { t } = useI18n();
  return (
    <li data-slide-id={slide.id} data-slide-index={index + 1} data-active={active} data-flash={flashing || undefined}>
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onSelect(); } }}
        className={cn(
          'group block w-full cursor-pointer rounded-[6px] border p-1 text-start transition-colors duration-100',
          active
            ? 'border-slate-900 bg-slate-50 dark:border-slate-100 dark:bg-slate-800'
            : 'border-transparent hover:border-slate-200 hover:bg-slate-50 dark:hover:border-slate-800 dark:hover:bg-slate-900',
          flashing && 'border-emerald-500 bg-emerald-50 dark:border-emerald-400 dark:bg-emerald-950/40',
        )}
        aria-label={`${t('studio.filmstrip.aria', { n: index + 1 })}${slide.name ? `: ${slide.name}` : ''}`}
        aria-pressed={active}
        aria-current={active ? 'true' : undefined}
      >
        <span className="mb-1 flex items-center gap-1">
          <span className={cn('w-4 shrink-0 text-center text-[10px] tabular-nums', active ? 'font-semibold text-slate-900 dark:text-slate-100' : 'text-slate-400')}>
            {index + 1}
          </span>
          <span className={cn('min-w-0 flex-1 truncate text-[11px]', active ? 'font-medium text-slate-900 dark:text-slate-100' : 'text-slate-500')}>
            {slide.name || t('studio.filmstrip.untitled')}
          </span>
          {slide.hidden && (
            <span className="shrink-0 text-[9px] font-medium uppercase tracking-wide text-slate-400">{t('studio.filmstrip.hidden')}</span>
          )}
        </span>
        <SlideThumb slide={slide} />
        {/* Row actions appear on hover so the strip stays quiet at rest. There
            is no hover on a phone, so below `md` they are always visible —
            reorder, duplicate, hide and delete must stay reachable there. */}
        <span
          className="mt-0.5 flex items-center justify-end gap-0.5 opacity-0 transition-opacity duration-100 group-hover:opacity-100 group-focus-within:opacity-100 max-md:opacity-100"
          onClick={(ev) => ev.stopPropagation()}
        >
          <ToolButton label={t('studio.filmstrip.moveUp')} size="xs" iconOnly disabled={index === 0} onClick={() => onReorder(Math.max(0, index - 1))} icon={<ArrowGlyph dir="up" />} />
          <ToolButton label={t('studio.filmstrip.moveDown')} size="xs" iconOnly disabled={index === total - 1} onClick={() => onReorder(index + 1)} icon={<ArrowGlyph dir="down" />} />
          <ToolButton label={t('studio.filmstrip.duplicate')} size="xs" onClick={onDuplicate}>{t('studio.filmstrip.duplicateShort')}</ToolButton>
          <ToolButton label={t(slide.hidden ? 'studio.filmstrip.show' : 'studio.filmstrip.hide')} size="xs" onClick={onToggleHidden}>
            {t(slide.hidden ? 'studio.filmstrip.showShort' : 'studio.filmstrip.hideShort')}
          </ToolButton>
          <ToolButton label={t('studio.filmstrip.delete')} size="xs" iconOnly variant="danger" onClick={onDelete} icon={<TrashGlyph />} />
        </span>
      </div>
    </li>
  );
});

export function SlideNavigator({ onNavigate }: { onNavigate?: () => void }) {
  const { doc, selection, select, dispatch, flashSlideId } = usePresentationStore();
  const { t } = useI18n();
  const { open, dialogProps, confirm, close } = useConfirm();
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="slide-filmstrip">
      <div className="flex h-8 shrink-0 items-center justify-between gap-1 border-b border-slate-200 px-2 dark:border-slate-800">
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
          {t('studio.filmstrip.title')} · {doc.slides.length}
        </span>
        <ToolButton
          label={t('studio.filmstrip.add')}
          size="xs"
          variant="subtle"
          onClick={() => dispatch({ type: 'create_slide', label: 'Add slide', payload: { afterSlideId: selection.slideId } })}
          icon={<PlusGlyph />}
        />
      </div>
      <ol
        className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-1.5 py-1.5"
        data-testid="filmstrip-list"
        aria-label={t('studio.filmstrip.list')}
      >
        {doc.slides.map((s, i) => (
          <SlideRow
            key={s.id}
            slide={s}
            index={i}
            total={doc.slides.length}
            active={s.id === selection.slideId}
            flashing={s.id === flashSlideId}
            onSelect={() => {
              select({ slideId: s.id, elementIds: [] });
              // On a phone the filmstrip is a slide-over: choosing a slide is
              // the signal that the drawer has done its job.
              onNavigate?.();
            }}
            onReorder={(toIndex) => dispatch({ type: 'reorder_slide', label: 'Move slide', payload: { slideId: s.id, toIndex } })}
            onDuplicate={() => dispatch({ type: 'duplicate_slide', label: 'Duplicate slide', payload: { slideId: s.id } })}
            onToggleHidden={() => dispatch({ type: 'toggle_slide_hidden', label: s.hidden ? 'Show slide' : 'Hide slide', payload: { slideId: s.id, hidden: !s.hidden } })}
            onDelete={() => {
              confirm({
                title: t('studio.filmstrip.delete'),
                message: t('studio.filmstrip.confirmDelete', { n: i + 1 }),
                confirmLabel: t('common.delete'),
                destructive: true,
                onConfirm: () => dispatch({ type: 'delete_slide', label: 'Delete slide', payload: { slideId: s.id } }),
              });
            }}
          />
        ))}
      </ol>
      <ConfirmDialog {...dialogProps} open={open} onCancel={close} />
    </div>
  );
}

function ArrowGlyph({ dir }: { dir: 'up' | 'down' }) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={dir === 'down' ? { transform: 'rotate(180deg)' } : undefined}>
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}

function PlusGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function TrashGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13" />
    </svg>
  );
}
