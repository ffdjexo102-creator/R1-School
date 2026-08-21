'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Flag,
  LineChart,
  Loader2,
  Sparkles,
  Target,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import type { R1ClientQuestion } from '@/lib/r1/assessment/integrity';

interface CycleStatus {
  cycle_type: 'weekly' | 'monthly' | 'yearly';
  cycle_key: string;
  current_key: string;
  status: 'none' | 'open' | 'completed';
  score: number | null;
  passed: boolean | null;
  attempt_id: string | null;
  completed_at: string | null;
}

interface StartResponse {
  ok: boolean;
  resuming: boolean;
  assessment_id: string;
  attempt_id: string;
  cycle_type: string;
  cycle_key: string;
  questions: R1ClientQuestion[];
  pass_mark: number | null;
}

interface SubmitResult {
  score: number;
  correct: number;
  total: number;
  passed: boolean;
  decision: string;
  from_level: number;
  to_level: number;
  to_stage: number;
  reasons: string[];
  mastery: number;
  milestone: string;
  xp_awarded: number | null;
}

type QuizState = 'idle' | 'running' | 'submitting' | 'done';

const CYCLE_INFO: Record<string, { label: string; blurb: string; cadence: string }> = {
  weekly: {
    label: 'Weekly',
    blurb: 'Retrieval check on this week\u2019s path — due reviews and weak skills first.',
    cadence: 'one per week',
  },
  monthly: {
    label: 'Monthly',
    blurb: 'Broader sweep: ~60% current stage, ~40% transfer from earlier stages.',
    cadence: 'one per month',
  },
  yearly: {
    label: 'Yearly',
    blurb: 'The strict gate: stage advancement evidence, spanning your whole journey.',
    cadence: 'one per year',
  },
};

