'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Lock, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { type MyTowerProgress } from '@/lib/supabase/tower';
import { attemptScore } from '@/lib/tower/xp';
import { choiceKeyId } from '@/lib/tower/grading';
import { difficultyClasses, difficultyLabel } from '@/lib/tower/display';
import { detectContentDir } from '@/lib/i18n/direction';
import { InlineExerciseText } from '@/components/exercises/InlineExerciseText';
import { OrderingExercise } from '@/components/exercises/OrderingExercise';
import { MatchingExercise } from '@/components/exercises/MatchingExercise';

export interface TowerExerciseView {
  id: string;
  floor: number;
  difficulty: string;
  title: string | null;
  question: string;
  options: string[] | null;
  ordering_items?: { id: string; text: string }[] | null;
  left_items?: { id: string; text: string }[] | null;
  right_items?: { id: string; text: string }[] | null;
  hints: string[];
  source: 'ai' | 'builtin';
  /** Academic identity from the faculty syllabus ladder. */
  topic?: string | null;
  learningObjective?: string | null;
  questionType?: string | null;
  answer_type?: string | null;
}

export interface SubmitResult {
  correct: boolean;
  xp_awarded: number;
  tower_xp: number;
  stage: number;
  level: number;
  leveled_up: boolean;
  highest_floor: number;
  current_floor: number;
  solved_on_floor: number;
  exercises_per_floor: number;
  floor_complete: boolean;
  unlocked_next: boolean;
  score: number;
  record: {
    record_id: string;
    floor: number;
    score: number;
    is_new: boolean;
    is_cross_faculty: boolean;
    locked_until: string | null;
    lock_blocks_faculty_id: string | null;
  } | null;
  archive: { id: number; solved: boolean; first: boolean } | null;
}

interface ExercisePanelProps {
  towerId: string;
  towerName: string;
  progress: MyTowerProgress | null;
  onProgressChange: () => void;
}

/** A pre-generated exercise waiting to be shown. Bounded to ONE item —
 *  generated once per correct answer, never stockpiled. Stamped with the
 *  server-derived floor it was created for so stale prefetches are dropped. */
interface PrefetchedExercise {
  exercise: TowerExerciseView;
  floor: number;
  difficulty: string;
}

