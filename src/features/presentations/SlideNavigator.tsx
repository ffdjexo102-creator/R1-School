// ─── R1 Presentation Studio: slide filmstrip ────────────────────────────────
// Far-left navigation: one compact, memoised thumbnail per slide in canonical
// order, with the current slide marked and any agent-edited slide briefly
// acknowledged. It reads the presentation store only — there is no second slide
// model — and every action dispatches the same commands the editor already used.

'use client';

import React, { memo, useMemo } from 'react';
import { Copy, Eye, EyeOff } from 'lucide-react';
import { usePresentationStore } from './store';
import type { Slide } from '@/lib/presentations/schema';
import { ElementView, SlideSourceView } from './ElementView';
import { STAGE_BASELINE_CLASS, STAGE_BASELINE_CSS, stageCssVars } from '@/lib/presentations/stage-baseline';
import { ToolButton } from './editor-ui';
import { useI18n } from '@/lib/i18n/provider';
import { ConfirmDialog, useConfirm } from '@/components/ui/useConfirm';
import { cn } from '@/lib/utils';

const SLIDE_W = 1280;
const SLIDE_H = 720;

const SlideThumb = memo(function SlideThumb({ slide, cssVars }: { slide: Slide; cssVars: Record<string, string> }) {
  return (
    <span
      className="relative block w-full overflow-hidden rounded-[3px] bg-white"
      style={{ aspectRatio: `${SLIDE_W} / ${SLIDE_H}`, background: slide.background?.fill ?? '#fff' }}
    >
      {/* Exactly the canvas layering at thumbnail scale: the shared stage
          baseline (colour + fonts), the authored scene, then the native
          elements via the SAME `ElementView` the editor and Present use.
          Thumbnails used to paint native elements as flat per-kind blocks,
          so the filmstrip disagreed with the slide it represented. */}
      <span
        style={{
          position: 'absolute', inset: 0, overflow: 'hidden',
          pointerEvents: 'none', containerType: 'inline-size',
          ...cssVars,
        }}
      >
        <style>{STAGE_BASELINE_CSS}</style>
        <span
          className={STAGE_BASELINE_CLASS}
          style={{
            display: 'block', position: 'relative', width: SLIDE_W, height: SLIDE_H,
            transformOrigin: 'top left', transform: 'scale(calc(100cqw / 1280px))',
          }}
        >
          <SlideSourceView slide={slide} />
          {[...slide.elements]
            .sort((a, b) => a.layerIndex - b.layerIndex)
            .filter((e) => !e.hidden)
            .map((e) => (
              <span
                key={e.id}
                style={{
                  position: 'absolute',
                  left: e.x,
                  top: e.y,
                  width: e.w,
                  height: e.h,
                  transform: e.rotation ? `rotate(${e.rotation}deg)` : undefined,
                }}
              >
                <ElementView el={e} />
              </span>
            ))}
        </span>
      </span>
    </span>
  );
});

interface SlideRowProps {
  slide: Slide;
  index: number;
  total: number;
  active: boolean;
  flashing: boolean;
  cssVars: Record<string, string>;
  onSelect: () => void;
  onReorder: (toIndex: number) => void;
  onDuplicate: () => void;
  onToggleHidden: () => void;
  onDelete: () => void;
}

const SlideRow = memo(function SlideRow({
  slide, index, total, active, flashing, cssVars, onSelect, onReorder, onDuplicate, onToggleHidden, onDelete,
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
          'group block w-full cursor-pointer rounded-[var(--radius-element,6px)] border p-1 text-start transition-colors duration-100',
          active
            ? 'border-[var(--color-accent)] bg-[var(--color-background-surface)]'
            : 'border-transparent hover:border-[var(--color-border)] hover:bg-[var(--color-background-hover)]',
          flashing && 'border-[var(--color-border-success)] bg-[var(--color-success-muted)]',
        )}
        aria-label={`${t('studio.filmstrip.aria', { n: index + 1 })}${slide.name ? `: ${slide.name}` : ''}`}
        aria-pressed={active}
        aria-current={active ? 'true' : undefined}
      >
        <span className="mb-1 flex items-center gap-1">
          <span className={cn('w-4 shrink-0 text-center text-[10px] tabular-nums', active ? 'font-semibold text-[var(--color-text-primary)]' : 'text-[var(--color-text-disabled)]')}>
            {index + 1}
          </span>
          <span className={cn('min-w-0 flex-1 truncate text-[11px]', active ? 'font-medium text-[var(--color-text-primary)]' : 'text-[var(--color-text-secondary)]')}>
            {slide.name || t('studio.filmstrip.untitled')}
          </span>
          {slide.hidden && (
            <span className="shrink-0 text-[9px] font-medium uppercase tracking-wide text-[var(--color-text-disabled)]">{t('studio.filmstrip.hidden')}</span>
          )}
        </span>
        <SlideThumb slide={slide} cssVars={cssVars} />
        {/* Row actions appear on hover so the strip stays quiet at rest. There
            is no hover on a phone, so below `md` they are always visible —
            reorder, duplicate, hide and delete must stay reachable there. */}
        <span
          className="mt-1 flex items-center justify-between gap-0.5 opacity-0 transition-opacity duration-100 group-hover:opacity-100 group-focus-within:opacity-100 max-md:opacity-100"
          onClick={(ev) => ev.stopPropagation()}
        >
          <span className="flex items-center gap-0.5">
            <ToolButton label={t('studio.filmstrip.moveUp')} size="xs" iconOnly disabled={index === 0} onClick={() => onReorder(Math.max(0, index - 1))} icon={<ArrowGlyph dir="up" />} />
            <ToolButton label={t('studio.filmstrip.moveDown')} size="xs" iconOnly disabled={index === total - 1} onClick={() => onReorder(index + 1)} icon={<ArrowGlyph dir="down" />} />
          </span>
          <span className="flex items-center gap-0.5">
            <ToolButton
              label={t('studio.filmstrip.duplicate')}
              size="xs"
              iconOnly
              onClick={onDuplicate}
              icon={<Copy size={12} strokeWidth={1.9} aria-hidden="true" />}
            />
            <ToolButton
              label={t(slide.hidden ? 'studio.filmstrip.show' : 'studio.filmstrip.hide')}
              size="xs"
              iconOnly
              onClick={onToggleHidden}
              icon={
                slide.hidden
                  ? <Eye size={12} strokeWidth={1.9} aria-hidden="true" />
                  : <EyeOff size={12} strokeWidth={1.9} aria-hidden="true" />
              }
            />
            <ToolButton label={t('studio.filmstrip.delete')} size="xs" iconOnly variant="danger" onClick={onDelete} icon={<TrashGlyph />} />
          </span>
        </span>
      </div>
    </li>
  );
});

export function SlideNavigator({ onNavigate }: { onNavigate?: () => void }) {
  const { doc, selection, select, dispatch, flashSlideId } = usePresentationStore();
  const { t } = useI18n();
  const { open, dialogProps, confirm, close } = useConfirm();
  // One stable set of stage variables for the whole strip, so every thumbnail
  // inherits the same theme ink and font pairing as the canvas and Present.
  const cssVars = useMemo(() => stageCssVars(doc.theme), [doc.theme]);
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="slide-filmstrip">
      <div className="flex h-8 shrink-0 items-center justify-between gap-1 border-b border-[var(--color-border)] px-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-disabled)]">
          {t('studio.filmstrip.title')} · {doc.slides.length}
        </span>
        <ToolButton
          label={t('studio.filmstrip.add').replace(/^\+\s*/, '')}
          ariaLabel={t('studio.filmstrip.add')}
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
            cssVars={cssVars}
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
