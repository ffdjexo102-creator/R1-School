'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Sparkles,
  Target,
  Brain,
  Rocket,
  Gauge,
  Route,
  ShieldCheck,
  Clock,
  Flag,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { DIMENSION_LABELS } from '@/lib/r1/dimensions';
import { deriveDomainCardState, pickCanonicalDomainRows } from '@/lib/r1/domains/identity';
import type { R1Answer, R1AssessmentCoverage, R1Domain, R1Me, R1Question } from '@/lib/r1/types';

type Step = 'intro' | 'select' | 'quiz' | 'analyzing' | 'results';

const ANALYSIS_STAGES = [
  { icon: Brain, label: 'Analyzing your answers…' },
  { icon: Target, label: 'Scoring learning dimensions…' },
  { icon: Sparkles, label: 'Computing your Stage & Level…' },
  { icon: Rocket, label: 'Building your learning path…' },
];

/** First answer is authoritative — the answer locks after 500ms. */
const AUTO_ADVANCE_MS = 500;

export default function WelcomePage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('intro');
  const [domains, setDomains] = useState<R1Domain[]>([]);
  const [loadError, setLoadError] = useState('');
  const [domain, setDomain] = useState<R1Domain | null>(null);
  const [questions, setQuestions] = useState<R1Question[]>([]);
  const [attemptId, setAttemptId] = useState('');
  const [answers, setAnswers] = useState<R1Answer[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [confidence, setConfidence] = useState(3);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [analysisStage, setAnalysisStage] = useState(0);
  const [r1, setR1] = useState<R1Me | null>(null);
  const [submitError, setSubmitError] = useState('');
  const [freeText, setFreeText] = useState('');
  const questionStartedAt = useRef<number>(0);
  const freeTextRef = useRef('');
  const advancedRef = useRef(false);
  const [declaredStage, setDeclaredStage] = useState<number | null>(null);
  const [booting, setBooting] = useState(true);

  // Server-authoritative self-check: a user who already completed the Welcome
  // Experience is never shown it again (the middleware gate covers hard
  // navigations; this covers soft navigations like in-app links). The
  // decision comes from /api/r1/me → profiles.r1_onboarded — never client
  // state.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/r1/me')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        if (cancelled) return;
        if (data.configured === false) {
          setBooting(false);
          return;
        }
        if (data?.r1?.onboarded === true) {
          router.replace('/dashboard');
          return;
        }
        setBooting(false);
      })
      .catch(() => {
        if (!cancelled) setBooting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  // Persist the self-declared starting stage (intent, never authority — the
  // diagnostic decides the academic placement). Fire-and-forget: a failed
  // save must not block the welcome flow.
  const chooseDeclaredStage = (stage: number | null) => {
    setDeclaredStage(stage);
    void fetch('/api/r1/declared-stage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage }),
    }).catch(() => {});
  };

  useEffect(() => {
    fetch('/api/r1/domains')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        // ONE canonical slug → ONE card. The server already dedupes; this is
        // the client-side safety net so stale/duplicate data can never render
        // the same domain twice (e.g. once ready and once coming-soon).
        const domains = pickCanonicalDomainRows(data.domains ?? []);
        if (domains.length) setDomains(domains);
        else setLoadError('No R1 domains available yet.');
      })
      .catch((e) => setLoadError(e.message || 'Failed to load domains.'));
  }, []);

  // Deterministic "analyzing" sequence — a pure timed UI, no LLM involved.
  useEffect(() => {
    if (step !== 'analyzing') return;
    setAnalysisStage(0);
    const timer = setInterval(() => {
      setAnalysisStage((s) => {
        if (s >= ANALYSIS_STAGES.length - 1) {
          clearInterval(timer);
          return s;
        }
        return s + 1;
      });
    }, 750);
    return () => clearInterval(timer);
  }, [step]);

  // Once the analysis completes, load the persisted R1 snapshot.
  useEffect(() => {
    if (step !== 'analyzing') return;
    const t = setTimeout(() => {
      fetch('/api/r1/me')
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then((data) => {
          if (data.configured === false) {
            setSubmitError('The R1 diagnostic is not configured yet. Ask your administrator to apply the R1 migration.');
            setStep('select');
            return;
          }
          setR1(data.r1);
          setStep('results');
        })
        .catch(() => {
          setSubmitError('Could not load your results. Please try again.');
          setStep('select');
        });
    }, ANALYSIS_STAGES.length * 750 + 300);
    return () => clearTimeout(t);
  }, [step]);

  const startAssessment = async (d: R1Domain) => {
    setLoadError('');
    setDomain(d);
    setIndex(0);
    setAnswers([]);
    setConfidence(3);
    setSubmitting(true);
    try {
      const res = await fetch('/api/r1/assessment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain_id: d.id }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to start the diagnostic.');
      }
      const data = await res.json();
      setAttemptId(data.attempt.id);
      // Fully-answered attempt that never finalized (a previous submit lost
      // its response, or a refresh resumed after all answers were stored):
      // there is nothing left to answer — a finalize-only submit completes it.
      if (Array.isArray(data.questions) && data.questions.length === 0) {
        void submitAssessment([], data.attempt.id);
        return;
      }
      setQuestions(data.questions);
      setStep('quiz');
      questionStartedAt.current = Date.now();
      setElapsedSec(0);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Failed to start the diagnostic.');
    } finally {
      setSubmitting(false);
    }
  };

  const q = questions[index];
  const isLast = index >= questions.length - 1;

  // Per-question timer (auto-starts when the question renders).
  useEffect(() => {
    if (step !== 'quiz' || !q) return;
    questionStartedAt.current = Date.now();
    setElapsedSec(0);
    setFreeText('');
    freeTextRef.current = '';
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - questionStartedAt.current) / 1000));
    }, 250);
    return () => clearInterval(timer);
  }, [step, index, q]);

  // First answer is authoritative: pick → lock → auto-advance after 500ms.
  // Free-text (IMPOSSIBLE) items lock on first submission of the textarea.
  const pickOption = (i: number) => {
    if (!q || selected !== null || advancedRef.current) return;
    setSelected(i);
  };

  const submitFreeText = () => {
    if (!q || q.question_type !== 'free_text' || selected !== null || advancedRef.current) return;
    const text = freeText.trim();
    if (!text) return;
    setSelected(0);
  };

  useEffect(() => {
    if (selected === null || step !== 'quiz' || advancedRef.current) return;
    advancedRef.current = true;
    const timer = setTimeout(() => {
      const elapsed = Math.min(Date.now() - questionStartedAt.current, 3600_000);
      const answer =
        q.question_type === 'free_text' ? freeTextRef.current : (selected as number);
      const entry: R1Answer = {
        question_id: q.id,
        answer,
        response_time_ms: elapsed,
        attempts_count: 1,
        confidence,
      };
      setAnswers((prev) => [...prev, entry]);
      if (isLast) {
        submitAssessment([...answers, entry]);
        return;
      }
      setIndex((i) => i + 1);
      setSelected(null);
      setConfidence(3);
      advancedRef.current = false;
    }, AUTO_ADVANCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, step, index, isLast]);

  // Spec §3.8-3.11: a question that times out is a FINAL answer. The client
  // countdown auto-submits with timed_out:true — the server forces the item to
  // its full time budget and marks it incorrect (the learner can never
  // manufacture a correct answer from a timeout).
  useEffect(() => {
    if (step !== 'quiz' || !q || selected !== null || advancedRef.current) return;
    const limitMs = (q.scoring_metadata?.time_limit_seconds ?? 0) * 1000;
    if (limitMs <= 0) return;
    const timer = setTimeout(() => {
      if (advancedRef.current) return;
      advancedRef.current = true;
      const entry: R1Answer = {
        question_id: q.id,
        answer: null,
        response_time_ms: limitMs,
        attempts_count: 1,
        confidence,
        timed_out: true,
      };
      setAnswers((prev) => [...prev, entry]);
      if (isLast) {
        submitAssessment([...answers, entry]);
        return;
      }
      setIndex((i) => i + 1);
      setSelected(null);
      setConfidence(3);
      advancedRef.current = false;
    }, limitMs);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, index, q, selected, isLast]);

  const submitAssessment = async (all: R1Answer[], attemptOverride?: string) => {
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await fetch('/api/r1/assessment/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attempt_id: attemptOverride ?? attemptId, answers: all }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to submit the diagnostic.');
      }
      setStep('analyzing');
    } catch (e) {
      // Recoverable: the answers stay persisted (or stay in state), so the
      // user can re-pick the same subject to resume — the server resumes the
      // same attempt instead of starting a new one.
      setSubmitError(e instanceof Error ? e.message : 'Failed to submit the diagnostic.');
      setSubmitting(false);
      setStep('select');
      setDomain(null);
      setQuestions([]);
      setAnswers([]);
      setSelected(null);
      setIndex(0);
      advancedRef.current = false;
    }
  };

  const finish = () => {
    router.push('/dashboard');
    router.refresh();
  };

  const dims = r1?.profile ?? null;
  const diagnostics = r1?.profile_detail ?? null;
  const dimensionRows =
    diagnostics?.scoring.dimensions.map((d) => ({
      label: DIMENSION_LABELS[d.dimension] ?? d.dimension,
      score: d.score,
      confidence: d.confidence,
      status: d.status,
    })) ??
    Object.entries(dims ?? {})
      .map(([d, v]) => ({
        label: DIMENSION_LABELS[d as keyof typeof DIMENSION_LABELS] ?? d,
        score: v as number,
        confidence: 0,
        status: 'measured' as const,
      }))
      .filter((row) => row.score != null);

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-50 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-slate-50 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      {/* Top bar */}
      <header className="flex items-center justify-between px-6 py-4 max-w-3xl mx-auto w-full">
        <div className="flex items-center gap-2 font-bold text-lg text-slate-900 dark:text-slate-100">
          <span className="text-primary">R1</span> University
        </div>
        {step !== 'select' && step !== 'intro' && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setStep('select');
              setDomain(null);
              setSubmitError('');
            }}
          >
            <ArrowLeft className="h-4 w-4 mr-1" /> Exit
          </Button>
        )}
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-6 pb-16">
        {/* ── Step 0: Welcome to R1 ────────────────────────────────────────── */}
        {step === 'intro' && (
          <div className="pt-14 md:pt-20 text-center space-y-10">
            <div className="space-y-4">
              <Badge variant="secondary" className="text-[10px] uppercase tracking-wider">
                <Sparkles className="h-3 w-3 mr-1" /> Welcome to R1 University
              </Badge>
              <h1 className="text-4xl md:text-5xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                Welcome to <span className="text-primary">R1</span>
              </h1>
              <p className="text-slate-500 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
                R1 adapts to the way <em>you</em> learn. It supports many areas of learning —
                from Mathematics and Physics to Languages, Economics and beyond. Tell R1 what
                you want to learn, and it will measure your learning profile and place you on
                the right Stage and Level.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-left">
              <Card className="p-5 dark:bg-slate-900 dark:border-slate-800">
                <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-3">
                  <Gauge className="h-5 w-5" />
                </div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  A short diagnostic
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  One focused test measures 11 learning dimensions from your answers — no AI
                  guessing your level.
                </p>
              </Card>
              <Card className="p-5 dark:bg-slate-900 dark:border-slate-800">
                <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-3">
                  <Target className="h-5 w-5" />
                </div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  Your R1 profile
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Focus, reasoning, learning speed and more — a living profile that adapts as
                  you study.
                </p>
              </Card>
              <Card className="p-5 dark:bg-slate-900 dark:border-slate-800">
                <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-3">
                  <Route className="h-5 w-5" />
                </div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  A path that starts where you are
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  R1 places you at the right Stage and Level and builds your first learning path
                  from there.
                </p>
              </Card>
            </div>

            <div className="space-y-3">
              <Button
                className="px-10 py-6 text-base font-semibold"
                onClick={() => setStep('select')}
              >
                What do you want to learn? <ArrowRight className="h-4 w-4 ml-1.5" />
              </Button>
              <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" />
                Deterministic R1 engine — your Stage, Level and profile are computed, never guessed.
              </p>
            </div>

            {/* Self-declared starting stage — intent, not authority. The
                diagnostic measures your real placement; this just tells R1
                where YOU think you are, and the two are always shown
                side by side. */}
            <div className="border-t border-slate-100 dark:border-slate-800 pt-6 text-left">
              <div className="flex items-center gap-2 mb-1">
                <Flag className="h-4 w-4 text-primary" />
                <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  Where do you want to start?
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xl">
                Optional — pick the Stage you believe fits you. R1 stores this as your
                declared stage and measures your assessed stage in the diagnostic.
                They may differ, and that&apos;s fine: your learning path follows the
                assessment.
              </p>
              <div className="flex flex-wrap gap-2 mt-3">
                {[1, 2, 3, 4].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => chooseDeclaredStage(s)}
                    className={cn(
                      'px-4 py-2 rounded-xl border text-sm font-semibold transition-colors',
                      declaredStage === s
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-primary/50'
                    )}
                  >
                    Stage {s}
                  </button>
                ))}
                {declaredStage !== null && (
                  <button
                    type="button"
                    onClick={() => chooseDeclaredStage(null)}
                    className="px-3 py-2 rounded-xl text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Step 1: domain selection ─────────────────────────────────────── */}
        {step === 'select' && (
          <div className="space-y-8 pt-8">
            <div className="text-center space-y-3">
              <Badge variant="secondary" className="text-[10px] uppercase tracking-wider">
                <Sparkles className="h-3 w-3 mr-1" /> R1 Diagnostic Assessment
              </Badge>
              <h1 className="text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                Welcome. Let&apos;s find your <span className="text-primary">Stage</span>.
              </h1>
              <p className="text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
                Pick one subject. A short deterministic diagnostic measures 11 learning dimensions and
                places you on your R1 learning path — no AI guessing, just data.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {domains.map((d) => {
                // Single source of truth for the card state: the operational
                // coverage computed by the backend. A domain is either ready
                // (real assessment starts) or coming-soon — never both.
                const state = deriveDomainCardState(
                  (d as R1Domain & { assessment_coverage?: R1AssessmentCoverage }).assessment_coverage
                );
                const available = state === 'ready';
                return (
                  <Card
                    key={d.slug}
                    className={cn(
                      'p-6 transition-all group relative',
                      available
                        ? 'cursor-pointer hover:shadow-elevated hover:border-primary/50'
                        : 'opacity-70'
                    )}
                    onClick={available ? () => startAssessment(d) : undefined}
                  >
                    <div
                      className="h-12 w-12 rounded-2xl flex items-center justify-center text-2xl mb-4"
                      style={{ backgroundColor: `${d.color}1a`, color: d.color }}
                    >
                      {d.icon}
                    </div>
                    <h3 className="font-bold text-slate-900 dark:text-slate-100">{d.name}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                      {d.description}
                    </p>
                    <div className="mt-4">
                      {available ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary group-hover:gap-2.5 transition-all">
                          Take the diagnostic <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      ) : (
                        <Badge variant="secondary" className="text-[10px]">
                          Coming soon
                        </Badge>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>

            {loadError && (
              <p className="text-center text-sm text-red-500">
                {loadError}
                <span className="block text-xs text-slate-400 mt-1">
                  Make sure migration 20260814000001 has been applied to your Supabase database.
                </span>
              </p>
            )}

            {submitError && (
              <p className="text-center text-sm text-red-500">
                {submitError}
                <span className="block text-xs text-slate-400 mt-1">
                  Pick the same subject to retry — your answers are safe and the
                  diagnostic resumes where it left off.
                </span>
              </p>
            )}
          </div>
        )}

        {/* ── Step 2: quiz ─────────────────────────────────────────────────── */}
        {step === 'quiz' && q && (
          <div className="space-y-6 pt-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="secondary" className="text-[10px] min-w-0 max-w-full">
                <span className="truncate">{domain?.name} • Question {index + 1} of {questions.length}</span>
              </Badge>
              <div className="flex items-center gap-3 min-w-0">
                {q.scoring_metadata?.time_limit_seconds ? (
                  <span
                    className={`shrink-0 flex items-center gap-1 text-[11px] font-medium ${
                      q.scoring_metadata.time_limit_seconds - elapsedSec <= 10
                        ? 'text-red-500'
                        : 'text-slate-400'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />{' '}
                    {Math.max(0, q.scoring_metadata.time_limit_seconds - elapsedSec)}s left
                  </span>
                ) : (
                  <span className="shrink-0 flex items-center gap-1 text-[11px] text-slate-400 font-medium">
                    <Clock className="h-3.5 w-3.5" /> {elapsedSec}s
                  </span>
                )}
                <div className="min-w-0 flex-1 max-w-[160px]">
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full transition-all duration-300"
                      style={{ width: `${((index + (selected !== null ? 1 : 0)) / questions.length) * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div>
              <h2 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-slate-100 leading-snug">
                {q.prompt}
              </h2>
              <p className="text-xs text-slate-400 mt-1.5">
                Difficulty {q.difficulty}/5 — your first answer is the one that counts.
              </p>
            </div>

            {q.question_type === 'free_text' ? (
              <div className="space-y-3">
                <div>
                  <textarea
                    value={freeText}
                    onChange={(e) => {
                      setFreeText(e.target.value);
                      freeTextRef.current = e.target.value;
                    }}
                    disabled={selected !== null}
                    rows={6}
                    maxLength={4000}
                    placeholder="Write your answer — reasoning, design or proof. Your first submission is final."
                    className="w-full rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-sm leading-relaxed resize-y focus:outline-none focus:border-primary/60 disabled:opacity-60"
                  />
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    {q.grading_mode === 'human_review'
                      ? 'IMPOSSIBLE tier — a teacher will review your answer against the rubric.'
                      : 'Your answer is final — no retries.'}{' '}
                    {freeText.length}/4000
                  </p>
                </div>
                <Button
                  className="w-full py-6 text-base font-semibold"
                  disabled={selected !== null || !freeText.trim()}
                  onClick={submitFreeText}
                >
                  {selected !== null ? (
                    'Answer locked — moving on…'
                  ) : (
                    <>
                      Submit answer <ArrowRight className="h-4 w-4 ml-1.5" />
                    </>
                  )}
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {(q.options as string[]).map((opt, i) => {
                  const picked = selected === i;
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={selected !== null}
                      onClick={() => pickOption(i)}
                      className={cn(
                        'text-left px-5 py-4 rounded-2xl border-2 font-medium text-sm transition-all',
                        'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-primary/60',
                        picked &&
                          'border-primary bg-primary/5 text-slate-900 dark:text-slate-100',
                        selected !== null && !picked && 'opacity-60'
                      )}
                    >
                      <span className="inline-flex items-center gap-3">
                        <span
                          className={cn(
                            'h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
                            picked
                              ? 'bg-primary text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          )}
                        >
                          {picked ? <Check className="h-4 w-4" /> : String.fromCharCode(65 + i)}
                        </span>
                        {opt}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-3">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                How confident are you in your answer?
              </p>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setConfidence(c)}
                    className={cn(
                      'h-11 w-11 rounded-full text-sm font-bold border-2 transition-all',
                      confidence >= c
                        ? 'bg-primary text-white border-primary'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-400'
                    )}
                  >
                    {c}
                  </button>
                ))}
                <span className="ml-2 text-xs text-slate-400">
                  {confidence <= 2 ? 'Guessing' : confidence === 3 ? 'Unsure' : 'Confident'}
                </span>
              </div>

              {submitting ? (
                <Button className="w-full py-6 text-base font-semibold" disabled>
                  <span className="flex items-center gap-2">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    Computing your R1 profile…
                  </span>
                </Button>
              ) : (
                <p className="text-center text-xs text-slate-400">
                  {selected !== null
                    ? isLast
                      ? 'Locked — finalizing your diagnostic…'
                      : 'Answer locked — moving on…'
                    : q.question_type === 'free_text'
                      ? 'Write your answer and submit — your first submission is final (no retries).'
                      : 'Choose an option — your first answer is final (no retries).'}
                </p>
              )}
              {submitError && (
                <p className="text-center text-sm text-red-500">{submitError}</p>
              )}
            </div>
          </div>
        )}

        {/* ── Step 3: deterministic analyzing screen (no LLM) ──────────────── */}
        {step === 'analyzing' && (
          <div className="pt-20 flex flex-col items-center text-center space-y-8">
            <div className="relative">
              <div className="h-24 w-24 rounded-full bg-primary/10 border-2 border-primary/30 flex items-center justify-center">
                <div className="h-16 w-16 rounded-full bg-primary/20 flex items-center justify-center animate-pulse">
                  {(() => {
                    const Icon = ANALYSIS_STAGES[analysisStage].icon;
                    return <Icon className="h-8 w-8 text-primary" />;
                  })()}
                </div>
              </div>
            </div>
            <div className="space-y-2">
              {ANALYSIS_STAGES.map((s, i) => {
                const Icon = s.icon;
                return (
                  <div
                    key={s.label}
                    className={cn(
                      'flex items-center gap-2.5 text-sm transition-all duration-300',
                      i < analysisStage
                        ? 'text-green-500'
                        : i === analysisStage
                          ? 'text-slate-900 dark:text-slate-100 font-semibold'
                          : 'text-slate-300 dark:text-slate-700'
                    )}
                  >
                    {i < analysisStage ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Icon className="h-4 w-4" />
                    )}
                    {s.label}
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-slate-400">
              Deterministic R1 engine — every score is computed from your answers, not guessed.
            </p>
          </div>
        )}

        {/* ── Step 4: results ──────────────────────────────────────────────── */}
        {step === 'results' && r1 && (
          <div className="space-y-6 pt-6">
            <div className="text-center space-y-2">
              <Badge variant="secondary" className="text-[10px] uppercase tracking-wider">
                <Sparkles className="h-3 w-3 mr-1" /> Your R1 Placement
              </Badge>
              <h1 className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                {r1.domain?.name} — Stage {r1.placement?.stage_number} • Level{' '}
                {r1.placement?.level_number}
              </h1>
              <p className="text-slate-500 dark:text-slate-400 text-sm">
                Stage mastery {r1.placement?.mastery_pct}% — {r1.stage?.title ?? 'Your placement stage'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Card className="p-4 text-center dark:bg-slate-900 dark:border-slate-800">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Stage
                </p>
                <p className="text-3xl font-extrabold text-primary mt-1">
                  {r1.placement?.stage_number}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {r1.stage?.title}
                </p>
              </Card>
              <Card className="p-4 text-center dark:bg-slate-900 dark:border-slate-800">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Level
                </p>
                <p className="text-3xl font-extrabold text-primary mt-1">
                  {r1.placement?.level_number}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  within Stage {r1.placement?.stage_number}
                </p>
              </Card>
            </div>

            {declaredStage !== null && (
              <Card className="p-4 border-dashed dark:bg-slate-900/60 dark:border-slate-700">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-lg bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400 flex items-center justify-center">
                    <Flag className="h-4 w-4" />
                  </div>
                  <div className="text-sm">
                    <p className="text-slate-500 dark:text-slate-400">
                      You chose to start at <span className="font-bold text-slate-900 dark:text-slate-100">Stage {declaredStage}</span>
                      {' — '}R1 assessed you at{' '}
                      <span className="font-bold text-primary">Stage {r1.placement?.stage_number}</span>.
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Your learning path follows the assessment. You can update your declared stage later in Settings.
                    </p>
                  </div>
                </div>
              </Card>
            )}

            {diagnostics?.classification && (
              <Card className="p-5 dark:bg-slate-900 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                    <Brain className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      R1 Learner Profile
                    </p>
                    {diagnostics.classification.status === 'classified' ? (
                      <p className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {diagnostics.classification.name}
                        <span className="ml-2 text-[10px] font-semibold text-slate-400">
                          match {Math.round(diagnostics.classification.match_score * 100)}%
                        </span>
                      </p>
                    ) : (
                      <p className="text-base font-bold text-slate-900 dark:text-slate-100">
                        Not enough evidence yet
                      </p>
                    )}
                  </div>
                </div>
                {diagnostics.classification.status === 'classified' ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5 leading-relaxed">
                    {diagnostics.classification.profile === 'balanced_adaptive'
                      ? 'No strong strength or weakness pattern stood out — R1 adapts your strategy to keep you balanced.'
                      : `Determined from ${diagnostics.classification.measured_dimensions} measured dimensions — confidence ${Math.round(
                          diagnostics.classification.confidence * 100
                        )}%.`}
                  </p>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5 leading-relaxed">
                    Your answers covered fewer than three learning dimensions, so R1 won&apos;t
                    label you with a profile it cannot support. Your Stage and Level are still
                    real — the profile refines itself as you study.
                  </p>
                )}
                {diagnostics.classification.status === 'classified' &&
                  diagnostics.classification.ambiguity &&
                  diagnostics.classification.candidates.length > 1 && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-2">
                      {diagnostics.classification.candidates[1].name} is a close second match — R1
                      will keep the approach flexible between them.
                    </p>
                  )}
              {diagnostics.classification.candidates.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                      Candidate paths (weighted, deterministic)
                    </p>
                    <div className="space-y-1.5">
                      {diagnostics.classification.candidates.slice(0, 3).map((c, i) => (
                        <div
                          key={c.profile}
                          className="flex items-center justify-between text-xs"
                        >
                          <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                            <span
                              className={cn(
                                'h-4 w-4 rounded-full text-[9px] font-bold flex items-center justify-center shrink-0',
                                i === 0
                                  ? 'bg-primary text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                              )}
                            >
                              {i + 1}
                            </span>
                            {c.name}
                          </span>
                          <span className="text-slate-400 font-semibold">
                            {Math.round(c.match_score * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            )}

            <Card className="p-6 space-y-5 dark:bg-slate-900 dark:border-slate-800">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 mb-3">
                  Your R1 Profile
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5">
                  {dimensionRows.map((row) => (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-300 font-medium">
                          {row.label}
                        </span>
                        <span className="flex items-center gap-1.5">
                          {row.status === 'insufficient_evidence' ? (
                            <Badge variant="secondary" className="text-[9px]">
                              insufficient evidence
                            </Badge>
                          ) : (
                            <span className="text-slate-400 font-semibold">
                              {row.score}
                              <span className="text-[9px] text-slate-400/70 ml-0.5">
                                • {Math.round(row.confidence * 100)}% conf
                              </span>
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={cn(
                            'h-full rounded-full',
                            row.status === 'insufficient_evidence'
                              ? 'bg-slate-300 dark:bg-slate-700'
                              : 'bg-primary'
                          )}
                          style={{
                            width:
                              row.status === 'insufficient_evidence'
                                ? '8%'
                                : `${row.score}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                {dimensionRows.length === 0 && (
                  <p className="text-xs text-slate-400">
                    No measured dimensions yet — they appear as you complete lessons.
                  </p>
                )}
              </div>

              {r1.strategy.length > 0 && (
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 mb-3">
                    Your Learning Strategy
                  </h3>
                  <ul className="space-y-2">
                    {r1.strategy.map((s) => (
                      <li
                        key={s.code}
                        className="flex gap-2.5 text-sm text-slate-600 dark:text-slate-300"
                      >
                        <Target className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                        <span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {s.label}:
                          </span>{' '}
                          {s.description}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {r1.path.length > 0 && (
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 mb-3">
                    Your Personalized Path
                  </h3>
                  <ol className="space-y-1.5">
                    {r1.path
                      .filter((p) => p.status !== 'mastered')
                      .slice(0, 6)
                      .map((p, i) => (
                        <li
                          key={p.skill_code}
                          className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-300"
                        >
                          <span className="h-5 w-5 rounded-full bg-primary/10 text-primary text-[10px] font-bold flex items-center justify-center shrink-0">
                            {i + 1}
                          </span>
                          {p.name}
                          <span className="text-[10px] text-slate-400 ml-auto">
                            Stage {p.stage_number} • Level {p.level_number}
                          </span>
                        </li>
                      ))}
                  </ol>
                </div>
              )}
            </Card>

            <Button className="w-full py-6 text-base font-semibold" onClick={finish}>
              Start Learning <Rocket className="h-4 w-4 ml-1.5" />
            </Button>
            <p className="text-center text-[11px] text-slate-400">
              Your Stage, Level and profile are stored and never re-guessed by the AI tutor.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}