export function ExercisePanel({ towerId, towerName, progress, onProgressChange }: ExercisePanelProps) {
  const floor = progress?.current_floor ?? 1;
  const difficulty = progress?.floor_difficulty ?? 'GUIDED';
  const solved = progress?.solved_on_current_floor ?? 0;
  const perFloor = progress?.exercises_per_floor ?? 5;

  const [exercise, setExercise] = useState<TowerExerciseView | null>(null);
  const [answer, setAnswer] = useState('');
  const [orderingAnswer, setOrderingAnswer] = useState<string[] | null>(null);
  const [matchingAnswer, setMatchingAnswer] = useState<{ leftId: string; rightId: string }[] | null>(null);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintsShown, setHintsShown] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const startedAt = useRef<number>(0);

  // ── Prefetch (bounded: at most ONE stored AND at most ONE in flight) ─────
  const prefetchRef = useRef<PrefetchedExercise | null>(null);
  const prefetchInFlightRef = useRef<Promise<void> | null>(null);
  const [prefetchReady, setPrefetchReady] = useState(false);

  const clearPrefetch = () => {
    prefetchRef.current = null;
    setPrefetchReady(false);
  };

  // Drop the prefetched exercise when the authoritative floor moves past it.
  useEffect(() => {
    const pf = prefetchRef.current;
    if (pf && progress && pf.floor !== progress.current_floor) {
      clearPrefetch();
    }
  }, [progress?.current_floor]);

  const startPrefetch = useCallback(() => {
    // Bounded: never more than one stored or in flight — no duplicate
    // generation requests, no stockpiling.
    if (prefetchRef.current || prefetchInFlightRef.current) return;
    prefetchInFlightRef.current = fetch('/api/tower/exercise', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ towerId }),
    })
      .then(async (res) => {
        if (!res.ok) return;
        const body = await res.json();
        if (!body?.exercise) return;
        prefetchRef.current = {
          exercise: body.exercise,
          floor: Number(body.progress?.current_floor ?? 0),
          difficulty: String(body.progress?.floor_difficulty ?? ''),
        };
        setPrefetchReady(true);
      })
      .catch(() => {
        /* prefetch is best-effort — silent */
      })
      .finally(() => {
        prefetchInFlightRef.current = null;
      });
  }, [towerId]);

  /** Resolves with a VALID prefetched exercise, or null. Waits for an
   *  in-flight prefetch instead of firing a duplicate request, and discards
   *  anything whose server-derived floor no longer matches the learner's
   *  authoritative current floor. */
  const takePrefetch = async (): Promise<PrefetchedExercise | null> => {
    if (!prefetchRef.current && prefetchInFlightRef.current) {
      const inFlight = prefetchInFlightRef.current;
      prefetchInFlightRef.current = null;
      await inFlight.catch(() => {});
    }
    const pf = prefetchRef.current;
    clearPrefetch();
    if (!pf) return null;
    // Stale guard at serve time: the authoritative floor must still match.
    if (progress && pf.floor !== progress.current_floor) return null;
    return pf;
  };

  const generate = async () => {
    setError(null);
    setResult(null);
    setHintsShown([]);
    setHintsUsed(0);
    setAnswer('');
    setOrderingAnswer(null);
    setMatchingAnswer(null);

    // Prefetch hit (including an in-flight one we wait for): the next
    // examination is already prepared — show it with no generation request.
    const pf = await takePrefetch();
    if (pf) {
      setExercise(pf.exercise);
      startedAt.current = Date.now();
      onProgressChange(); // sync parent with the snapshot the server used
      return;
    }

    setExercise(null);
    setLoading(true);
    try {
      const res = await fetch('/api/tower/exercise', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ towerId }),
      });
      const body = await res.json();
      if (!res.ok) {
        const msg = body?.error ?? 'Failed to generate the exercise.';
        if (/API key|Gemini|key/i.test(msg)) {
          setError('No Gemini key connected — floors 5+ need AI. Connect a key in AI settings to climb further.');
        } else {
          setError(msg);
        }
        return;
      }
      setExercise(body.exercise);
      startedAt.current = Date.now();
    } catch {
      setError('Network error while generating the exercise.');
    } finally {
      setLoading(false);
    }
  };

  const revealHint = () => {
    if (!exercise) return;
    if (hintsShown.length >= exercise.hints.length) return;
    const next = exercise.hints.slice(0, hintsShown.length + 1);
    setHintsShown(next);
    setHintsUsed(next.length);
  };

  const submit = async () => {
    if (!exercise) return;
    // Build answer payload based on exercise type
    let finalAnswer = answer;
    if (exercise.ordering_items) {
      if (!orderingAnswer || orderingAnswer.length === 0) {
        setError('Please arrange the items in order before submitting.');
        return;
      }
      finalAnswer = JSON.stringify(orderingAnswer);
    } else if (exercise.left_items && exercise.right_items) {
      if (!matchingAnswer || matchingAnswer.length !== exercise.left_items.length) {
        setError(`Please match all ${exercise.left_items.length} pairs before submitting.`);
        return;
      }
      // sort by leftId for stable server comparison (server also sorts)
      const sorted = [...matchingAnswer].sort((a, b) => a.leftId.localeCompare(b.leftId));
      finalAnswer = JSON.stringify(sorted);
    } else if (!finalAnswer || !finalAnswer.trim()) {
      setError('Please provide an answer before submitting.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/tower/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exerciseId: exercise.id,
          answer: finalAnswer,
          timeMs: Date.now() - startedAt.current,
          hintsUsed,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body?.error ?? 'Failed to submit the answer.');
        return;
      }
      setResult(body.result);
      onProgressChange();
      // Begin preparing the NEXT examination while the student reads the
      // result — one bounded background request, no stockpiling.
      if (body.result?.correct) startPrefetch();
    } catch {
      setError('Network error while submitting the answer.');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Keyboard: A–D / 1–4 select an option, Enter submits ──────────────────
  useEffect(() => {
    if (!exercise || result) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
      if (exercise.options) {
        const key = e.key.toLowerCase();
        let idx = -1;
        if (/^[1-9]$/.test(key)) idx = Number(key) - 1;
        else if (/^[a-d]$/.test(key)) idx = key.charCodeAt(0) - 97;
        if (idx >= 0 && idx < exercise.options!.length) {
          e.preventDefault();
          setAnswer(choiceKeyId(idx));
          return;
        }
      }
      if (e.key === 'Enter' && !submitting) {
        const canSubmit = exercise.ordering_items
          ? !!orderingAnswer && orderingAnswer.length > 0
          : exercise.left_items
            ? !!matchingAnswer && matchingAnswer.length === (exercise.left_items?.length ?? 0)
            : !!answer.trim();
        if (canSubmit) {
          e.preventDefault();
          submit();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise, answer, orderingAnswer, matchingAnswer, submitting, result]);

  const scorePreview = exercise ? attemptScore(Date.now() - startedAt.current, hintsUsed) : 0;

  // Initialize ordering/matching answers when exercise changes
  useEffect(() => {
    if (!exercise) return;
    if (exercise.ordering_items && exercise.ordering_items.length > 0) {
      setOrderingAnswer(exercise.ordering_items.map((i) => i.id));
      setMatchingAnswer(null);
      setAnswer('');
    } else if (exercise.left_items && exercise.right_items) {
      setMatchingAnswer([]);
      setOrderingAnswer(null);
      setAnswer('');
    } else {
      setOrderingAnswer(null);
      setMatchingAnswer(null);
    }
  }, [exercise?.id]);

  const accent = (progress as any)?.color ?? '#1e293b';

  return (
    <div className="space-y-4">
      {/* ── Floor worksheet header — more editorial, with faculty accent ── */}
      <Card className="overflow-hidden">
        <div className="h-1" style={{ backgroundColor: accent }} aria-hidden />
        <CardContent className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400 dark:text-slate-500 flex items-center gap-2">
                <span className="h-px w-6 bg-slate-300 dark:bg-slate-600 hidden sm:block" aria-hidden />
                {towerName} · Examination
              </p>
              <p className="text-[26px] font-black tracking-[-0.02em] text-slate-900 dark:text-white mt-1 leading-none">
                FLOOR {floor}
                <span
                  className={cn('ml-2.5 align-middle rounded-full border px-2.5 py-1 text-[11px] font-bold', difficultyClasses(difficulty))}
                >
                  {difficultyLabel(difficulty)}
                </span>
              </p>
              <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-2">
                Floor {floor} of the infinite climb · {difficultyLabel(difficulty)} paper
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700 px-3.5 py-2.5 sm:text-right">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">To advance</p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                Solve <span className="font-bold text-slate-900 dark:text-white">{perFloor}</span> · Score 1000 → hints −100 / min −60
              </p>
            </div>
          </div>

          {/* Segmented floor progress — more tactile */}
          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
              <span className="uppercase tracking-wider text-[10px]">Floor progress</span>
              <span className="tabular-nums font-bold text-slate-900 dark:text-white">{solved} / {perFloor} exercises</span>
            </div>
            <div className="flex items-center gap-1.5" role="img" aria-label={`${solved} of ${perFloor} exercises solved`}>
              {Array.from({ length: perFloor }).map((_, i) => (
                <span
                  key={i}
                  className={cn(
                    'h-2 flex-1 rounded-full transition-colors duration-500',
                    i < solved ? 'shadow-sm' : 'bg-slate-200 dark:bg-slate-700',
                  )}
                  style={i < solved ? { backgroundColor: accent } : undefined}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <Button
              onClick={generate}
              disabled={loading || submitting}
              className="w-full sm:w-auto shadow-sm"
              size="lg"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {exercise ? 'Generate new exercise' : prefetchReady ? 'Next exercise — ready' : 'Generate exercise'}
            </Button>
            {prefetchReady && !exercise ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden />
                Prepared — opens instantly
              </span>
            ) : (
              <span className="text-[11px] text-slate-400">Generates from the faculty syllabus for this floor</span>
            )}
          </div>
          {floor >= 1000 && (
            <p className="text-[11px] leading-relaxed text-rose-600 dark:text-rose-400 flex items-start gap-2 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 px-3 py-2">
              <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-rose-500 shrink-0" aria-hidden />
              IMPOSSIBLE floors are archived permanently and can only be attempted at IMPOSSIBLE difficulty.
            </p>
          )}
        </CardContent>
      </Card>

      {error && (
        <Card>
          <CardContent className="py-3 flex items-center gap-2 text-rose-500 text-sm" role="alert">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </CardContent>
        </Card>
      )}

      {/* ── Preparing-examination state (calm, academic — no blank spinner) ── */}
      {loading && (
        <Card aria-live="polite">
          <CardContent className="p-6 space-y-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400 dark:text-slate-500">
              Preparing Examination
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
              <dt className="text-slate-400">Faculty</dt>
              <dd className="font-semibold text-slate-800 dark:text-slate-200">{towerName}</dd>
              <dt className="text-slate-400">Floor</dt>
              <dd className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">{floor}</dd>
              <dt className="text-slate-400">Difficulty</dt>
              <dd className="font-semibold text-slate-800 dark:text-slate-200">{difficultyLabel(difficulty)}</dd>
            </dl>
            <div className="h-0.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className="h-full w-1/3 rounded-full bg-slate-400 dark:bg-slate-600 animate-preparing" />
            </div>
            <p className="text-xs text-slate-400">
              The Faculty examiner is setting your paper. This usually takes a few seconds.
            </p>
          </CardContent>
        </Card>
      )}

      {/* ── The examination sheet — academic paper, more air ── */}
      {exercise && !loading && (
        <Card className="overflow-hidden">
          <div className="h-px bg-slate-100 dark:bg-slate-800" aria-hidden />
          <CardContent className="p-5 sm:p-6 space-y-5" aria-live="polite">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500 flex items-center gap-2">
                <span className="h-px w-4 bg-slate-200 dark:bg-slate-700 hidden sm:block" aria-hidden />
                Challenge · Floor {exercise.floor} · {difficultyLabel(exercise.difficulty)}
              </p>
              {exercise.source === 'ai' ? (
                <Badge variant="secondary" className="text-[10px] border-slate-200 dark:border-slate-700">
                  Set by the Faculty examiner
                </Badge>
              ) : (
                <Badge variant="secondary" className="text-[10px] border-slate-200 dark:border-slate-700">
                  Foundation paper
                </Badge>
              )}
            </div>
            {exercise.title && (
              <h3 dir={detectContentDir(exercise.title)} className="text-base font-bold text-slate-900 dark:text-white break-words">
                <InlineExerciseText text={exercise.title} />
              </h3>
            )}
            {(exercise.topic || exercise.questionType) && (
              <p dir={detectContentDir(`${exercise.topic ?? ''} ${exercise.questionType ?? ''}`)} className="text-[11px] font-medium text-slate-500 dark:text-slate-400 border-s-2 ps-3 break-words" style={{ borderColor: accent + '40' }}>
                {exercise.topic && <span className="font-bold text-slate-700 dark:text-slate-300"><InlineExerciseText text={exercise.topic} /></span>}
                {exercise.topic && exercise.questionType ? <span className="mx-1.5 text-slate-300">·</span> : null}
                {exercise.questionType && <span className="capitalize tracking-wide">{exercise.questionType.replace(/-/g, ' ')}</span>}
              </p>
            )}
            <div dir={detectContentDir(exercise.question)} className="text-[17px] leading-[1.9] tracking-[-0.01em] text-slate-900 dark:text-slate-100 break-words max-w-prose font-[450]">
              <InlineExerciseText text={exercise.question} />
            </div>

            {exercise.ordering_items ? (
              <OrderingExercise
                items={exercise.ordering_items}
                value={orderingAnswer ?? undefined}
                onChange={setOrderingAnswer}
                disabled={!!result}
              />
            ) : exercise.left_items && exercise.right_items ? (
              <MatchingExercise
                leftItems={exercise.left_items}
                rightItems={exercise.right_items}
                value={matchingAnswer ?? undefined}
                onChange={setMatchingAnswer}
                disabled={!!result}
              />
            ) : exercise.options ? (
              <div className="space-y-2.5 pt-1" role="radiogroup" aria-label="Answer choices">
                {exercise.options.map((opt, i) => {
                  const keyId = choiceKeyId(i);
                  const selected = answer === keyId;
                  const optDir = detectContentDir(opt);
                  return (
                    <button
                      key={i}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={`${String.fromCharCode(65 + i)}. ${opt}`}
                      onClick={() => setAnswer(keyId)}
                      className={cn(
                        'group w-full flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left text-[13.5px] leading-relaxed font-[450] transition-all',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900',
                        selected
                          ? 'border-primary bg-primary/[0.07] text-primary shadow-sm ring-1 ring-primary/20'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50/60 dark:hover:bg-slate-800/40',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-black tabular-nums transition-colors',
                          selected
                            ? 'bg-primary text-white shadow-sm'
                            : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 group-hover:border-slate-300',
                        )}
                      >
                        {String.fromCharCode(65 + i)}
                      </span>
                      <span dir={optDir} className="pt-1 flex-1 min-w-0 break-words">
                        <InlineExerciseText text={opt} />
                      </span>
                    </button>
                  );
                })}
                <p className="text-[10px] leading-relaxed text-slate-400 pt-1 flex items-center gap-1.5">
                  <span className="h-px w-4 bg-slate-200 dark:bg-slate-700 hidden sm:block" aria-hidden />
                  Select or press A–D / 1–4 · Enter submits
                </p>
              </div>
            ) : (
              <textarea
                dir={detectContentDir(answer)}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Type your answer…"
                rows={3}
                aria-label="Your answer"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-3 text-[13.5px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/40 transition-colors"
              />
            )}

            {exercise.hints.length > 0 && (
              <div className="space-y-2 pt-1">
                {hintsShown.map((h, i) => (
                  <p key={i} dir={detectContentDir(h)} className="text-xs leading-relaxed text-amber-800 dark:text-amber-300 border-s-2 border-amber-300/70 dark:border-amber-600/50 bg-amber-50/50 dark:bg-amber-950/20 rounded-e-lg ps-3 pe-3 py-2 break-words">
                    <span className="font-bold">Hint {i + 1}.</span> <InlineExerciseText text={h} />
                  </p>
                ))}
                {hintsShown.length < exercise.hints.length && (
                  <Button variant="ghost" size="sm" onClick={revealHint} className="text-xs h-8">
                    Reveal hint ({hintsShown.length + 1}/{exercise.hints.length}) — costs score
                  </Button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Current score <span className="font-bold text-slate-900 dark:text-white">{scorePreview}</span>
                <span className="text-slate-400"> / 1000</span>
              </span>
              <Button
                onClick={submit}
                disabled={
                  submitting ||
                  (exercise.ordering_items ? !orderingAnswer || orderingAnswer.length === 0 : exercise.left_items ? !matchingAnswer || matchingAnswer.length !== exercise.left_items.length : !answer.trim())
                }
                size="lg"
                className="shadow-sm"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                Submit answer
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Result ledger ──────────────────────────────────────────────────── */}
      {result && (
        <Card
          className={cn(
            result.correct
              ? 'border-emerald-300 dark:border-emerald-800'
              : 'border-rose-300 dark:border-rose-800',
          )}
        >
          <CardContent className="p-5 space-y-3" aria-live="polite">
            <div className="flex items-center gap-2">
              {result.correct ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-500" />
              ) : (
                <XCircle className="h-5 w-5 text-rose-500" />
              )}
              <h3 className="font-bold text-slate-900 dark:text-white">
                {result.correct ? 'Correct!' : 'Not this time.'}
              </h3>
            </div>
            {result.correct && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2">
                  <p className="text-lg font-black text-emerald-500 tabular-nums">+{result.xp_awarded}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Floor XP</p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2">
                  <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums">
                    {result.stage}·{result.level}
                  </p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">
                    {result.leveled_up ? 'Leveled up!' : 'Stage · Level'}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2">
                  <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums">{result.highest_floor}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Highest floor</p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2">
                  <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums">{result.score}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Score</p>
                </div>
              </div>
            )}
            {result.floor_complete && result.unlocked_next && (
              <p className="text-sm text-emerald-600 dark:text-emerald-400 font-medium">
                Floor complete — the next floor is unlocked.
              </p>
            )}
            {result.record?.is_new && (
              <p className="text-xs text-rose-500 flex items-center gap-1.5 rounded-lg bg-rose-500/5 px-3 py-2">
                <Lock className="h-3.5 w-3.5" />
                Cross-faculty record takeover!
              </p>
            )}
            {result.archive && (
              <p className="text-xs text-rose-500 rounded-lg bg-rose-500/5 px-3 py-2">
                {result.archive.first
                  ? 'FIRST SOLVER — you are the first to crack this IMPOSSIBLE challenge!'
                  : 'Added to the R1 IMPOSSIBLE Archive.'}
              </p>
            )}
            <Button variant="outline" size="sm" onClick={() => { setExercise(null); setResult(null); }}>
              Climb again
            </Button>
          </CardContent>
        </Card>
      )}

      {!exercise && !loading && (
        <Card>
          <CardContent className="py-10 text-center text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
            You are on Floor {floor}. Generate an exercise and solve{' '}
            {(progress?.exercises_per_floor ?? 5) - solved > 0
              ? `${(progress?.exercises_per_floor ?? 5) - solved} more`
              : 'the remaining challenges'}{' '}
            to advance to Floor {floor + 1}.
          </CardContent>
        </Card>
      )}
    </div>
  );
}
