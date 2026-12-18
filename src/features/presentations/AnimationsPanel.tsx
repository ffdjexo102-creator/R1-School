// ─── R1 Presentation Studio: Animations pane (M11, DeckCraft parity) ───────
// The DeckCraft "Animation Pane": every animation on the slide, in build
// order, with start triggers (on click / with previous / after previous),
// timing, reordering and an Animation Painter. Definitions come from
// lib/presentations/deckcraft.ts; playback semantics from lib/presentations/build.ts.

'use client';

import React, { useMemo } from 'react';
import { usePresentationStore } from './store';
import { getComponentDef } from '@/lib/presentations/registry';
import type { PresentationElement, Slide } from '@/lib/presentations/schema';
import type { AnimationClass } from '@/lib/presentations/deckcraft';
import {
  ANIMATION_STARTS_LABELS,
  DECKCRAFT_TRANSITIONS,
  animationsFor,
  transitionDef,
} from '@/lib/presentations/deckcraft';
import { buildGroups, buildOrder } from '@/lib/presentations/build';
import { EmptyHint, NumberField, PanelSection, Row, SelectField, ToolButton } from './editor-ui';
import { ArrowDown, ArrowUp, Eraser, MousePointerClick, Paintbrush, Play, Sparkles, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function elementLabel(el: PresentationElement): string {
  const meta = (el.metadata ?? {}) as Record<string, unknown>;
  const named = typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : null;
  const def = getComponentDef(el.kind);
  return named ?? def?.label ?? el.kind;
}

const CLASS_BADGE: Record<AnimationClass, string> = {
  entrance: 'bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]',
  emphasis: 'bg-[var(--color-warning-muted)] text-[var(--color-on-warning-muted)]',
  exit: 'bg-[var(--color-error-muted)] text-[var(--color-on-error-muted)]',
};

function classSelectValue(el: PresentationElement, cls: AnimationClass): string {
  const step = cls === 'entrance' ? el.animation?.entrance : cls === 'emphasis' ? el.animation?.emphasis : el.animation?.exit;
  return step?.type ?? 'none';
}

export function AnimationsPanel(): React.ReactElement {
  const { doc, selection, dispatch, readOnly, select, animationPainter, armAnimationPainter, disarmAnimationPainter } = usePresentationStore();

  const slide = useMemo(() => doc.slides.find((s) => s.id === selection.slideId) ?? null, [doc.slides, selection.slideId]);
  const order = useMemo(() => (slide ? buildOrder(slide) : []), [slide]);
  const groups = useMemo(() => (slide ? buildGroups(slide) : []), [slide]);
  const animatedInOrder = useMemo(() => {
    if (!slide) return [];
    const byId = new Map(slide.elements.map((el) => [el.id, el]));
    return order.map((id) => byId.get(id)).filter((el): el is PresentationElement => Boolean(el));
  }, [slide, order]);

  if (!slide) {
    return <EmptyHint>Select a slide to edit its animations.</EmptyHint>;
  }

  const setAnimationFor = (el: PresentationElement, cls: AnimationClass, patch: Record<string, unknown> | null) => {
    const base = clone(el.animation ?? {}) as Record<string, Record<string, unknown> | undefined>;
    if (patch === null) {
      delete base[cls];
    } else {
      base[cls] = { ...(base[cls] ?? {}), ...patch };
    }
    const payloadUndefined = Object.keys(base).length === 0;
    dispatch({
      type: 'set_animation',
      label: payloadUndefined ? 'Remove animation' : `${cls === 'entrance' ? 'Entrance' : cls === 'emphasis' ? 'Emphasis' : 'Exit'} animation`,
      payload: { slideId: slide.id, elementId: el.id, animation: payloadUndefined ? null : base },
    });
  };

  const pickEffect = (el: PresentationElement, cls: AnimationClass, value: string) => {
    if (value === 'none') {
      setAnimationFor(el, cls, null);
      return;
    }
    setAnimationFor(el, cls, {
      type: value,
      ...(cls === 'entrance' ? { duration: el.animation?.entrance?.duration ?? 0.5, delay: el.animation?.entrance?.delay ?? 0, easing: 'ease-out', start: el.animation?.entrance?.start ?? 'onClick' } : {}),
      ...(cls === 'emphasis' ? { duration: el.animation?.emphasis?.duration ?? 0.6, easing: 'ease-in-out' } : {}),
      ...(cls === 'exit' ? { duration: el.animation?.exit?.duration ?? 0.4, easing: 'ease-in' } : {}),
    });
  };

  /** Stamp every animated element with its visual order (0..n-1) atomically. */
  const stampOrder = (slide: Slide, orderedIds: string[]) => {
    const ops = orderedIds.map((id, i) => {
      const el = slide.elements.find((e) => e.id === id);
      return {
        type: 'set_animation' as const,
        label: 'Reorder animation',
        payload: { slideId: slide.id, elementId: id, animation: { ...(clone(el?.animation ?? {}) as Record<string, unknown>), entrance: { ...(clone((el?.animation?.entrance ?? {}) as Record<string, unknown>)), order: i } } },
      };
    });
    dispatch({ type: 'apply_transaction', label: 'Reorder animations', payload: { slideId: slide.id, ops } });
  };

  const moveInOrder = (id: string, direction: -1 | 1) => {
    const idx = order.indexOf(id);
    const swap = idx + direction;
    if (idx < 0 || swap < 0 || swap >= order.length) return;
    const nextOrder = [...order];
    [nextOrder[idx], nextOrder[swap]] = [nextOrder[swap], nextOrder[idx]];
    stampOrder(slide, nextOrder);
  };

  const clearAll = () => {
    const ops = slide.elements
      .filter((el) => el.animation && Object.keys(el.animation).length > 0)
      .map((el) => ({ type: 'set_animation' as const, label: 'Clear animations', payload: { slideId: slide.id, elementId: el.id, animation: null } }));
    if (ops.length === 0) return;
    dispatch({ type: 'apply_transaction', label: 'Clear all animations', payload: { slideId: slide.id, ops } });
  };

  const copyPainter = (el: PresentationElement) => {
    if (!el.animation) return;
    armAnimationPainter(el.id, clone(el.animation));
  };

  const applyPainterToSelection = () => {
    if (!animationPainter) return;
    const targets = selection.elementIds.filter((id) => id !== animationPainter.sourceId);
    if (targets.length === 0) return;
    dispatch({ type: 'apply_animation_painter', label: `Paint animations to ${targets.length} element(s)`, payload: { slideId: slide.id, targetIds: targets, animation: animationPainter.animation } });
    disarmAnimationPainter();
  };

  const transition = slide.transition ?? 'fade';
  const tDef = transitionDef(transition);

  return (
    <div className="min-h-0 overflow-y-auto">
      <PanelSection
        title="Sequence"
        action={
          <ToolButton
            label="Clear all animations"
            size="xs"
            iconOnly
            tip="bottom"
            disabled={readOnly || animatedInOrder.length === 0}
            onClick={clearAll}
            icon={<Trash2 size={13} aria-hidden="true" />}
          />
        }
      >
        <div className="space-y-1.5 px-3 pb-3">
          <Row cols={2}>
            <SelectField
              label="Build"
              value={slide.buildMode ?? 'auto'}
              options={[
                { value: 'auto', label: 'Together' },
                { value: 'manual', label: 'On click' },
              ]}
              onChange={(v) => dispatch({ type: 'set_slide_build_mode', label: 'Slide build', payload: { slideId: slide.id, mode: v } })}
            />
            <EmptyHint>
              {slide.buildMode === 'manual'
                ? `${groups.length} step${groups.length === 1 ? '' : 's'} per show.`
                : 'All animations play on slide entry.'}
            </EmptyHint>
          </Row>
          {animatedInOrder.length === 0 && (
            <EmptyHint>
              No animations yet. Pick an element on the canvas, then choose an entrance below — or use the Animation Painter from another slide element.
            </EmptyHint>
          )}
          <ol className="space-y-1" data-testid="animation-sequence">
            {animatedInOrder.map((el, i) => {
              const entrance = el.animation?.entrance;
              const emphasis = el.animation?.emphasis;
              const exit = el.animation?.exit;
              const groupStart = groups.findIndex((g) => g.elementIds.includes(el.id));
              const isGroupHead = groupStart >= 0 && groups[groupStart].elementIds[0] === el.id;
              return (
                <li
                  key={el.id}
                  className={cn(
                    'rounded-[var(--radius-element,6px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-1.5',
                    selection.elementIds.includes(el.id) && 'border-[var(--color-accent)] ring-1 ring-[var(--color-accent)]',
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="w-5 shrink-0 text-center text-[11px] font-semibold tabular-nums text-[var(--color-text-disabled)]" aria-hidden="true">
                      {slide.buildMode === 'manual' ? (groupStart >= 0 ? groupStart + 1 : i + 1) : i + 1}
                    </span>
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate text-start text-[12px] font-medium text-[var(--color-text-primary)] hover:text-[var(--color-accent)]"
                      onClick={() => select({ slideId: slide.id, elementIds: [el.id] })}
                      title={`Select ${elementLabel(el)}`}
                    >
                      {elementLabel(el)}
                    </button>
                    <span className={cn('shrink-0 rounded-[3px] px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide', CLASS_BADGE.entrance)}>In</span>
                    {emphasis && <span className={cn('shrink-0 rounded-[3px] px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide', CLASS_BADGE.emphasis)}>Em</span>}
                    {exit && <span className={cn('shrink-0 rounded-[3px] px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide', CLASS_BADGE.exit)}>Out</span>}
                    {isGroupHead && slide.buildMode === 'manual' && <MousePointerClick size={12} className="shrink-0 text-[var(--color-accent)]" aria-hidden="true" />}
                    <ToolButton
                      label="Move earlier"
                      size="xs"
                      iconOnly
                      tip="bottom"
                      disabled={readOnly || i === 0}
                      onClick={() => moveInOrder(el.id, -1)}
                      icon={<ArrowUp size={13} aria-hidden="true" />}
                    />
                    <ToolButton
                      label="Move later"
                      size="xs"
                      iconOnly
                      tip="bottom"
                      disabled={readOnly || i === animatedInOrder.length - 1}
                      onClick={() => moveInOrder(el.id, 1)}
                      icon={<ArrowDown size={13} aria-hidden="true" />}
                    />
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-1">
                    <SelectField
                      label="Start"
                      value={entrance?.start ?? 'onClick'}
                      options={ANIMATION_STARTS_LABELS}
                      onChange={(v) => setAnimationFor(el, 'entrance', { start: v })}
                    />
                    <SelectField
                      label="Effect"
                      value={classSelectValue(el, 'entrance')}
                      options={[{ value: 'none', label: 'None' }, ...animationsFor('entrance').map((a) => ({ value: a.id, label: a.label }))]}
                      onChange={(v) => pickEffect(el, 'entrance', v)}
                    />
                    <NumberField label="Duration" value={entrance?.duration ?? 0.5} min={0} max={10} step={0.1} suffix="s" onChange={(v) => setAnimationFor(el, 'entrance', { duration: v })} />
                    <NumberField label="Delay" value={entrance?.delay ?? 0} min={0} max={30} step={0.1} suffix="s" onChange={(v) => setAnimationFor(el, 'entrance', { delay: v })} />
                    <NumberField label="Repeat" value={entrance?.repeat ?? 1} min={1} max={20} step={1} onChange={(v) => setAnimationFor(el, 'entrance', { repeat: Math.max(1, Math.round(v)) })} />
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <ToolButton
                      label="Paint this element's animations (Animation Painter)"
                      size="xs"
                      active={animationPainter?.sourceId === el.id}
                      onClick={() => (animationPainter?.sourceId === el.id ? disarmAnimationPainter() : copyPainter(el))}
                      icon={<Paintbrush size={12} aria-hidden="true" />}
                    />
                    {emphasis && (
                      <ToolButton
                        label="Remove emphasis animation"
                        size="xs"
                        onClick={() => setAnimationFor(el, 'emphasis', null)}
                        icon={<Eraser size={12} aria-hidden="true" />}
                      />
                    )}
                    {exit && (
                      <ToolButton
                        label="Remove exit animation"
                        size="xs"
                        onClick={() => setAnimationFor(el, 'exit', null)}
                        icon={<Eraser size={12} aria-hidden="true" />}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          {animationPainter && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-[var(--radius-element,6px)] border border-[var(--color-border-success)] bg-[var(--color-success-muted)] px-2 py-1.5 text-[11px] text-[var(--color-on-success-muted)]"
            >
              <Paintbrush size={13} aria-hidden="true" className="shrink-0" />
              <span className="min-w-0 flex-1">Painter armed — click an element on the canvas to apply.</span>
              <ToolButton label="Apply painter to selection" size="xs" variant="primary" onClick={applyPainterToSelection} icon={<Sparkles size={12} aria-hidden="true" />} />
              <ToolButton label="Disarm painter" size="xs" onClick={disarmAnimationPainter} icon={<Trash2 size={12} aria-hidden="true" />} />
            </div>
          )}
        </div>
      </PanelSection>

      <PanelSection title="Add effect">
        <div className="space-y-1.5 px-3 pb-3">
          <EmptyHint>Targets the current selection; without a selection, nothing is added.</EmptyHint>
          <Row cols={2}>
            {(['entrance', 'emphasis', 'exit'] as AnimationClass[]).map((cls) => (
              <SelectField
                key={cls}
                label={cls === 'entrance' ? 'Entrance' : cls === 'emphasis' ? 'Emphasis' : 'Exit'}
                value="none"
                options={[{ value: 'none', label: 'Add…' }, ...animationsFor(cls).map((a) => ({ value: a.id, label: a.label }))]}
                onChange={(v) => {
                  if (v === 'none') return;
                  const targets = slide.elements.filter((e) => selection.elementIds.includes(e.id));
                  if (targets.length === 0) return;
                  const ops = targets.map((el) => ({
                    type: 'set_animation' as const,
                    label: `Add ${cls}`,
                    payload: {
                      slideId: slide.id,
                      elementId: el.id,
                      animation: {
                        ...(clone(el.animation ?? {}) as Record<string, unknown>),
                        [cls]: {
                          type: v,
                          ...(cls === 'entrance' ? { duration: 0.5, delay: 0, easing: 'ease-out', start: 'onClick' } : {}),
                          ...(cls === 'emphasis' ? { duration: 0.6, easing: 'ease-in-out' } : {}),
                          ...(cls === 'exit' ? { duration: 0.4, easing: 'ease-in' } : {}),
                        },
                      },
                    },
                  }));
                  dispatch({ type: 'apply_transaction', label: `Add ${cls} animation`, payload: { slideId: slide.id, ops } });
                }}
              />
            ))}
          </Row>
        </div>
      </PanelSection>

      <PanelSection title="Slide transition" collapsible defaultOpen={false}>
        <div className="space-y-1.5 px-3 pb-3">
          <Row cols={2}>
            <SelectField
              label="Transition"
              value={transition}
              options={DECKCRAFT_TRANSITIONS.map((t) => ({ value: t.id, label: t.label }))}
              onChange={(v) => dispatch({ type: 'set_slide_transition', label: 'Slide transition', payload: { slideId: slide.id, transition: v, option: '' } })}
            />
            {tDef && tDef.options.length > 0 ? (
              <SelectField
                label="Effect options"
                value={slide.transitionOption ?? tDef.options[0].value}
                options={tDef.options}
                onChange={(v) => dispatch({ type: 'set_slide_transition', label: 'Transition options', payload: { slideId: slide.id, option: v } })}
              />
            ) : (
              <EmptyHint>This transition has no effect options.</EmptyHint>
            )}
          </Row>
          <Row cols={2}>
            <SelectField
              label="Sound"
              value={slide.transitionSound ?? 'none'}
              options={[
                { value: 'none', label: 'No Sound' },
                { value: 'chime', label: 'Chime' },
                { value: 'click', label: 'Click' },
                { value: 'camera', label: 'Camera' },
                { value: 'whoosh', label: 'Whoosh' },
                { value: 'drumRoll', label: 'Drum Roll' },
                { value: 'laser', label: 'Laser' },
              ]}
              onChange={(v) => dispatch({ type: 'set_slide_transition', label: 'Transition sound', payload: { slideId: slide.id, sound: v } })}
            />
            <label className="flex items-end gap-1.5 pb-1 text-[11px] text-[var(--color-text-secondary)]">
              <input
                type="checkbox"
                className="size-3.5"
                checked={slide.transitionSoundLoop ?? false}
                onChange={(e) => dispatch({ type: 'set_slide_transition', label: 'Loop transition sound', payload: { slideId: slide.id, soundLoop: e.target.checked } })}
              />
              Loop until next sound
            </label>
          </Row>
          <ToolButton
            label="Apply transition to all slides"
            size="xs"
            onClick={() => dispatch({ type: 'set_slide_transition', label: 'Apply transition to all', payload: { applyToAll: true, transition, option: slide.transitionOption ?? '', sound: slide.transitionSound ?? 'none', soundLoop: slide.transitionSoundLoop ?? false, duration: slide.transitionDuration } })}
            icon={<Play size={12} aria-hidden="true" />}
          />
        </div>
      </PanelSection>
    </div>
  );
}
