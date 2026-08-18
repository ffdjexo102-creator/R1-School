'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle2, ExternalLink, KeyRound, Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  ApiKeyInput,
  NvidiaExternalLink,
  OnboardingImage,
  StepIndicator,
} from '@/components/ai/onboarding';
import {
  CONNECT_AI_ERROR_MESSAGE,
  ONBOARDING_STEPS,
  SUCCESS_PRIMARY,
  SUCCESS_SECONDARY,
  SUCCESS_SUBTITLE,
  SUCCESS_TITLE,
  isValidApiKeyFormat,
} from '@/lib/ai/onboarding';

const STEP_LABELS = ONBOARDING_STEPS.map((s) => s.label);
const STEP_BY_ID = new Map(ONBOARDING_STEPS.map((s) => [s.id, s]));

export default function ConnectAiPage() {
  const router = useRouter();
  const { user, isLoading } = useAuth();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [checking, setChecking] = useState(true);
  const [apiKey, setApiKey] = useState('');
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [onboarded, setOnboarded] = useState(false);
  const authChecked = useRef(false);

  // Authentication: server-side identity only. No session → login.
  useEffect(() => {
    if (!isLoading && !user && !authChecked.current) {
      authChecked.current = true;
      router.replace('/auth/login?next=/connect-ai');
    }
  }, [isLoading, user, router]);

  // Already connected → skip the whole onboarding (first-entry behavior).
  useEffect(() => {
    if (!user || !checking) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/ai/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ check: true }),
        });
        const data = await res.json().catch(() => ({}));
        if (!cancelled) {
          if (res.ok && data.connected) {
            router.replace('/dashboard');
            return;
          }
          setChecking(false);
        }
      } catch {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, checking, router]);

  const handleTest = useCallback(async () => {
    if (!user) return;
    setTesting(true);
    setError('');
    try {
      const res = await fetch('/api/ai/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: apiKey.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.connected) {
        setOnboarded(data.onboarded === true);
        setConnected(true);
      } else {
        // Never surface raw upstream errors.
        setError(CONNECT_AI_ERROR_MESSAGE);
      }
    } catch {
      setError(CONNECT_AI_ERROR_MESSAGE);
    } finally {
      setTesting(false);
    }
  }, [user, apiKey]);

  const current = STEP_BY_ID.get(step)!;

  const renderActions = () => {
    if (step === 4) {
      return (
        <>
          <Button
            type="button"
            variant="ai"
            size="lg"
            onClick={handleTest}
            disabled={testing || !isValidApiKeyFormat(apiKey)}
            className="w-full sm:w-auto"
          >
            {testing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Testing connection…
              </>
            ) : (
              <>Test connection</>
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={() => setStep(3)}
            disabled={testing}
            className="w-full sm:w-auto"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </Button>
        </>
      );
    }

    const secondary = (
      <Button
        type="button"
        variant="ghost"
        size="lg"
        onClick={() => {
          if (current.secondary.action === 'next') {
            setStep(((step + 1) as 2 | 3 | 4));
            setError('');
          } else if (current.secondary.action === 'back') {
            setStep((step - 1) as 1 | 2 | 3);
            setError('');
          }
        }}
        className="w-full sm:w-auto"
      >
        {current.secondary.action === 'back' ? (
          <ArrowLeft className="h-4 w-4" />
        ) : (
          <ArrowRight className="h-4 w-4" />
        )}
        {current.secondary.label}
      </Button>
    );

    if (current.primary.action === 'open-nvidia') {
      return (
        <>
          <NvidiaExternalLink className={buttonVariants({ variant: 'ai', size: 'lg' })}>
            <ExternalLink className="h-4 w-4" /> {current.primary.label}
          </NvidiaExternalLink>
          {secondary}
        </>
      );
    }
    return (
      <>
        <Button
          type="button"
          variant="ai"
          size="lg"
          onClick={() => {
            if (current.primary.action === 'next') {
              setStep((step + 1) as 2 | 3 | 4);
              setError('');
            }
          }}
          className="w-full sm:w-auto"
        >
          {current.primary.label}
        </Button>
        {secondary}
      </>
    );
  };

  if (connected) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
        <Card className="w-full max-w-md border-slate-200 dark:border-slate-800 shadow-card">
          <CardContent className="flex flex-col items-center gap-5 p-8 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400 animate-in fade-in zoom-in-95">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{SUCCESS_TITLE}</h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">{SUCCESS_SUBTITLE}</p>
            </div>
            <div className="flex w-full flex-col gap-3 sm:flex-row">
              <Button
                variant="ai"
                size="lg"
                className="flex-1"
                onClick={() => router.push(onboarded ? '/ai-tutor' : '/welcome')}
              >
                {SUCCESS_PRIMARY}
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="flex-1"
                onClick={() => router.push('/ai-tutor')}
              >
                {SUCCESS_SECONDARY}
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (checking || isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="mx-auto flex min-h-screen w-full max-w-5xl flex-col justify-center gap-8 px-4 py-10 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="R1 University" className="h-8 w-8 rounded-lg object-contain" />
          <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            R1 University
          </span>
        </div>

        <Card className="border-slate-200 dark:border-slate-800 shadow-card">
          <CardContent className="grid gap-8 p-6 sm:p-10 md:grid-cols-2 md:items-center">
            {/* Visual */}
            <div className="order-1 md:order-2">
              <OnboardingImage
                key={step}
                src={current.image}
                alt={current.imageAlt}
                className="animate-in fade-in duration-300"
              />
            </div>

            {/* Content */}
            <div className="order-2 flex flex-col gap-6 md:order-1">
              <StepIndicator steps={STEP_LABELS} current={step - 1} />

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  Step {step} of {ONBOARDING_STEPS.length}
                </p>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
                  {current.title}
                </h1>
                {current.subtitle && (
                  <p className="text-sm text-slate-500 dark:text-slate-400">{current.subtitle}</p>
                )}
                <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                  {current.body}
                </p>
              </div>

              {step === 4 && (
                <div className="space-y-3">
                  <label
                    htmlFor="nvidia-api-key"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    <KeyRound className="h-3.5 w-3.5" /> NVIDIA API Key
                  </label>
                  <ApiKeyInput
                    value={apiKey}
                    onChange={setApiKey}
                    disabled={testing}
                    placeholder="Paste your NVIDIA API key"
                  />
                  {error && (
                    <p className="text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                      {error}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">{renderActions()}</div>

              {current.note && (
                <p className="text-xs text-slate-400 dark:text-slate-500">{current.note}</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}