export default function AssessmentsPage() {
  const router = useRouter();
  const [cycles, setCycles] = useState<CycleStatus[]>([]);
  const [domainName, setDomainName] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [quizState, setQuizState] = useState<QuizState>('idle');
  const [cycleType, setCycleType] = useState<'weekly' | 'monthly' | 'yearly'>('weekly');
  const [cycleKey, setCycleKey] = useState('');
  const [attemptId, setAttemptId] = useState('');
  const [questions, setQuestions] = useState<R1ClientQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<unknown>(null);
  const [freeText, setFreeText] = useState('');
  const [answers, setAnswers] = useState<
    { question_id: string; answer: unknown; response_time_ms: number; attempts_count: number; confidence: number }[]
  >([]);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const questionStartedAt = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/r1/assessments');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      setCycles(data.cycles ?? []);
      setDomainName(data.domain?.name ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load assessments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const start = async (type: 'weekly' | 'monthly' | 'yearly') => {
    setError('');
    setQuizState('running');
    setCycleType(type);
    setIndex(0);
    setSelected(null);
    setAnswers([]);
    setResult(null);
    try {
      const res = await fetch('/api/r1/assessments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cycle_type: type }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to start the assessment.');
      }
      const data: StartResponse = await res.json();
      setAttemptId(data.attempt_id);
      setCycleKey(data.cycle_key);
      setQuestions(data.questions ?? []);
      questionStartedAt.current = Date.now();
      if (!data.questions || data.questions.length === 0) {
        throw new Error('No questions available for this cycle.');
      }
      setQuizState('running');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start the assessment.');
      setQuizState('idle');
    }
  };

  const q = questions[index];
  const isLast = index >= questions.length - 1;

  const answerCurrent = (value: unknown) => {
    const answer = {
      question_id: q.id,
      answer: value,
      response_time_ms: Math.max(250, Date.now() - questionStartedAt.current),
      attempts_count: 1,
      confidence: 3,
    };
    const next = [...answers, answer];
    if (isLast) {
      setAnswers(next);
      void submitAttempt(next);
    } else {
      setAnswers(next);
      setIndex(index + 1);
      setSelected(null);
      setFreeText('');
      questionStartedAt.current = Date.now();
    }
  };

  const submitAttempt = async (finalAnswers: typeof answers) => {
    setQuizState('submitting');
    setError('');
    try {
      const res = await fetch('/api/r1/assessments/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attempt_id: attemptId, answers: finalAnswers }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      if (!body.complete) {
        setError(`Not all questions answered (${body.remaining} remaining).`);
        setQuizState('running');
        return;
      }
      setResult(body.result);
      setQuizState('done');
      void load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to submit the assessment.');
      setQuizState('running');
    }
  };

  const canStart = (c: CycleStatus) => c.status !== 'completed' || c.cycle_key !== c.current_key;

  return (
    <div className="max-w-4xl mx-auto py-8 space-y-6">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={() => router.push('/dashboard')}
          aria-label="Back to dashboard"
          className="h-10 w-10 shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:text-slate-300 dark:hover:bg-slate-800 transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
            <LineChart className="h-6 w-6 text-primary shrink-0" /> R1 Assessments
            {domainName && (
              <Badge variant="secondary" className="text-[10px] uppercase tracking-wider">
                {domainName}
              </Badge>
            )}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Deterministic cycles drawn from the item bank — results feed your mastery,
            progression and XP. Each cycle is limited to one attempt per period.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-500/10 dark:border-rose-500/30 p-3 text-sm text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading assessment cycles…
        </div>
      )}

      {/* ── Cycle cards ────────────────────────────────────────────────────── */}
      {!loading && quizState === 'idle' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {cycles.map((c) => {
            const info = CYCLE_INFO[c.cycle_type];
            const current = c.cycle_key === c.current_key;
            const done = c.status === 'completed' && current;
            return (
              <Card key={c.cycle_type} className="dark:bg-slate-900 dark:border-slate-800">
                <CardHeader>
                  <CardTitle className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    {c.cycle_type === 'weekly' ? (
                      <CalendarCheck className="h-4 w-4 text-primary" />
                    ) : c.cycle_type === 'monthly' ? (
                      <Target className="h-4 w-4 text-indigo-500" />
                    ) : (
                      <Flag className="h-4 w-4 text-amber-500" />
                    )}
                    {info.label}
                    <span className="text-[10px] font-medium text-slate-400 normal-case">
                      {info.cadence}
                    </span>
                  </CardTitle>
                  <CardDescription className="dark:text-slate-400">{info.blurb}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {c.status === 'completed' ? (
                    <div className="flex items-center gap-2 text-sm">
                      <Badge variant={c.passed ? 'success' : 'destructive'} className="text-xs">
                        {c.passed ? 'Passed' : 'Failed'} · {c.score}%
                      </Badge>
                      {!current && <span className="text-xs text-slate-400">({c.cycle_key})</span>}
                    </div>
                  ) : c.status === 'open' ? (
                    <p className="text-xs text-amber-600 dark:text-amber-400">In progress — resume to continue.</p>
                  ) : (
                    <p className="text-xs text-slate-400">Not taken this {c.cycle_type} period.</p>
                  )}
                  <Button
                    className="w-full text-xs font-semibold"
                    variant={done ? 'outline' : 'default'}
                    disabled={done}
                    onClick={() => start(c.cycle_type)}
                  >
                    {done ? 'Completed' : c.status === 'open' ? 'Resume' : 'Start'} <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* ── Quiz ───────────────────────────────────────────────────────────── */}
      {quizState !== 'idle' && quizState !== 'done' && q && (
        <Card className="max-w-2xl mx-auto dark:bg-slate-900 dark:border-slate-800">
          <CardContent className="p-6 space-y-5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-semibold uppercase tracking-wider">
                {CYCLE_INFO[cycleType].label} assessment — {cycleKey}
              </span>
              <span>
                {index + 1} / {questions.length}
              </span>
            </div>
            <Progress
              value={((index + (quizState === 'submitting' ? 1 : 0)) / questions.length) * 100}
              className="h-1.5"
            />
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 leading-snug">
              {q.prompt}
            </h2>

            {q.question_type === 'multiple_choice' && (
              <div className="space-y-2">
                {q.options.map((opt, i) => (
                  <button
                    key={i}
                    type="button"
                    disabled={quizState === 'submitting'}
                    onClick={() => answerCurrent(i)}
                    className={cn(
                      'w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition-colors',
                      'border-slate-200 dark:border-slate-700 hover:border-primary/60',
                      'text-slate-700 dark:text-slate-200'
                    )}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}

            {q.question_type === 'true_false' && (
              <div className="grid grid-cols-2 gap-3">
                {[true, false].map((v) => (
                  <button
                    key={String(v)}
                    type="button"
                    disabled={quizState === 'submitting'}
                    onClick={() => answerCurrent(v)}
                    className="px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold hover:border-primary/60"
                  >
                    {v ? 'True' : 'False'}
                  </button>
                ))}
              </div>
            )}

            {q.grading_mode === 'human_review' && (
              <div className="space-y-2">
                <textarea
                  value={freeText}
                  onChange={(e) => setFreeText(e.target.value.slice(0, 4000))}
                  rows={5}
                  placeholder="Write your answer — a teacher will review it. It never counts against you until it has a verdict."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent p-3 text-sm outline-none focus:border-primary/60"
                />
                <Button
                  className="w-full text-xs font-semibold"
                  disabled={freeText.trim().length === 0 || quizState === 'submitting'}
                  onClick={() => answerCurrent(freeText.trim())}
                >
                  {isLast ? 'Finish' : 'Next'} <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                </Button>
              </div>
            )}

            {quizState === 'submitting' && (
              <p className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Grading server-side…
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── Result ─────────────────────────────────────────────────────────── */}
      {quizState === 'done' && result && (
        <div className="max-w-2xl mx-auto space-y-5">
          <Card className="p-5 sm:p-8 text-center dark:bg-slate-900 dark:border-slate-800">
            <div
              className={cn(
                'h-16 w-16 rounded-full mx-auto flex items-center justify-center',
                result.passed
                  ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                  : 'bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
              )}
            >
              {result.passed ? <CheckCircle2 className="h-8 w-8" /> : <XCircle className="h-8 w-8" />}
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-4">
              {result.passed ? 'Assessment passed' : 'Keep practising'}
            </h2>
            <p className="text-4xl font-extrabold text-slate-900 dark:text-slate-100 mt-2">
              {result.score}%
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {result.correct} of {result.total} auto-graded questions correct
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
              {result.decision === 'level_up' && (
                <Badge variant="success">
                  <TrendingUp className="h-3 w-3 mr-1" /> Level {result.from_level} → {result.to_level}
                </Badge>
              )}
              {result.decision === 'stage_up' && (
                <Badge variant="success">
                  <TrendingUp className="h-3 w-3 mr-1" /> Stage advance — now Stage {result.to_stage} · Level {result.to_level}
                </Badge>
              )}
              {result.xp_awarded != null && (
                <Badge variant="secondary">
                  <Sparkles className="h-3 w-3 mr-1" /> +XP awarded (server-validated)
                </Badge>
              )}
            </div>
            {result.decision === 'none' && result.reasons.length > 0 && (
              <div className="text-left mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Why no advancement yet
                </p>
                {result.reasons.map((r) => (
                  <p key={r} className="text-xs text-slate-500 dark:text-slate-400">• {r}</p>
                ))}
              </div>
            )}
          </Card>
          <Button className="w-full" onClick={() => setQuizState('idle')}>
            Back to assessments
          </Button>
        </div>
      )}
    </div>
  );
}