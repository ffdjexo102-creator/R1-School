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

export interface TowerExerciseView {
  id: string;
  floor: number;
  difficulty: string;
  title: string | null;
  question: string;
  options: string[] | null;
  hints: string[];
  source: 'ai' | 'builtin';
  /** Academic identity from the faculty syllabus ladder. */
  topic?: string | null;
  learningObjective?: string | null;
  questionType?: string | null;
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
        if (/API key|OpenRouter|key/i.test(msg)) {
          setError('No OpenRouter key connected — floors 5+ need AI. Connect a key in AI settings to climb further.');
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
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/tower/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exerciseId: exercise.id,
          answer,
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
    if (!exercise?.options || result) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
      const key = e.key.toLowerCase();
      let idx = -1;
      if (/^[1-9]$/.test(key)) idx = Number(key) - 1;
      else if (/^[a-d]$/.test(key)) idx = key.charCodeAt(0) - 97;
      if (idx >= 0 && idx < exercise.options!.length) {
        e.preventDefault();
        setAnswer(choiceKeyId(idx));
        return;
      }
      if (e.key === 'Enter' && answer && !submitting) {
        e.preventDefault();
        submit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise, answer, submitting, result]);

  const scorePreview = exercise ? attemptScore(Date.now() - startedAt.current, hintsUsed) : 0;

  return (
    <div className="space-y-4">
      {/* ── Floor worksheet header ─────────────────────────────────────────── */}
      <Card>
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400 dark:text-slate-500">
                {towerName} · Examination
              </p>
              <p className="text-2xl font-black tracking-tight text-slate-900 dark:text-white mt-0.5">
                FLOOR {floor}
                <span className={cn('ml-2 align-middle rounded border px-1.5 py-0.5 text-[10px] font-semibold', difficultyClasses(difficulty))}>
                  {difficultyLabel(difficulty)}
                </span>
              </p>
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-500 sm:text-right leading-relaxed">
              Solve <span className="font-semibold text-slate-600 dark:text-slate-300">{perFloor}</span> exercises to
              advance.<br />
              Score: start at 1000 — hints −100, each minute −60.
            </p>
          </div>

          {/* Segmented floor progress */}
          <div>
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              <span>Floor progress</span>
              <span className="tabular-nums">
                {solved} / {perFloor} exercises
              </span>
            </div>
            <div className="flex items-center gap-1.5" role="img" aria-label={`${solved} of ${perFloor} exercises solved`}>
              {Array.from({ length: perFloor }).map((_, i) => (
                <span
                  key={i}
                  className={cn(
                    'h-1.5 flex-1 rounded-full transition-colors',
                    i < solved ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700',
                  )}
                />
              ))}
            </div>
          </div>

          <Button
            onClick={generate}
            disabled={loading || submitting}
            className="w-full sm:w-auto"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            {exercise ? 'Generate new exercise' : prefetchReady ? 'Next exercise — ready' : 'Generate exercise'}
          </Button>
          {prefetchReady && !exercise && (
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
              Your next examination has been prepared and is ready.
            </p>
          )}
          {floor >= 1000 && (
            <p className="text-xs text-rose-500 flex items-center gap-1.5">
              IMPOSSIBLE floors are archived permanently in the R1 IMPOSSIBLE Archive and can only be attempted at IMPOSSIBLE difficulty.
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

      {/* ── The examination sheet ──────────────────────────────────────────── */}
      {exercise && !loading && (
        <Card>
          <CardContent className="p-5 space-y-4" aria-live="polite">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
                Challenge · Floor {exercise.floor} · {difficultyLabel(exercise.difficulty)}
              </p>
              {exercise.source === 'ai' ? (
                <Badge variant="secondary" className="text-[10px]">
                  Set by the Faculty examiner
                </Badge>
              ) : (
                <Badge variant="secondary" className="text-[10px]">
                  Foundation paper
                </Badge>
              )}
            </div>
            {exercise.title && (
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {exercise.title}
              </h3>
            )}
            {(exercise.topic || exercise.questionType) && (
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 border-l-2 border-slate-200 dark:border-slate-700 pl-3">
                {exercise.topic && <span className="font-semibold">{exercise.topic}</span>}
                {exercise.topic && exercise.questionType ? ' · ' : ''}
                {exercise.questionType && <span className="capitalize">{exercise.questionType.replace(/-/g, ' ')}</span>}
              </p>
            )}
            <p className="text-[17px] leading-8 text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words max-w-prose">
              {exercise.question}
            </p>

            {exercise.options ? (
              <div className="space-y-2 pt-1" role="radiogroup" aria-label="Answer choices">
                {exercise.options.map((opt, i) => {
                  const keyId = choiceKeyId(i);
                  const selected = answer === keyId;
                  return (
                    <button
                      key={i}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={`${String.fromCharCode(65 + i)}. ${opt}`}
                      onClick={() => setAnswer(keyId)}
                      className={cn(
                        'w-full flex items-start gap-3 rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900',
                        selected
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold tabular-nums',
                          selected
                            ? 'bg-primary text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400',
                        )}
                      >
                        {String.fromCharCode(65 + i)}
                      </span>
                      <span className="pt-0.5">{opt}</span>
                    </button>
                  );
                })}
                <p className="text-[10px] text-slate-400 pt-0.5">
                  Select with the mouse or press A–D / 1–4 · Enter submits.
                </p>
              </div>
            ) : (
              <textarea
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Type your answer…"
                rows={3}
                aria-label="Your answer"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            )}

            {exercise.hints.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {hintsShown.map((h, i) => (
                  <p key={i} className="text-xs text-amber-700 dark:text-amber-400 border-l-2 border-amber-400/60 pl-3 py-1">
                    <span className="font-bold">Hint {i + 1}.</span> {h}
                  </p>
                ))}
                {hintsShown.length < exercise.hints.length && (
                  <Button variant="ghost" size="sm" onClick={revealHint} className="text-xs">
                    Reveal hint ({hintsShown.length + 1}/{exercise.hints.length}) &mdash; costs score
                  </Button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-400 tabular-nums">
                Current score: <b className="text-slate-600 dark:text-slate-300">{scorePreview}</b>/1000
              </span>
              <Button onClick={submit} disabled={submitting || !answer.trim()}>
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
