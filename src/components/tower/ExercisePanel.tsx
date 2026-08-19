'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Lock, Sparkles, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { type MyTowerProgress } from '@/lib/supabase/tower';
import { attemptScore } from '@/lib/tower/xp';
import { choiceKeyId } from '@/lib/tower/grading';

export interface TowerExerciseView {
  id: string;
  floor: number;
  difficulty: string;
  title: string | null;
  question: string;
  options: string[] | null;
  hints: string[];
  source: 'ai' | 'builtin';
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

function floorDots(solved: number, total: number) {
  return Array.from({ length: total }).map((_, i) =>
    i < solved ? '●' : '○',
  );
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

  const generate = async () => {
    setError(null);
    setResult(null);
    setHintsShown([]);
    setHintsUsed(0);
    setAnswer('');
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
    } catch {
      setError('Network error while submitting the answer.');
    } finally {
      setSubmitting(false);
    }
  };

  const scorePreview = exercise ? attemptScore(Date.now() - startedAt.current, hintsUsed) : 0;

  return (
    <div className="space-y-4">
      {/* Progression header: server-derived floor + progress (no manual selection) */}
      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Current Floor
              </p>
              <p className="text-2xl font-black text-slate-900 dark:text-white">FLOOR {floor}</p>
            </div>
            <Badge variant="secondary" className="text-[10px]">
              {towerName} · {difficulty}
            </Badge>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Progress</span>
              <span>
                {solved} / {perFloor} exercises
              </span>
            </div>
            <div className="flex items-center gap-1 font-mono text-lg tracking-tight">
              {floorDots(solved, perFloor).map((d, i) => (
                <span
                  key={i}
                  className={cn(
                    d === '●'
                      ? 'text-emerald-500'
                      : 'text-slate-300 dark:text-slate-600',
                  )}
                >
                  {d}
                </span>
              ))}
            </div>
          </div>

          <Button
            onClick={generate}
            disabled={loading || submitting}
            className="w-full sm:w-auto"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : exercise ? (
              <Sparkles className="h-4 w-4 mr-2" />
            ) : (
              <Sparkles className="h-4 w-4 mr-2" />
            )}
            {exercise ? 'Generate new exercise' : 'Generate exercise'}
          </Button>
          {floor >= 1000 && (
            <p className="text-xs text-rose-500 flex items-center gap-1.5">
              IMPOSSIBLE floors are archived permanently in the R1 IMPOSSIBLE Archive and can only be attempted at IMPOSSIBLE difficulty.
            </p>
          )}
        </CardContent>
      </Card>

      {error && (
        <Card>
          <CardContent className="py-3 flex items-center gap-2 text-rose-500 text-sm">
            <AlertCircle className="h-4 w-4" />
            {error}
          </CardContent>
        </Card>
      )}

      {/* Exercise */}
      {exercise && (
        <Card>
          <CardContent className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="secondary" className="text-[10px]">
                {towerName} · Floor {exercise.floor} · {exercise.difficulty}
              </Badge>
              {exercise.source === 'ai' && (
                <Badge className="text-[10px] gap-1 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 border-blue-500/30">
                  <Sparkles className="h-2.5 w-2.5" /> NIM
                </Badge>
              )}
            </div>
            {exercise.title && (
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {exercise.title}
              </h3>
            )}
            <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
              {exercise.question}
            </p>

            {exercise.options ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {exercise.options.map((opt, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setAnswer(choiceKeyId(i))}
                    className={cn(
                      'rounded-lg border px-3 py-2 text-left text-sm font-medium transition-colors',
                      answer === String(i)
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600',
                    )}
                  >
                    {String.fromCharCode(65 + i)}. {opt}
                  </button>
                ))}
              </div>
            ) : (
              <textarea
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Type your answer…"
                rows={3}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            )}

            {exercise.hints.length > 0 && (
              <div className="space-y-1.5">
                {hintsShown.map((h, i) => (
                  <p key={i} className="text-xs text-amber-600 dark:text-amber-400 bg-amber-500/5 rounded-lg px-3 py-2">
                    Hint {i + 1}: {h}
                  </p>
                ))}
                {hintsShown.length < exercise.hints.length && (
                  <Button variant="ghost" size="sm" onClick={revealHint} className="text-xs">
                    Reveal hint ({hintsShown.length + 1}/{exercise.hints.length}) &mdash; costs score
                  </Button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              <span className="text-xs text-slate-400">
                Score now: <b>{scorePreview}</b>/1000 (hints cost 100, every minute costs 60)
              </span>
              <Button onClick={submit} disabled={submitting || !answer.trim()}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                Submit answer
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Result */}
      {result && (
        <Card
          className={cn(
            result.correct
              ? 'border-emerald-300 dark:border-emerald-800'
              : 'border-rose-300 dark:border-rose-800',
          )}
        >
          <CardContent className="p-5 space-y-3">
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
                  <p className="text-lg font-black text-emerald-500">+{result.xp_awarded}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Floor XP</p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2">
                  <p className="text-lg font-black text-slate-900 dark:text-white">
                    Stage {result.stage} · L{result.level}
                  </p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">
                    {result.leveled_up ? 'Leveled up!' : 'Progress'}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2">
                  <p className="text-lg font-black text-slate-900 dark:text-white">{result.highest_floor}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Highest floor</p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2">
                  <p className="text-lg font-black text-slate-900 dark:text-white">{result.score}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Score</p>
                </div>
              </div>
            )}
            {result.floor_complete && result.unlocked_next && (
              <p className="text-sm text-emerald-600 dark:text-emerald-400 font-medium">
                Floor complete — next floor unlocked.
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
          <CardContent className="py-10 text-center text-sm text-slate-400">
            You are on Floor {floor}. Complete exercises here to climb to the next floor.
          </CardContent>
        </Card>
      )}
    </div>
  );
}
