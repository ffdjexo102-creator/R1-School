'use client';

import React, { useState, useEffect } from 'react';
import { CheckCircle2, XCircle, Unlink } from 'lucide-react';
import { cn } from '@/lib/utils';
import { detectContentDir } from '@/lib/i18n/direction';
import { InlineExerciseText } from './InlineExerciseText';

interface MatchItem {
  id: string;
  text: string;
}
interface Pair {
  leftId: string;
  rightId: string;
}

interface Props {
  leftItems: MatchItem[];
  rightItems: MatchItem[];
  correctPairs?: Pair[] | null;
  value?: Pair[];
  onChange?: (pairs: Pair[]) => void;
  disabled?: boolean;
  showFeedback?: boolean;
  language?: string | null;
}

export function MatchingExercise({ leftItems, rightItems, correctPairs, value, onChange, disabled, showFeedback, language }: Props) {
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [selectedRight, setSelectedRight] = useState<string | null>(null);
  const [pairs, setPairs] = useState<Pair[]>(() => value ?? []);

  useEffect(() => {
    if (value) setPairs(value);
  }, [value]);

  // reset when items change and no controlled value
  useEffect(() => {
    if (!value) setPairs([]);
  }, [leftItems, rightItems]);

  const pairMap = new Map(pairs.map((p) => [p.leftId, p.rightId]));
  const rightMatched = new Set(pairs.map((p) => p.rightId));
  const correctMap = correctPairs ? new Map(correctPairs.map((p) => [p.leftId, p.rightId])) : null;

  const chooseLeft = (id: string) => {
    if (disabled || showFeedback) return;
    if (selectedLeft === id) {
      setSelectedLeft(null);
      return;
    }
    setSelectedLeft(id);
    if (selectedRight) {
      // auto-pair
      const existingIdx = pairs.findIndex((p) => p.leftId === id || p.rightId === selectedRight);
      let next: Pair[];
      if (existingIdx >= 0) {
        next = pairs.slice();
        // if left already paired, remove that pair; if right already paired, remove that pair, then add new
        next = next.filter((p) => p.leftId !== id && p.rightId !== selectedRight);
      } else {
        next = [...pairs];
      }
      next.push({ leftId: id, rightId: selectedRight });
      setPairs(next);
      onChange?.(next);
      setSelectedLeft(null);
      setSelectedRight(null);
    }
  };

  const chooseRight = (id: string) => {
    if (disabled || showFeedback) return;
    if (selectedRight === id) {
      setSelectedRight(null);
      return;
    }
    setSelectedRight(id);
    if (selectedLeft) {
      const existingIdx = pairs.findIndex((p) => p.leftId === selectedLeft || p.rightId === id);
      let next: Pair[];
      if (existingIdx >= 0) {
        next = pairs.filter((p) => p.leftId !== selectedLeft && p.rightId !== id);
      } else {
        next = [...pairs];
      }
      next.push({ leftId: selectedLeft, rightId: id });
      setPairs(next);
      onChange?.(next);
      setSelectedLeft(null);
      setSelectedRight(null);
    }
  };

  const clearPair = (leftId: string) => {
    if (disabled || showFeedback) return;
    const next = pairs.filter((p) => p.leftId !== leftId);
    setPairs(next);
    onChange?.(next);
  };

  const isPairCorrect = (p: Pair) => {
    if (!correctMap) return null;
    return correctMap.get(p.leftId) === p.rightId;
  };

  const allCorrect = showFeedback && correctPairs ? pairs.length === correctPairs.length && pairs.every((p) => isPairCorrect(p)) : null;

  return (
    <div className="space-y-3" role="group" aria-label="Matching exercise — connect left to right">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Left</p>
          <div className="space-y-2">
            {leftItems.map((it) => {
              const dir = detectContentDir(it.text, language);
              const active = selectedLeft === it.id;
              const pairedRight = pairMap.get(it.id);
              const paired = !!pairedRight;
              const correct = showFeedback && pairedRight ? isPairCorrect({ leftId: it.id, rightId: pairedRight }) : null;
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => chooseLeft(it.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      chooseLeft(it.id);
                    }
                  }}
                  disabled={disabled || !!showFeedback}
                  aria-pressed={active}
                  aria-label={`Left: ${it.text}${pairedRight ? ` matched to ${rightItems.find((r) => r.id === pairedRight)?.text ?? pairedRight}` : ''}`}
                  className={cn(
                    'w-full text-left rounded-xl border px-3 py-3 text-sm leading-relaxed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
                    active ? 'border-primary bg-primary/5 ring-1 ring-primary/20' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300',
                    paired && !showFeedback && 'border-slate-300 bg-slate-50 dark:bg-slate-800/50',
                    showFeedback && paired && correct ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-950/20' : '',
                    showFeedback && paired && correct === false ? 'border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/20' : '',
                  )}
                >
                  <span dir={dir} className="flex items-center gap-2 break-words">
                    <span className={cn('h-6 w-6 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0', active ? 'bg-[var(--color-accent)] text-[color:var(--color-on-accent)]' : 'bg-[var(--color-background-muted)] text-[color:var(--color-text-secondary)]')}>
                      L
                    </span>
                    <span className="flex-1 min-w-0">
                      <InlineExerciseText text={it.text} language={language} />
                    </span>
                    {paired && <span className="text-[11px] text-slate-500 shrink-0">→ {rightItems.find((r) => r.id === pairedRight)?.text.slice(0, 12) ?? '…'}</span>}
                    {showFeedback && paired && (correct ? <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" /> : <XCircle className="h-4 w-4 text-amber-500 shrink-0" />)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Right</p>
          <div className="space-y-2">
            {rightItems.map((it) => {
              const dir = detectContentDir(it.text, language);
              const active = selectedRight === it.id;
              const isTaken = rightMatched.has(it.id);
              const pairedLeft = [...pairMap.entries()].find(([, r]) => r === it.id)?.[0];
              const correct = showFeedback && pairedLeft ? isPairCorrect({ leftId: pairedLeft, rightId: it.id }) : null;
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => chooseRight(it.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      chooseRight(it.id);
                    }
                  }}
                  disabled={disabled || !!showFeedback}
                  aria-pressed={active}
                  aria-label={`Right: ${it.text}`}
                  className={cn(
                    'w-full text-left rounded-xl border px-3 py-3 text-sm leading-relaxed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
                    active ? 'border-primary bg-primary/5 ring-1 ring-primary/20' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300',
                    isTaken && !showFeedback && 'border-slate-300 bg-slate-50 dark:bg-slate-800/50',
                    showFeedback && isTaken && correct ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-950/20' : '',
                    showFeedback && isTaken && correct === false ? 'border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/20' : '',
                  )}
                >
                  <span dir={dir} className="flex items-center gap-2 break-words">
                    <span className={cn('h-6 w-6 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0', active ? 'bg-[var(--color-accent)] text-[color:var(--color-on-accent)]' : 'bg-[var(--color-background-muted)] text-[color:var(--color-text-secondary)]')}>
                      R
                    </span>
                    <span className="flex-1 min-w-0">
                      <InlineExerciseText text={it.text} language={language} />
                    </span>
                    {showFeedback && isTaken && (correct ? <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" /> : <XCircle className="h-4 w-4 text-amber-500 shrink-0" />)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {pairs.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-medium text-slate-500">Pairs {pairs.length}/{leftItems.length}</p>
          <div className="flex flex-wrap gap-2">
            {pairs.map((p) => {
              const l = leftItems.find((x) => x.id === p.leftId)?.text ?? p.leftId;
              const r = rightItems.find((x) => x.id === p.rightId)?.text ?? p.rightId;
              const correct = showFeedback ? isPairCorrect(p) : null;
              return (
                <span
                  key={`${p.leftId}-${p.rightId}`}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium',
                    showFeedback ? (correct ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300' : 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300') : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 text-slate-700 dark:text-slate-300',
                  )}
                >
                  <span dir={detectContentDir(l, language)}>{l.slice(0, 18)}</span> <span aria-hidden>→</span> <span dir={detectContentDir(r, language)}>{r.slice(0, 18)}</span>
                  {!showFeedback && (
                    <button
                      type="button"
                      onClick={() => clearPair(p.leftId)}
                      aria-label={`Clear pair ${l} to ${r}`}
                      className="ml-1 rounded-full p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <Unlink className="h-3 w-3" />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {showFeedback && (
        <p className={cn('text-xs font-medium flex items-center gap-1.5', allCorrect ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400')} role="status" aria-live="polite">
          {allCorrect ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
          {allCorrect ? 'All pairs correct!' : pairs.length < leftItems.length ? `Select ${leftItems.length - pairs.length} more pair(s).` : 'Some pairs are incorrect — clear and try again, or submit to see.'}
        </p>
      )}

      <p className="text-[11px] text-slate-500">Tap a left item then a right item to connect. Tap again to change. Keyboard: Tab, Enter/Space.</p>
    </div>
  );
}
