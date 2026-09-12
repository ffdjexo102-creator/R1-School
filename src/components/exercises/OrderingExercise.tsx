'use client';

import React, { useState, useEffect } from 'react';
import { ChevronUp, ChevronDown, GripVertical, CheckCircle2, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { detectContentDir } from '@/lib/i18n/direction';
import { InlineExerciseText } from './InlineExerciseText';

interface OrderingItem {
  id: string;
  text: string;
}

interface Props {
  items: OrderingItem[];
  correctOrder?: string[] | null;
  onChange?: (order: string[]) => void;
  value?: string[]; // controlled current order (ids)
  disabled?: boolean;
  showFeedback?: boolean; // if true, highlight correct/incorrect after submit
  language?: string | null;
}

export function OrderingExercise({ items, correctOrder, onChange, value, disabled, showFeedback, language }: Props) {
  const [order, setOrder] = useState<string[]>(() => value ?? items.map((i) => i.id));

  useEffect(() => {
    if (value) setOrder(value);
  }, [value]);

  useEffect(() => {
    // if items change (new exercise), reset
    if (!value) setOrder(items.map((i) => i.id));
  }, [items, value]);

  const dirForItem = (text: string) => detectContentDir(text, language);

  const itemById = new Map(items.map((it) => [it.id, it]));
  const orderedItems = order.map((id) => itemById.get(id)).filter(Boolean) as OrderingItem[];

  const move = (from: number, to: number) => {
    if (disabled || showFeedback) return;
    if (to < 0 || to >= order.length) return;
    const next = [...order];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setOrder(next);
    onChange?.(next);
  };

  const onDragStart = (e: React.DragEvent, idx: number) => {
    e.dataTransfer.setData('text/plain', String(idx));
    e.dataTransfer.effectAllowed = 'move';
  };
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };
  const onDrop = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    const from = Number(e.dataTransfer.getData('text/plain'));
    if (Number.isNaN(from) || from === targetIdx) return;
    move(from, targetIdx);
  };

  const isCorrect = showFeedback && correctOrder ? JSON.stringify(order) === JSON.stringify(correctOrder) : null;

  return (
    <div className="space-y-3" role="group" aria-label="Ordering exercise">
      <ol className="space-y-2" aria-label="Reorder items">
        {orderedItems.map((item, idx) => {
          const itemDir = dirForItem(item.text);
          const correctIdx = correctOrder ? correctOrder.indexOf(item.id) : -1;
          const isRightPlace = showFeedback && correctOrder ? correctOrder[idx] === item.id : null;
          return (
            <li
              key={item.id}
              draggable={!disabled && !showFeedback}
              onDragStart={(e) => onDragStart(e, idx)}
              onDragOver={onDragOver}
              onDrop={(e) => onDrop(e, idx)}
              className={cn(
                'group flex items-center gap-2 rounded-xl border bg-white dark:bg-slate-900 px-3 py-3 transition-colors',
                disabled || showFeedback ? 'opacity-90' : 'hover:border-slate-300 dark:hover:border-slate-600',
                showFeedback
                  ? isRightPlace
                    ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/60 dark:bg-emerald-950/20'
                    : 'border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/20'
                  : 'border-slate-200 dark:border-slate-800',
              )}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-bold tabular-nums">
                {idx + 1}
              </span>
              <div dir={itemDir} className="min-w-0 flex-1 text-sm leading-relaxed text-slate-800 dark:text-slate-200 break-words">
                <InlineExerciseText text={item.text} language={language} />
              </div>
              {showFeedback && correctOrder && (
                <span className={cn('text-xs font-medium shrink-0', isRightPlace ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400')}>
                  {isRightPlace ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <XCircle className="h-4 w-4" aria-hidden />}
                </span>
              )}
              {!showFeedback && <GripVertical className="hidden sm:block h-4 w-4 text-slate-300 shrink-0 cursor-grab active:cursor-grabbing" aria-hidden />}
              <div className="flex shrink-0 flex-col gap-1">
                <button
                  type="button"
                  onClick={() => move(idx, idx - 1)}
                  disabled={disabled || showFeedback || idx === 0}
                  aria-label={`Move "${item.text.slice(0, 30)}" up`}
                  className="h-7 w-7 rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => move(idx, idx + 1)}
                  disabled={disabled || showFeedback || idx === orderedItems.length - 1}
                  aria-label={`Move "${item.text.slice(0, 30)}" down`}
                  className="h-7 w-7 rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {showFeedback && correctOrder && (
        <p className={cn('text-xs font-medium flex items-center gap-1.5', isCorrect ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400')} role="status" aria-live="polite">
          {isCorrect ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
          {isCorrect ? 'Correct order!' : `Not quite — correct order is ${correctOrder.map((id) => {
            const it = itemById.get(id);
            return it ? it.text.slice(0, 20) : id;
          }).join(' → ')}`}
        </p>
      )}
      <p className="text-[11px] text-slate-500">Tip: drag on desktop or use up/down buttons on mobile. Keyboard: Tab to item, Enter to focus move buttons.</p>
    </div>
  );
}
