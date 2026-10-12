'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { R1Masthead, R1Section, R1Meter, R1Index, R1Loading, R1Error } from '@/components/r1/R1';
import { R1Textarea } from '@/components/r1/R1Forms';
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
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker="R1 University · Assessment cycles"
        title="Assessments"
        lede="Deterministic cycles drawn from the item bank — results feed your mastery, progression and XP. Each cycle is limited to one attempt per period."
        meta={domainName ? domainName : undefined}
        action={
          <Button variant="outline" size="sm" className="text-xs font-medium" onClick={() => router.push('/dashboard')}>
            Back to overview
          </Button>
        }
      />

      {error && <R1Error message={error} onRetry={load} />}

      {loading && <R1Loading label="Loading assessment cycles" rows={3} />}

      {/* ── Cycles — R1 ledger ─────────────────────────────────────────────── */}
      {!loading && quizState === 'idle' && (
        <R1Section label="Cycles" hint={`${cycles.length} assessment windows`}>
          <ol className="mt-1">
            {cycles.map((c, i) => {
              const info = CYCLE_INFO[c.cycle_type];
              const current = c.cycle_key === c.current_key;
              const done = c.status === 'completed' && current;
              return (
                <li key={c.cycle_type} className="border-t border-slate-200 py-4 last:border-b dark:border-slate-800">
                  <div className="flex items-start gap-4">
                    <R1Index n={i + 1} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                        {info.label}{' '}
                        <span className="ml-1 text-[11px] font-medium normal-case tracking-normal text-slate-400">
                          {info.cadence}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{info.blurb}</p>
                      <p className="mt-1 text-[11px] tabular-nums text-slate-500">
                        {c.status === 'completed' ? (
                          <>{c.passed ? 'Passed' : 'Failed'} · {c.score}%{!current && ` · ${c.cycle_key}`}</>
                        ) : c.status === 'open' ? (
                          <>In progress — resume to continue.</>
                        ) : (
                          <>Not taken this {c.cycle_type} period.</>
                        )}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      className="shrink-0 gap-1.5 text-xs"
                      variant={done ? 'outline' : 'default'}
                      disabled={done}
                      onClick={() => start(c.cycle_type)}
                    >
                      {done ? 'Completed' : c.status === 'open' ? 'Resume' : 'Start'} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        </R1Section>
      )}

      {/* ── Quiz ───────────────────────────────────────────────────────────── */}
      {quizState !== 'idle' && quizState !== 'done' && q && (
        <R1Section label={`${CYCLE_INFO[cycleType].label} assessment`} hint={`${index + 1} / ${questions.length} · ${cycleKey}`}>
          <div className="mx-auto max-w-2xl border-t-2 border-slate-900 pt-5 dark:border-slate-100">
            <div className="space-y-5">
            <R1Meter
              value={((index + (quizState === 'submitting' ? 1 : 0)) / questions.length) * 100}
              label={`${CYCLE_INFO[cycleType].label} assessment`}
              detail={`${index + 1} / ${questions.length}`}
            />
            <h2 className="r1-display text-[22px] leading-snug text-slate-900 dark:text-white">
              {q.prompt}
            </h2>

            {q.question_type === 'multiple_choice' && (
              <ol className="mt-1">
                {q.options.map((opt, i) => (
                  <li key={i} className="border-t border-slate-200 last:border-b dark:border-slate-800">
                    <button
                      type="button"
                      disabled={quizState === 'submitting'}
                      onClick={() => answerCurrent(i)}
                      className="group flex w-full items-center gap-4 px-1 py-3.5 text-left disabled:opacity-50"
                    >
                      <R1Index n={i + 1} />
                      <span className="min-w-0 flex-1 text-[14px] font-medium text-slate-800 group-hover:underline group-hover:underline-offset-4 dark:text-slate-200">
                        {opt}
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ol>
            )}

            {q.question_type === 'true_false' && (
              <ol className="mt-1">
                {[true, false].map((v, i) => (
                  <li key={String(v)} className="border-t border-slate-200 last:border-b dark:border-slate-800">
                    <button
                      type="button"
                      disabled={quizState === 'submitting'}
                      onClick={() => answerCurrent(v)}
                      className="group flex w-full items-center gap-4 px-1 py-3.5 text-left disabled:opacity-50"
                    >
                      <R1Index n={i + 1} />
                      <span className="min-w-0 flex-1 text-[14px] font-semibold text-slate-800 group-hover:underline group-hover:underline-offset-4 dark:text-slate-200">
                        {v ? 'True' : 'False'}
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ol>
            )}

            {q.grading_mode === 'human_review' && (
              <div className="space-y-3">
                <R1Textarea
                  value={freeText}
                  onChange={(e) => setFreeText(e.target.value.slice(0, 4000))}
                  rows={5}
                  placeholder="Write your answer — a teacher will review it. It never counts against you until it has a verdict."
                  aria-label="Written answer"
                />
                <Button
                  className="w-full gap-1.5 text-xs font-semibold"
                  disabled={freeText.trim().length === 0 || quizState === 'submitting'}
                  onClick={() => answerCurrent(freeText.trim())}
                >
                  {isLast ? 'Finish' : 'Next'} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            )}

            {quizState === 'submitting' && (
              <p className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Grading server-side…
              </p>
            )}
            </div>
          </div>
        </R1Section>
      )}

      {/* ── Result ─────────────────────────────────────────────────────────── */}
      {quizState === 'done' && result && (
        <R1Section label="Result" hint={`${result.correct} of ${result.total} correct`}>
          <div className="mx-auto max-w-2xl border-t-2 border-slate-900 pt-5 dark:border-slate-100">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              {result.passed ? 'Assessment passed' : 'Keep practising'}
            </p>
            <p className="r1-display mt-1.5 text-[30px] leading-tight tabular-nums text-slate-900 dark:text-white">
              {result.score}%
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {result.correct} of {result.total} auto-graded questions correct
              {result.decision === 'level_up' && ` · Level ${result.from_level} → ${result.to_level}`}
              {result.decision === 'stage_up' && ` · Stage advance — now Stage ${result.to_stage} · Level ${result.to_level}`}
              {result.xp_awarded != null && ' · XP awarded (server-validated)'}
            </p>
            <div className="mt-4 max-w-md">
              <R1Meter value={result.score} label="Assessment score" detail={`${result.score}%`} />
            </div>
            {result.decision === 'none' && result.reasons.length > 0 && (
              <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
                <p className="r1-section-label text-slate-400 dark:text-slate-500">
                  Why no advancement yet
                </p>
                {result.reasons.map((r) => (
                  <p key={r} className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">• {r}</p>
                ))}
              </div>
            )}
            <Button className="mt-5 w-full gap-1.5 text-xs font-semibold" onClick={() => setQuizState('idle')}>
              Back to assessments
            </Button>
          </div>
        </R1Section>
      )}
    </div>
  );
}