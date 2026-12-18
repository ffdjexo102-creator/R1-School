'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  Sparkles,
  BookOpen,
  GraduationCap,
  ExternalLink,
  KeyRound,
  AlertCircle,
  ChevronRight,
  Target,
  Brain,
  Rocket,
  ShieldCheck,
  Layers,
  Users,
} from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { ApiKeyInput, GeminiExternalLink } from '@/components/ai/onboarding';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { notifySelectionChanged, useModelSelection } from '@/lib/ai/use-model-selection';
import { CONNECT_AI_ERROR_MESSAGE, isValidApiKeyFormat } from '@/lib/ai/onboarding';
import {
  EDUCATION_LEVELS,
  getFeaturedSpecializations,
  SPECIALIZATIONS,
  UNIVERSITY_YEARS,
  type EducationLevelId,
  type WelcomeQuestion,
} from '@/lib/r1/education';
import { OrderingExercise } from '@/components/exercises/OrderingExercise';
import { MatchingExercise } from '@/components/exercises/MatchingExercise';
import { InlineExerciseText } from '@/components/exercises/InlineExerciseText';
import { detectContentDir } from '@/lib/i18n/direction';
import { LessonMarkdown } from '@/components/lessons/LessonMarkdown';
import { isOrderingCorrect, isMatchingCorrect } from '@/lib/exercises/types';

type Step = 'booting' | 'apiKey' | 'intro' | 'profile' | 'education' | 'university' | 'generating' | 'quiz' | 'result';

const GENERATING_MESSAGES = ['Preparing your assessment...', 'Generating questions...', 'Adapting to your level...'];
const AUTO_ADVANCE_MS = 480;

const WELCOME_PROVIDERS = [
  { id: 'gemini', name: 'Google Gemini (Recommended)' },
  { id: 'openrouter', name: 'OpenRouter' },
  { id: 'groq', name: 'Groq' },
  { id: 'nvidia', name: 'NVIDIA NIM' },
  { id: 'vercel', name: 'Vercel AI Gateway' },
  { id: 'opencode', name: 'OpenCode Zen' },
  { id: 'cline', name: 'Cline' },
] as const;

type WelcomeProviderId = (typeof WELCOME_PROVIDERS)[number]['id'];

