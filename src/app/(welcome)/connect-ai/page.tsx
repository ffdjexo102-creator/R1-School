'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle2, ExternalLink, KeyRound, Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  ApiKeyInput,
  GeminiExternalLink,
  StepIndicator,
} from '@/components/ai/onboarding';
import { ONBOARDING_STEPS, isValidApiKeyFormat } from '@/lib/ai/onboarding';
import { stepKey } from '@/lib/ai/onboarding-i18n';
import { notifySelectionChanged } from '@/lib/ai/use-model-selection';
import { useI18n } from '@/lib/i18n/provider';

const STEP_BY_ID = new Map(ONBOARDING_STEPS.map((s) => [s.id, s]));

export default function ConnectAiPage() {
  const { t } = useI18n();
  const router = useRouter();
  // NOTE: `user` may be a localStorage stub (multi-account switching keeps a
  // local profile even with no Supabase session). Server identity for
  // POST /api/ai/connect is the Supabase session cookie only — gating and
  // submitting on `user` alone sends key material with no session and the
  // server correctly answers 401 "Authentication required", which the UI then
  // misreported as a key error. Gate on the REAL session (`supabaseUser`).
  const { user, supabaseUser, isLoading } = useAuth();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [checking, setChecking] = useState(true);
  const [apiKey, setApiKey] = useState('');
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [onboarded, setOnboarded] = useState(false);
  const authChecked = useRef(false);

  // Authentication: server-side identity only (real Supabase session).
  // No session → login. Never gate on the local `user` stub alone.
  useEffect(() => {
    if (!isLoading && !supabaseUser && !authChecked.current) {
      authChecked.current = true;
      router.replace('/auth/login?next=/connect-ai');
    }
  }, [isLoading, supabaseUser, router]);

  // Already connected → skip the whole onboarding (first-entry behavior).
  useEffect(() => {
    if (!supabaseUser || !checking) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/ai/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ check: true }),
        });
        if (res.status === 401) {
          // No server session (stale local stub / expired token) — the key
          // was never tested. Send the user to sign in instead of showing
          // the form as if the key had failed.
          if (!cancelled) router.replace('/auth/login?next=/connect-ai');
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!cancelled) {
          if (res.ok && data.connected) {
            router.replace('/community');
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
  }, [supabaseUser, checking, router]);

  const handleTest = useCallback(async () => {
    // Require the real session — never submit a key with a local stub alone.
    if (!supabaseUser) {
      router.replace('/auth/login?next=/connect-ai');
      return;
    }
    setTesting(true);
    setError('');
    try {
      const res = await fetch('/api/ai/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: apiKey.trim() }),
      });
      if (res.status === 401) {
        // R1 session failure, NOT a key failure — never blame the key.
        setError(t('connectAi.sessionExpired'));
        router.replace('/auth/login?next=/connect-ai');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.connected) {
        setOnboarded(data.onboarded === true);
        setConnected(true);
        notifySelectionChanged('*');
      } else {
        // Never surface raw upstream errors.
        setError(t('connectAi.error'));
      }
    } catch {
      setError(t('connectAi.error'));
    } finally {
      setTesting(false);
    }
  }, [supabaseUser, apiKey, router, t]);

  const current = STEP_BY_ID.get(step)!;
  // Copy is localized; each button's ACTION (what happens on click) still comes
  // from the shared onboarding config, so behaviour is unchanged.
  const copy = stepKey(step);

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
                <Loader2 className="h-4 w-4 animate-spin" /> {t('connectAi.testing')}
              </>
            ) : (
              <>{t('connectAi.test')}</>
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
            <ArrowLeft className="h-4 w-4" /> {t('connectAi.back')}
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
        {t(copy.secondary)}
      </Button>
    );

    if (current.primary.action === 'open-gemini') {
      return (
        <>
          <GeminiExternalLink className={buttonVariants({ variant: 'ai', size: 'lg' })}>
            <ExternalLink className="h-4 w-4" /> {t(copy.primary)}
          </GeminiExternalLink>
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
          {t(copy.primary)}
        </Button>
        {secondary}
      </>
    );
  };

  if (connected) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--color-background-body)] p-4">
        <Card className="w-full max-w-md border-[var(--color-border)] bg-[var(--color-background-card)] shadow-[var(--shadow-med)]">
          <CardContent className="flex flex-col items-center gap-5 p-8 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">{t('connectAi.success.title')}</h1>
              <p className="text-sm text-[var(--color-text-secondary)]">{t('connectAi.success.subtitle')}</p>
            </div>
            <div className="flex w-full flex-col gap-3 sm:flex-row">
              <Button
                variant="ai"
                size="lg"
                className="flex-1"
                onClick={() => router.push(onboarded ? '/ai-tutor' : '/welcome')}
              >
                {t('connectAi.success.primary')}
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="flex-1"
                onClick={() => router.push('/ai-tutor')}
              >
                {t('connectAi.success.secondary')}
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (checking || isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--color-background-body)]">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--color-text-secondary)]" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[var(--color-background-body)]">
      <div className="mx-auto flex min-h-screen w-full max-w-5xl flex-col justify-center gap-8 px-4 py-10 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="R1 University" className="h-8 w-8 object-contain bg-transparent" />
          <span className="text-lg font-bold tracking-tight text-[var(--color-text-primary)]">
            R1 University
          </span>
        </div>

        <Card className="border-[var(--color-border)] bg-[var(--color-background-card)] shadow-[var(--shadow-med)]">
          <CardContent className="flex flex-col gap-8 p-6 sm:p-10 md:max-w-2xl md:mx-auto">
              <StepIndicator steps={ONBOARDING_STEPS.map((s) => t(stepKey(s.id).label))} current={step - 1} />

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                  {t('connectAi.step', { current: step, total: ONBOARDING_STEPS.length })}
                </p>
                <h1 className="text-2xl font-bold tracking-tight text-[var(--color-text-primary)] sm:text-3xl">
                  {t(copy.title)}
                </h1>
                {copy.subtitle && (
                  <p className="text-sm text-[var(--color-text-secondary)]">{t(copy.subtitle)}</p>
                )}
                <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">
                  {t(copy.body)}
                </p>
              </div>

              {step === 4 && (
                <div className="space-y-3">
                  <label
                    htmlFor="gemini-api-key"
                    className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-primary)]"
                  >
                    <KeyRound className="h-3.5 w-3.5" /> {t('connectAi.keyLabel')}
                  </label>
                  <ApiKeyInput
                    value={apiKey}
                    onChange={setApiKey}
                    disabled={testing}
                    placeholder={t('connectAi.keyPlaceholder')}
                  />
                  {error && (
                    <p className="text-xs font-medium text-[var(--color-text-error)]" role="alert">
                      {error}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">{renderActions()}</div>

              {copy.note && (
                <p className="text-xs text-[var(--color-text-disabled)]">{t(copy.note)}</p>
              )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}