export default function WelcomePage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Where the learner was headed before the Welcome gate bounced them here
  // (the middleware preserves it as ?next=). Finishing the Welcome hands them
  // back to that destination; without it they land on the dashboard.
  const nextPath = (() => {
    const raw = searchParams?.get('next');
    if (!raw) return '/community';
    // Only same-origin, path-like targets are accepted - never an absolute
    // URL, so the parameter cannot be used as an open redirect.
    if (!raw.startsWith('/') || raw.startsWith('//')) return '/community';
    return raw;
  })();

  // Shared per-feature selector: the assessment runs on the saved "welcome"
  // model (the POST below sends no model; the server resolves the preference).
  const welcomeModels = useModelSelection('welcome');

  const [step, setStep] = useState<Step>('booting');
  const [aiConnected, setAiConnected] = useState<boolean | null>(null);
  const [bootError, setBootError] = useState('');

  const [providerId, setProviderId] = useState<WelcomeProviderId>('gemini');
  const [customModelId, setCustomModelId] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [validating, setValidating] = useState(false);
  const [apiKeyError, setApiKeyError] = useState('');
  const [apiKeyValid, setApiKeyValid] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [profileError, setProfileError] = useState('');

  const [educationLevel, setEducationLevel] = useState<EducationLevelId | null>(null);
  const [specialization, setSpecialization] = useState<string | null>(null);
  const [academicYear, setAcademicYear] = useState<string | null>(null);
  const [showAllSpecs, setShowAllSpecs] = useState(false);

  const [questions, setQuestions] = useState<WelcomeQuestion[]>([]);
  const [genError, setGenError] = useState('');
  const [genStage, setGenStage] = useState(0);
  // P1-04: provenance of the generated assessment
  const [assessmentSource, setAssessmentSource] = useState<'gemini' | 'fallback' | null>(null);
  const [insufficientEvidence, setInsufficientEvidence] = useState(false);
  const [assessmentWarning, setAssessmentWarning] = useState('');

  const [qIndex, setQIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [orderingValue, setOrderingValue] = useState<string[] | null>(null);
  const [matchingValue, setMatchingValue] = useState<{ leftId: string; rightId: string }[] | null>(null);
  const [feedback, setFeedback] = useState<{ correct: boolean; explanation: string } | null>(null);
  const [answers, setAnswers] = useState<{ questionId: string; selected: any; correct: boolean; subject: string }[]>([]);
  const advancedRef = useRef(false);
  const [quizTime, setQuizTime] = useState(0);

  const [result, setResult] = useState<{
    total: number;
    correct: number;
    pct: number;
    breakdown: { subject: string; total: number; correct: number; pct: number }[];
    strongSubjects: string[];
    weakSubjects: string[];
    recommendation: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [meRes, aiRes] = await Promise.all([
          fetch('/api/r1/me').then((r) => r.json().catch(() => ({}))),
          fetch('/api/ai/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ check: true }) }).then((r) => r.json().catch(() => ({}))),
        ]);
        if (cancelled) return;
        if (meRes?.r1?.onboarded === true || meRes?.onboarded === true) {
          router.replace(nextPath);
          return;
        }
        const connected = aiRes?.connected === true;
        setAiConnected(connected);
        if (!connected) setStep('apiKey');
        else setStep('intro');
      } catch {
        if (!cancelled) {
          setBootError('Unable to load your welcome state. Please refresh.');
          setAiConnected(false);
          setStep('apiKey');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router, nextPath]);

  const trimmedKey = apiKey.trim();
  const isKeyFormatValid =
    providerId === 'gemini'
      ? isValidApiKeyFormat(trimmedKey)
      : trimmedKey.length >= 8 && trimmedKey.length <= 1000;

  const handleValidateKey = useCallback(async () => {
    setValidating(true);
    setApiKeyError('');
    setApiKeyValid(false);
    try {
      const res = await fetch('/api/ai/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: apiKey.trim(),
          providerId,
          ...(providerId !== 'gemini' && customModelId.trim() ? { modelId: customModelId.trim() } : {}),
        }),
      });
      if (res.status === 401) {
        setApiKeyError('Your session expired. Redirecting to sign in…');
        router.replace('/auth/login?next=/welcome');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.connected) {
        setApiKeyValid(true);
        setAiConnected(true);
        await welcomeModels.refresh().catch(() => undefined);
        notifySelectionChanged('*');
        setTimeout(() => setStep('intro'), 400);
      } else {
        if (data?.code === 'invalid_key') setApiKeyError('Invalid API key. Please check your key and try again.');
        else if (res.status === 429 || data?.code === 'rate_limited') setApiKeyError('Rate limit exceeded. Please wait a moment and try again.');
        else if (data?.code === 'DATABASE_RPC_ERROR') setApiKeyError('Unable to save your API key right now. Please try again shortly.');
        else setApiKeyError(CONNECT_AI_ERROR_MESSAGE);
      }
    } catch {
      setApiKeyError(CONNECT_AI_ERROR_MESSAGE);
    } finally {
      setValidating(false);
    }
  }, [apiKey, customModelId, providerId, router, welcomeModels]);

  const canContinueProfile = firstName.trim().length >= 1 && lastName.trim().length >= 1;
  const requiresUni = educationLevel === 'university' || educationLevel === 'other';
  const canGenerate = educationLevel !== null && (!requiresUni || (specialization && academicYear));

  useEffect(() => {
    if (step !== 'generating') return;
    setGenStage(0);
    const t = setInterval(() => setGenStage((s) => (s + 1) % GENERATING_MESSAGES.length), 900);
    return () => clearInterval(t);
  }, [step]);

  const generate = useCallback(async () => {
    if (!educationLevel) return;
    setGenError('');
    setStep('generating');
    try {
      const res = await fetch('/api/r1/welcome/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName: firstName.trim(), lastName: lastName.trim(), educationLevel, specialization: specialization ?? null, academicYear: academicYear ?? null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to generate assessment');
      const qs: WelcomeQuestion[] = data.questions ?? [];
      // P1-04: capture provenance — fallback is insufficient_evidence
      const src = data.source === 'fallback' ? 'fallback' : data.source === 'gemini' ? 'gemini' : null;
      const insufficient = data.insufficient_evidence === true || src === 'fallback';
      const warn = typeof data.warning === 'string' ? data.warning : '';
      setAssessmentSource(src);
      setInsufficientEvidence(insufficient);
      setAssessmentWarning(warn);
      if (!Array.isArray(qs) || qs.length === 0) throw new Error('No questions were generated. Please try again.');
      // light validation for each type
      const valid = qs.filter((q: any) => {
        if (!q || typeof q.prompt !== 'string' || typeof q.subject !== 'string') return false;
        if (q.question_type === 'ordering') return Array.isArray(q.items) && Array.isArray(q.correct_order) && q.items.length >= 3;
        if (q.question_type === 'matching') return Array.isArray(q.left_items) && Array.isArray(q.right_items) && Array.isArray(q.correct_pairs);
        return Array.isArray(q.options) && q.options.length === 4 && typeof q.correct_answer === 'number';
      });
      if (valid.length === 0) throw new Error('Generated assessment was malformed. Please try again.');
      setQuestions(valid as WelcomeQuestion[]);
      setQIndex(0);
      setSelected(null);
      setOrderingValue(null);
      setMatchingValue(null);
      setFeedback(null);
      setAnswers([]);
      advancedRef.current = false;
      setStep('quiz');
      setQuizTime(0);
    } catch (e: any) {
      setGenError(e?.message || 'Failed to generate assessment. Please try again.');
      setStep(requiresUni ? 'university' : 'education');
    }
  }, [firstName, lastName, educationLevel, specialization, academicYear, requiresUni]);

  useEffect(() => {
    if (step !== 'quiz') return;
    const t = setInterval(() => setQuizTime((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [step]);

  const q = questions[qIndex] as WelcomeQuestion | undefined;
  const isLast = qIndex >= questions.length - 1;

  // init ordering/matching values when question changes
  useEffect(() => {
    if (!q) return;
    if (q.question_type === 'ordering') {
      const ord = q as any;
      setOrderingValue(ord.items.map((i: any) => i.id));
      setMatchingValue(null);
      setSelected(null);
    } else if (q.question_type === 'matching') {
      setMatchingValue([]);
      setOrderingValue(null);
      setSelected(null);
    } else {
      setOrderingValue(null);
      setMatchingValue(null);
    }
    setFeedback(null);
    advancedRef.current = false;
  }, [qIndex, q]);

  const pickOption = (idx: number) => {
    if (!q || selected !== null || advancedRef.current) return;
    if (q.question_type !== 'multiple_choice' && q.question_type !== 'passage') return;
    setSelected(idx);
  };

  const commitAnswer = (selectedVal: any, correct: boolean) => {
    if (!q || advancedRef.current) return;
    advancedRef.current = true;
    const entry = { questionId: q.id, selected: selectedVal, correct, subject: q.subject };
    const nextAnswers = [...answers, entry];
    setAnswers(nextAnswers);
    if (isLast) {
      const total = nextAnswers.length;
      const correctCount = nextAnswers.filter((a) => a.correct).length;
      const pct = Math.round((correctCount / total) * 100);
      const bySubject = new Map<string, { total: number; correct: number }>();
      for (const a of nextAnswers) {
        const e = bySubject.get(a.subject) ?? { total: 0, correct: 0 };
        e.total += 1;
        if (a.correct) e.correct += 1;
        bySubject.set(a.subject, e);
      }
      const breakdown = [...bySubject.entries()].map(([subject, v]) => ({ subject, total: v.total, correct: v.correct, pct: Math.round((v.correct / v.total) * 100) })).sort((a, b) => b.pct - a.pct);
      const strongSubjects = breakdown.filter((s) => s.pct >= 70).map((s) => s.subject);
      const weakSubjects = breakdown.filter((s) => s.pct < 50).map((s) => s.subject);
      let recommendation = '';
      if (pct >= 80) recommendation = `Strong performance (${pct}%). You're ready for accelerated material in ${strongSubjects.slice(0, 2).join(' and ') || 'your strong areas'}.`;
      else if (pct >= 55) recommendation = `Solid foundation (${pct}%). We'll focus first on ${weakSubjects.slice(0, 2).join(' and ') || 'review areas'} to consolidate.`;
      else recommendation = `Foundational snapshot (${pct}%). R1 will start with core concepts in ${weakSubjects.slice(0, 2).join(' and ') || 'key subjects'} and build progressively.`;
      setResult({ total, correct: correctCount, pct, breakdown, strongSubjects, weakSubjects, recommendation });
      setStep('result');
      advancedRef.current = false;
      return;
    }
    setTimeout(() => {
      setQIndex((i) => i + 1);
      setSelected(null);
      setFeedback(null);
      advancedRef.current = false;
    }, 320);
  };

  // MC auto-advance
  useEffect(() => {
    if (selected === null || step !== 'quiz' || advancedRef.current || !q) return;
    if (q.question_type !== 'multiple_choice' && q.question_type !== 'passage') return;
    const timer = setTimeout(() => {
      const correct = selected === (q as any).correct_answer;
      commitAnswer(selected, correct);
    }, AUTO_ADVANCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, step, q, isLast, answers]);

  const handleOrderingSubmit = () => {
    if (!q || q.question_type !== 'ordering' || !orderingValue || advancedRef.current) return;
    const expected = (q as any).correct_order as string[];
    const correct = isOrderingCorrect(orderingValue, expected);
    setFeedback({ correct, explanation: q.explanation });
    setTimeout(() => commitAnswer(orderingValue, correct), 900);
  };

  const handleMatchingSubmit = () => {
    if (!q || q.question_type !== 'matching' || !matchingValue || advancedRef.current) return;
    const expected = (q as any).correct_pairs as { leftId: string; rightId: string }[];
    const correct = isMatchingCorrect(matchingValue, expected);
    setFeedback({ correct, explanation: q.explanation });
    setTimeout(() => commitAnswer(matchingValue, correct), 900);
  };

  const finish = useCallback(async () => {
    if (!result || !educationLevel) return;
    setSaving(true);
    setSaveError('');
    try {
      const res = await fetch('/api/r1/welcome/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          educationLevel,
          specialization: specialization ?? null,
          academicYear: academicYear ?? null,
          questions,
          answers,
          source: assessmentSource ?? undefined,
          insufficient_evidence: insufficientEvidence,
          reason: assessmentSource === 'fallback' ? 'offline_fallback' : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to save. Please try again.');
      // Hand the learner back to where they were headed before the gate.
      router.push(nextPath);
      router.refresh();
    } catch (e: any) {
      setSaveError(e?.message || 'Failed to save your result. Please retry.');
    } finally {
      setSaving(false);
    }
  }, [result, educationLevel, firstName, lastName, specialization, academicYear, questions, answers, router, nextPath]);

  const progressPct = (() => {
    if (step === 'apiKey') return 5;
    if (step === 'intro') return 15;
    if (step === 'profile') return 30;
    if (step === 'education') return 50;
    if (step === 'university') return 65;
    if (step === 'generating') return 78;
    if (step === 'quiz') return 78 + Math.round(((qIndex + (selected !== null || feedback ? 1 : 0)) / Math.max(1, questions.length)) * 12);
    if (step === 'result') return 100;
    return 0;
  })();

  if (step === 'booting') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-background-body)]">
        <div className="flex items-center gap-3 text-[var(--color-text-secondary)]">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          <span className="text-sm font-medium">Preparing your welcome experience…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--color-background-body)]">
      <header className="sticky top-0 z-10 border-b border-[var(--color-border)] bg-[var(--color-background-card)]">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-element,8px)] bg-[var(--color-accent)] text-[11px] font-black text-[var(--color-on-accent)]">R1</div>
            <span className="text-sm font-bold tracking-tight text-[var(--color-text-primary)]">R1 University</span>
          </div>
          <Badge variant="secondary" className="hidden sm:inline-flex text-[11px]">Welcome Experience</Badge>
        </div>
        <div className="h-1 w-full bg-[var(--color-background-surface)]">
          <div className="h-1 bg-[var(--color-accent)] transition-all duration-500 ease-out" style={{ width: `${progressPct}%` }} aria-hidden />
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 pb-16 pt-6 sm:pt-8">
        {step === 'apiKey' && (
          <Card className="overflow-hidden">
            <div className="h-[3px] w-full bg-[var(--color-accent)]" />
            <CardContent className="p-6 sm:p-8 space-y-6">
              <div className="flex items-start gap-3">
                <span className="hidden sm:flex h-9 w-9 items-center justify-center rounded-[var(--radius-element,8px)] bg-[var(--color-warning-muted)] text-[var(--color-on-warning-muted)] border border-[var(--color-border-warning)] shrink-0">
                  <KeyRound className="h-5 w-5" />
                </span>
                <div className="space-y-2 min-w-0">
                  <p className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-warning-muted)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-on-warning-muted)] border border-[var(--color-border-warning)]">Step 1 — Connect your AI</p>
                  <h1 className="text-[22px] sm:text-2xl font-bold tracking-tight text-[var(--color-text-primary)] leading-tight">Connect your Gemini API key</h1>
                  <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">Your welcome assessment is personalized by AI. Connect your Google Gemini key first — it’s validated before the welcome begins.</p>
                </div>
              </div>

              <div className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] p-4 space-y-3">
                <p className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[var(--color-text-accent)]" /> How it works</p>
                <ol className="space-y-1.5 text-sm text-[var(--color-text-secondary)] list-decimal list-inside ps-1">
                  <li>Open Google AI Studio (new tab)</li>
                  <li>Create and copy your Gemini API key</li>
                  <li>Paste it below and test the connection</li>
                </ol>
                <GeminiExternalLink className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                  <ExternalLink className="h-4 w-4" /> Open Google AI Studio
                </GeminiExternalLink>
                <p className="text-xs text-[var(--color-text-secondary)]">Google AI Studio opens in a new tab. Return here after you copy the key.</p>
              </div>

              <div className="space-y-3">
                <label htmlFor="welcome-provider" className="block text-xs font-semibold text-[var(--color-text-primary)]">AI Provider</label>
                <Select
                  id="welcome-provider"
                  aria-label="AI Provider"
                  value={providerId}
                  onChange={(e) => {
                    setProviderId(e.target.value as WelcomeProviderId);
                    setApiKeyError('');
                    setApiKeyValid(false);
                  }}
                  disabled={validating}
                  className="h-11 rounded-[var(--radius-element,8px)]"
                >
                  {WELCOME_PROVIDERS.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
                <label htmlFor="welcome-api-key" className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-primary)]">
                  <KeyRound className="h-3.5 w-3.5" /> {providerId === 'gemini' ? 'Gemini API Key' : `${WELCOME_PROVIDERS.find((p) => p.id === providerId)?.name ?? 'Provider'} API Key`}
                </label>
                <ApiKeyInput
                  value={apiKey}
                  onChange={setApiKey}
                  disabled={validating}
                  placeholder={providerId === 'gemini' ? 'Paste your Gemini API key' : 'Paste your provider API key'}
                />
                {providerId !== 'gemini' && (
                  <div className="space-y-1.5">
                    <label htmlFor="welcome-model-id" className="block text-xs font-semibold text-[var(--color-text-primary)]">
                      Default Model ID (optional)
                    </label>
                    <Input
                      id="welcome-model-id"
                      value={customModelId}
                      onChange={(e) => setCustomModelId(e.target.value)}
                      disabled={validating}
                      placeholder="Auto-detect from provider or enter e.g. gpt-4o-mini"
                      className="h-11"
                    />
                  </div>
                )}
                {apiKeyError && <p className="flex items-center gap-2 text-xs font-medium text-[var(--color-text-error)]" role="alert"><AlertCircle className="h-4 w-4 shrink-0" /> {apiKeyError}</p>}
                {apiKeyValid && <p className="flex items-center gap-2 text-xs font-medium text-[var(--color-on-success-muted)]"><CheckCircle2 className="h-4 w-4" /> API key valid — continuing…</p>}
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <Button variant="ai" size="lg" className="flex-1" onClick={handleValidateKey} disabled={validating || !isKeyFormatValid || apiKeyValid}>
                  {validating ? <><Loader2 className="h-4 w-4 animate-spin" /> Validating…</> : apiKeyValid ? <><CheckCircle2 className="h-4 w-4" /> Validated</> : <>Test connection</>}
                </Button>
                {apiKeyError && <Button variant="ghost" size="lg" onClick={() => { setApiKeyError(''); setApiKeyValid(false); }} className="sm:w-auto">Retry</Button>}
              </div>
              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-[var(--color-border)]" /></div>
                <div className="relative flex justify-center"><span className="bg-[var(--color-background-card)] px-3 text-xs text-[var(--color-text-secondary)]">or</span></div>
              </div>
              <div className="rounded-[var(--radius-element,8px)] border border-[var(--color-border-warning)] bg-[var(--color-warning-muted)] p-3 space-y-2">
                <p className="text-xs font-semibold text-[var(--color-on-warning-muted)]">Don’t have a key yet?</p>
                <p className="text-xs leading-relaxed text-[var(--color-on-warning-muted)]">Continue with an offline general placement. It’s not an AI diagnostic — you’ll get a valid result, but flagged as low-confidence. You can connect your key later and regenerate for an accurate specialized placement.</p>
                <Button variant="outline" size="sm" onClick={() => { setAiConnected(false); setStep('intro'); }} className="w-full sm:w-auto gap-1.5">
                  <ArrowRight className="h-3.5 w-3.5" /> Continue with offline placement
                </Button>
              </div>
              <p className="text-xs text-[var(--color-text-secondary)]">Your key is stored securely on R1 servers and never in your browser. Validating may take a few seconds.</p>
              {bootError && <p className="text-xs text-[var(--color-text-error)]">{bootError}</p>}
            </CardContent>
          </Card>
        )}

        {step === 'intro' && (
          <div className="space-y-6">
            <Card className="overflow-hidden">
              <div className="h-[3px] w-full bg-[var(--color-accent)]" />
              <CardContent className="p-6 sm:p-8 space-y-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--color-background-surface)] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]"><Sparkles className="h-3 w-3" /> Welcome to R1 University</div>
                <div className="space-y-3 max-w-[60ch]">
                  <h1 className="text-[30px] sm:text-4xl font-extrabold tracking-tight text-[var(--color-text-primary)] leading-[0.95]">Let’s personalize <span className="text-[var(--color-text-secondary)] font-bold">your learning</span></h1>
                  <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">A short, focused assessment — tailored to your education level and interests — helps R1 place you at the right stage and build your path. One clear step at a time, calm and intentional.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div className="rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] p-4">
                    <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-element,8px)] bg-[var(--color-background-card)] text-[var(--color-text-primary)] border border-[var(--color-border)]"><BookOpen className="h-5 w-5" /></div>
                    <h3 className="mt-3 text-sm font-bold text-[var(--color-text-primary)]">About you</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--color-text-secondary)]">Name, education level, and (if applicable) your field and year.</p>
                  </div>
                  <div className="rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] p-4">
                    <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-element,8px)] bg-[var(--color-background-card)] text-[var(--color-text-primary)] border border-[var(--color-border)]"><Brain className="h-5 w-5" /></div>
                    <h3 className="mt-3 text-sm font-bold text-[var(--color-text-primary)]">AI-crafted questions</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--color-text-secondary)]">10 questions for your level — now up to 3 types: choose, order, and match — with 2 passages.</p>
                  </div>
                  <div className="rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] p-4">
                    <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-element,8px)] bg-[var(--color-background-card)] text-[var(--color-text-primary)] border border-[var(--color-border)]"><Target className="h-5 w-5" /></div>
                    <h3 className="mt-3 text-sm font-bold text-[var(--color-text-primary)]">Personal result</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--color-text-secondary)]">Strengths, review areas, and a tailored starting point — based on your actual answers.</p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
                  <Button size="lg" className="px-8 w-full sm:w-auto" onClick={() => setStep('profile')}>Start <ArrowRight className="h-4 w-4 ml-1" /></Button>
                  <span className="text-xs text-[var(--color-text-secondary)] flex items-center gap-1.5"><Layers className="h-3.5 w-3.5" /> Takes about 5–8 minutes • progress is saved</span>
                </div>
              </CardContent>
            </Card>
            <div className="flex items-center justify-center gap-2 text-[11px] text-[var(--color-text-disabled)]"><Users className="h-3.5 w-3.5" /> Trusted by learners across disciplines — your data stays private.</div>
          </div>
        )}

        {step === 'profile' && (
          <Card className="overflow-hidden">
            <div className="h-[3px] w-full bg-[var(--color-accent)]" />
            <CardContent className="p-6 sm:p-8 space-y-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">Step 2 of 5 • About you</p>
                <h2 className="mt-1 text-xl font-bold tracking-tight text-[var(--color-text-primary)]">How should we address you?</h2>
                <p className="mt-1 text-sm text-[var(--color-text-secondary)]">Your name personalizes the assessment and appears on your R1 profile.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label htmlFor="firstName" className="text-xs font-semibold text-[var(--color-text-primary)]">First name <span className="text-[var(--color-text-error)]">*</span></label>
                  <Input id="firstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="e.g. Alex" autoComplete="given-name" autoFocus className="h-11" />
                </div>
                <div className="space-y-2">
                  <label htmlFor="lastName" className="text-xs font-semibold text-[var(--color-text-primary)]">Last name <span className="text-[var(--color-text-error)]">*</span></label>
                  <Input id="lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="e.g. Rivera" autoComplete="family-name" className="h-11" />
                </div>
              </div>
              {profileError && <p className="text-xs text-[var(--color-text-error)]" role="alert">{profileError}</p>}
              <div className="flex items-center justify-between pt-2">
                <Button variant="ghost" onClick={() => setStep('intro')}><ArrowLeft className="h-4 w-4" /> Back</Button>
                <Button onClick={() => { if (!canContinueProfile) { setProfileError('Please enter your first and last name.'); return; } setProfileError(''); setStep('education'); }} disabled={!canContinueProfile} className="px-6">Continue <ArrowRight className="h-4 w-4 ml-1" /></Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === 'education' && (
          <Card className="overflow-hidden">
            <div className="h-[3px] w-full bg-[var(--color-accent)]" />
            <CardContent className="p-6 sm:p-8 space-y-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">Step 3 of 5 • Education</p>
                <h2 className="mt-1 text-xl font-bold tracking-tight text-[var(--color-text-primary)]">Your education level</h2>
                <p className="mt-1 text-sm text-[var(--color-text-secondary)]">Pick the level that best describes you now. This shapes how R1 builds your questions — including ordering and matching exercises.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Education level">
                {EDUCATION_LEVELS.map((lvl) => {
                  const active = educationLevel === lvl.id;
                  return (
                    <button key={lvl.id} type="button" role="radio" aria-checked={active} onClick={() => { setEducationLevel(lvl.id); if (!lvl.isHigherEducation) { setSpecialization(null); setAcademicYear(null); } }} className={cn('text-left rounded-[var(--radius-container,12px)] border-2 p-4 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]', active ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent)]' : 'border-[var(--color-border)] bg-[var(--color-background-card)] hover:border-[var(--color-border-emphasized)]')}>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className={cn('text-sm font-bold', active ? 'text-[var(--color-on-accent)]' : 'text-[var(--color-text-primary)]')}>{lvl.label}</p>
                          <p className={cn('mt-1 text-xs leading-relaxed', active ? 'opacity-85 text-[var(--color-on-accent)]' : 'text-[var(--color-text-secondary)]')}>{lvl.description}</p>
                        </div>
                        <div className={cn('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2', active ? 'border-[var(--color-on-accent)] bg-[var(--color-on-accent)] text-[var(--color-accent)]' : 'border-[var(--color-border-emphasized)]')} aria-hidden>{active && <Check className="h-3 w-3" />}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
              {/* Shared per-feature model selector (welcome assessment) */}
              <div className="flex items-center justify-between gap-3 rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] px-3.5 py-2.5">
                <span className="text-xs font-medium text-[var(--color-text-secondary)]">AI model for your assessment</span>
                <ModelSelector
                  state={welcomeModels.state}
                  loading={welcomeModels.loading}
                  saving={welcomeModels.saving}
                  select={welcomeModels.select}
                  className="w-[170px] sm:w-[210px]"
                />
              </div>
              <div className="flex items-center justify-between pt-2">
                <Button variant="ghost" onClick={() => setStep('profile')}><ArrowLeft className="h-4 w-4" /> Back</Button>
                <Button onClick={() => { if (!educationLevel) return; if (requiresUni) setStep('university'); else generate(); }} disabled={!educationLevel} className="px-6">{requiresUni ? <>Continue <ChevronRight className="h-4 w-4 ml-1" /></> : <>Generate my assessment</>}</Button>
              </div>
              {genError && <p className="text-xs text-[var(--color-text-error)]" role="alert">{genError}</p>}
            </CardContent>
          </Card>
        )}

        {step === 'university' && (
          <Card className="overflow-hidden">
            <div className="h-[3px] w-full bg-[var(--color-accent)]" />
            <CardContent className="p-6 sm:p-8 space-y-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">Step 4 of 5 • Studies</p>
                <h2 className="mt-1 text-xl font-bold tracking-tight text-[var(--color-text-primary)]">Your studies</h2>
                <p className="mt-1 text-sm text-[var(--color-text-secondary)]">Choose your specialization and year so the assessment reflects your field and stage.</p>
              </div>
              <div className="space-y-3">
                <p className="text-xs font-semibold text-[var(--color-text-primary)]">Specialization / Branch</p>
                {!showAllSpecs ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="Specialization">
                      {getFeaturedSpecializations().map((spec) => {
                        const active = specialization === spec.slug;
                        return (
                          <button key={spec.slug} type="button" role="radio" aria-checked={active} onClick={() => setSpecialization(spec.slug)} className={cn('text-left rounded-[var(--radius-element,8px)] border px-3.5 py-3 flex items-center gap-3 transition-colors', active ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent)]' : 'border-[var(--color-border)] bg-[var(--color-background-card)] hover:border-[var(--color-border-emphasized)]')}>
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm" style={{ backgroundColor: active ? 'rgba(255,255,255,0.18)' : `${spec.color}18`, color: active ? 'currentColor' : spec.color }} aria-hidden>{spec.icon}</span>
                            <span className="min-w-0 flex-1"><span className={cn('block text-sm font-semibold leading-tight', active ? 'text-[var(--color-on-accent)]' : 'text-[var(--color-text-primary)]')}>{spec.name}</span><span className={cn('block text-[11px] truncate', active ? 'opacity-80 text-[var(--color-on-accent)]' : 'text-[var(--color-text-secondary)]')}>{spec.category}</span></span>
                            {active && <CheckCircle2 className="ml-auto h-4 w-4 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                    <button type="button" onClick={() => setShowAllSpecs(true)} className="text-xs font-medium text-[var(--color-text-accent)] hover:underline underline-offset-4">Show all specializations ({SPECIALIZATIONS.length} total) — browse all</button>
                  </>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 gap-1.5 max-h-72 overflow-y-auto overflow-x-hidden overscroll-contain pr-1 border border-[var(--color-border)] rounded-[var(--radius-element,8px)] p-2 bg-[var(--color-background-surface)]">
                      {SPECIALIZATIONS.map((s) => (
                        <button key={s.slug} type="button" onClick={() => setSpecialization(s.slug)} className={cn('text-left px-3 py-2 rounded-lg text-xs flex items-center gap-2 hover:bg-[var(--color-overlay-hover)] border', specialization === s.slug ? 'bg-[var(--color-background-card)] border-[var(--color-accent)] font-medium text-[var(--color-text-primary)]' : 'bg-transparent border-transparent text-[var(--color-text-secondary)]')}>
                          <span className="flex h-6 w-6 items-center justify-center rounded text-xs" style={{ backgroundColor: `${s.color}14`, color: s.color }}>{s.icon}</span><span className="flex-1 truncate">{s.name}</span><span className="text-[10px] text-[var(--color-text-secondary)]">{s.category}</span>
                        </button>
                      ))}
                    </div>
                    <button type="button" onClick={() => setShowAllSpecs(false)} className="text-xs font-medium text-[var(--color-text-secondary)] hover:underline">Show less</button>
                  </div>
                )}
              </div>
              <div className="space-y-3">
                <p className="text-xs font-semibold text-[var(--color-text-primary)]">Academic year / Stage</p>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Academic year">
                  {UNIVERSITY_YEARS.map((y) => {
                    const active = academicYear === y.id;
                    return (
                      <button key={y.id} type="button" role="radio" aria-checked={active} onClick={() => setAcademicYear(y.id)} className={cn('rounded-full px-4 py-2 text-sm font-medium border transition-colors', active ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent)]' : 'border-[var(--color-border)] bg-[var(--color-background-card)] text-[var(--color-text-primary)] hover:border-[var(--color-border-emphasized)]')}>{y.label}</button>
                    );
                  })}
                </div>
              </div>
              <div className="flex items-center justify-between pt-2">
                <Button variant="ghost" onClick={() => setStep('education')}><ArrowLeft className="h-4 w-4" /> Back</Button>
                <Button onClick={generate} disabled={!canGenerate} className="px-6">Generate my assessment <Sparkles className="h-4 w-4 ml-1" /></Button>
              </div>
              {genError && <p className="text-xs text-[var(--color-text-error)]" role="alert">{genError}</p>}
            </CardContent>
          </Card>
        )}

        {step === 'generating' && (
          <Card className="overflow-hidden text-center">
            <div className="h-[3px] w-full bg-[var(--color-accent)]" />
            <CardContent className="p-8 sm:p-12 space-y-6">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-accent)] text-[var(--color-on-accent)]"><Loader2 className="h-7 w-7 animate-spin" aria-hidden /></div>
              <div className="space-y-2">
                <h2 className="text-lg font-bold text-[var(--color-text-primary)]">{GENERATING_MESSAGES[genStage]}</h2>
                <p className="text-sm text-[var(--color-text-secondary)]">For {firstName} — {EDUCATION_LEVELS.find((l) => l.id === educationLevel)?.label}{specialization ? ` • ${specialization}` : ''} — 10 questions, now with choose, order & match.</p>
              </div>
              <div className="mx-auto h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-[var(--color-background-surface)]"><div className="h-full w-1/3 rounded-full bg-[var(--color-accent)] animate-preparing" aria-hidden /></div>
              <p className="text-xs text-[var(--color-text-secondary)]">Using your validated Gemini key. Your quiz is almost ready.</p>
            </CardContent>
          </Card>
        )}

        {step === 'quiz' && q && (
          <div className="space-y-4">
            {insufficientEvidence && assessmentWarning && (
              <div className="rounded-[var(--radius-element,8px)] border border-[var(--color-border-warning)] bg-[var(--color-warning-muted)] px-4 py-3 flex items-start gap-3" role="alert">
                <AlertCircle className="h-4 w-4 text-[var(--color-on-warning-muted)] mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-[var(--color-on-warning-muted)]">Offline general placement — not a diagnostic</p>
                  <p className="text-xs leading-relaxed text-[var(--color-on-warning-muted)]">{assessmentWarning}</p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5" onClick={() => setStep(requiresUni ? 'university' : 'education')}><KeyRound className="h-3 w-3" /> Reconnect AI & regenerate</Button>
                    <span className="text-[11px] text-[var(--color-on-warning-muted)] self-center">Your answers will still be saved, but not as high-confidence evidence.</span>
                  </div>
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="secondary" className="text-[11px] font-medium"><span className="truncate">{q.subject} {q.topic ? `• ${q.topic}` : ''} • Question {qIndex + 1} of {questions.length} • {q.question_type === 'ordering' ? 'Order' : q.question_type === 'matching' ? 'Match' : 'Choose'}</span></Badge>
              <div className="flex items-center gap-3">
                <span className="text-xs text-[var(--color-text-secondary)]">{quizTime}s</span>
                <div className="h-1.5 w-24 sm:w-32 rounded-full bg-[var(--color-background-surface)] overflow-hidden" role="progressbar" aria-valuenow={Math.round(((qIndex + (selected !== null || feedback ? 1 : 0)) / questions.length) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Quiz progress"><div className="h-full bg-[var(--color-accent)] rounded-full transition-all duration-300" style={{ width: `${((qIndex + (selected !== null || feedback ? 1 : 0)) / questions.length) * 100}%` }} /></div>
                <span className="text-xs font-medium text-[var(--color-text-secondary)]">{qIndex + 1} / {questions.length}</span>
              </div>
            </div>

            <Card className="overflow-hidden">
              <div className="h-[3px] w-full bg-[var(--color-accent)]" />
              <CardContent className="p-6 sm:p-7 space-y-5">
                <div className="space-y-3">
                  <div dir={detectContentDir(q.prompt)} className="space-y-1">
                    <h2 className="text-lg sm:text-xl font-bold leading-snug text-[var(--color-text-primary)] break-words"><InlineExerciseText text={q.prompt} /></h2>
                    <p className="text-xs text-[var(--color-text-secondary)]">Difficulty {q.difficulty}/5 • {q.subject} {q.question_type !== 'multiple_choice' && q.question_type !== 'passage' ? `• ${q.question_type}` : ''}</p>
                  </div>

                  {q.question_type === 'passage' && (q as any).passage && (
                    <div dir={detectContentDir((q as any).passage)} className="rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)] mb-2">Read the passage</p>
                      <div className="text-sm leading-relaxed text-[var(--color-text-primary)] break-words"><LessonMarkdown content={(q as any).passage} /></div>
                    </div>
                  )}

                  {(q.question_type === 'multiple_choice' || q.question_type === 'passage') && (
                    <div className="grid grid-cols-1 gap-3" role="radiogroup" aria-label="Answer choices">
                      {(q as any).options.map((opt: string, i: number) => {
                        const picked = selected === i;
                        const letter = String.fromCharCode(65 + i);
                        const optDir = detectContentDir(opt);
                        return (
                          <button key={i} type="button" role="radio" aria-checked={picked} disabled={selected !== null || !!feedback} onClick={() => pickOption(i)} className={cn('text-left px-4 py-3.5 rounded-[var(--radius-element,8px)] border-2 font-medium text-sm transition-all', picked ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent)]' : 'border-[var(--color-border)] bg-[var(--color-background-card)] text-[var(--color-text-primary)] hover:border-[var(--color-border-emphasized)]', selected !== null && !picked && 'opacity-60')}>
                            <span className="flex items-center gap-3"><span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold', picked ? 'bg-[var(--color-on-accent)] text-[var(--color-accent)]' : 'bg-[var(--color-background-surface)] text-[var(--color-text-secondary)]')} aria-hidden>{picked ? <Check className="h-4 w-4" /> : letter}</span><span dir={optDir} className="flex-1 break-words"><InlineExerciseText text={opt} /></span></span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {q.question_type === 'ordering' && (
                    <div className="space-y-4">
                      <OrderingExercise items={(q as any).items} correctOrder={(q as any).correct_order} value={orderingValue ?? undefined} onChange={setOrderingValue} disabled={!!feedback} showFeedback={!!feedback} />
                      {!feedback ? (
                        <Button onClick={handleOrderingSubmit} disabled={!orderingValue || orderingValue.length === 0} className="w-full sm:w-auto">Submit order <ArrowRight className="h-4 w-4 ml-1" /></Button>
                      ) : (
                        <div className={cn('rounded-[var(--radius-element,8px)] border p-3 text-sm flex items-start gap-2', feedback.correct ? 'border-[var(--color-border-success)] bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]' : 'border-[var(--color-border-warning)] bg-[var(--color-warning-muted)] text-[var(--color-on-warning-muted)]')}>
                          {feedback.correct ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" /> : <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />}
                          <div><p className="font-semibold">{feedback.correct ? 'Correct!' : 'Not quite.'}</p><div className="mt-1 text-xs leading-relaxed break-words"><LessonMarkdown content={feedback.explanation} /></div></div>
                        </div>
                      )}
                    </div>
                  )}

                  {q.question_type === 'matching' && (
                    <div className="space-y-4">
                      <MatchingExercise leftItems={(q as any).left_items} rightItems={(q as any).right_items} correctPairs={(q as any).correct_pairs} value={matchingValue ?? undefined} onChange={setMatchingValue} disabled={!!feedback} showFeedback={!!feedback} />
                      {!feedback ? (
                        <Button onClick={handleMatchingSubmit} disabled={!matchingValue || matchingValue.length !== (q as any).left_items.length} className="w-full sm:w-auto">Submit pairs <ArrowRight className="h-4 w-4 ml-1" /></Button>
                      ) : (
                        <div className={cn('rounded-[var(--radius-element,8px)] border p-3 text-sm flex items-start gap-2', feedback.correct ? 'border-[var(--color-border-success)] bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]' : 'border-[var(--color-border-warning)] bg-[var(--color-warning-muted)] text-[var(--color-on-warning-muted)]')}>
                          {feedback.correct ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" /> : <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />}
                          <div><p className="font-semibold">{feedback.correct ? 'Correct!' : 'Not quite.'}</p><div className="mt-1 text-xs leading-relaxed break-words"><LessonMarkdown content={feedback.explanation} /></div></div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* MC hint */}
                  {(q.question_type === 'multiple_choice' || q.question_type === 'passage') && (
                    <p className="text-center text-xs text-[var(--color-text-secondary)]">{selected !== null ? (isLast ? 'Answer locked — computing your result…' : 'Answer locked — next question…') : 'Choose an option — your first answer is final.'}</p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {step === 'result' && result && (
          <div className="space-y-6">
            {insufficientEvidence && assessmentWarning && (
              <div className="rounded-[var(--radius-element,8px)] border border-[var(--color-border-warning)] bg-[var(--color-warning-muted)] px-4 py-3 flex items-start gap-3" role="alert">
                <AlertCircle className="h-4 w-4 text-[var(--color-on-warning-muted)] mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-[var(--color-on-warning-muted)]">Offline placement — not a diagnostic</p>
                  <p className="text-xs leading-relaxed text-[var(--color-on-warning-muted)]">{assessmentWarning}</p>
                  <p className="text-[11px] text-[var(--color-on-warning-muted)] opacity-90">Your result is saved but flagged as insufficient evidence. Adaptive paths will use a conservative start. Reconnect AI and regenerate to replace it.</p>
                </div>
              </div>
            )}
            <Card className="overflow-hidden text-center">
              <div className="h-[3px] w-full bg-[var(--color-accent)]" />
              <CardContent className="p-6 sm:p-8 space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-accent)] text-[var(--color-on-accent)]"><CheckCircle2 className="h-7 w-7" /></div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--color-text-primary)]">Nice work, {firstName}!</h1>
                <p className="text-sm text-[var(--color-text-secondary)]">You scored <span className="font-bold text-[var(--color-text-primary)]">{result.correct} / {result.total}</span> — {result.pct}%</p>
                {insufficientEvidence && <Badge variant="secondary">Offline • not diagnostic</Badge>}
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Card className="p-4 text-center"><p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">Score</p><p className="mt-1 text-2xl font-extrabold text-[var(--color-text-primary)]">{result.pct}%</p><p className="text-xs text-[var(--color-text-secondary)]">{result.correct} of {result.total} correct</p></Card>
              <Card className="p-4 text-center"><p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">Strong areas</p><p className="mt-1 text-sm font-semibold text-[var(--color-text-primary)] break-words">{result.strongSubjects.slice(0, 2).join(', ') || '—'}</p><p className="text-xs text-[var(--color-text-secondary)]">{result.strongSubjects.length ? 'Keep building here' : 'Emerging'}</p></Card>
              <Card className="p-4 text-center"><p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">To review</p><p className="mt-1 text-sm font-semibold text-[var(--color-text-primary)] break-words">{result.weakSubjects.slice(0, 2).join(', ') || 'All solid'}</p><p className="text-xs text-[var(--color-text-secondary)]">{result.weakSubjects.length ? 'Focus for next steps' : 'Well rounded'}</p></Card>
            </div>

            <Card className="overflow-hidden">
              <div className="h-[3px] w-full bg-[var(--color-accent)]" />
              <CardContent className="p-6 space-y-4">
                <h3 className="text-sm font-bold text-[var(--color-text-primary)] flex items-center gap-2"><GraduationCap className="h-4 w-4 text-[var(--color-text-accent)]" /> Your starting point</h3>
                <div className="text-sm leading-relaxed text-[var(--color-text-primary)] break-words"><LessonMarkdown content={result.recommendation} /></div>
                {result.breakdown.length > 0 && (
                  <div className="space-y-2.5 pt-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">By subject</p>
                    {result.breakdown.map((b) => (
                      <div key={b.subject} className="space-y-1">
                        <div className="flex items-center justify-between text-xs"><span className="font-medium text-[var(--color-text-primary)] break-words">{b.subject}</span><span className="text-[var(--color-text-secondary)]">{b.correct}/{b.total} • {b.pct}%</span></div>
                        <div className="h-1.5 rounded-full bg-[var(--color-background-surface)] overflow-hidden"><div className={cn('h-full rounded-full', b.pct >= 70 ? 'bg-[var(--color-success)]' : b.pct >= 50 ? 'bg-[var(--color-warning)]' : 'bg-[var(--color-text-disabled)]')} style={{ width: `${b.pct}%` }} /></div>
                      </div>
                    ))}
                  </div>
                )}
                {EDUCATION_LEVELS.find((l) => l.id === educationLevel)?.isHigherEducation && specialization && (
                  <div className="rounded-[var(--radius-element,8px)] bg-[var(--color-background-surface)] border border-[var(--color-border)] p-3 text-sm">
                    <p className="font-semibold text-[var(--color-text-primary)]">Specialized path: {specialization}</p>
                    <p className="text-xs text-[var(--color-text-secondary)] mt-1">{academicYear ? `Year: ${UNIVERSITY_YEARS.find((y) => y.id === academicYear)?.label ?? academicYear}. ` : ''}R1 will adapt lessons in {specialization} to your stage and fill foundational gaps first.</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {saveError && <p className="text-center text-sm text-[var(--color-text-error)]" role="alert">{saveError}</p>}
            <Button className="w-full py-6 text-base font-semibold" onClick={finish} disabled={saving}>{saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</> : <>Continue to R1 University <Rocket className="h-4 w-4 ml-1.5" /></>}</Button>
            <p className="text-center text-xs text-[var(--color-text-secondary)]">Saving your profile and assessment so R1 can personalize your path.</p>
          </div>
        )}
      </main>
    </div>
  );
}
