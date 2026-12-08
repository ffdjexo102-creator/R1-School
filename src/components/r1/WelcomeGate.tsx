'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowRight, Gauge, Route, Sparkles, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { evaluateWelcomeGate, type WelcomeGateDecision } from '@/lib/r1/guard';
import { isAnonymousPresentationPath } from '@/lib/presentations/public-route';
import { fetchR1Me } from '@/lib/r1/me-client';
import { createClient } from '@/lib/supabase/client';
import { useI18n } from '@/lib/i18n/provider';

/**
 * Mandatory R1 Welcome gate (client-side safety net).
 *
 * The authoritative decision is made server-side by the middleware from the
 * user's persistent DB state (profiles.r1_onboarded) — the middleware sends
 * un-completed users to /welcome before any app page renders. This component
 * is the second layer: if an un-completed user ever manages to render a
 * normal application page, they see a polished blocking screen instead of
 * application content. No client-side state can bypass either layer.
 *
 * The R1 intelligence architecture is untouched — this is purely an
 * access-control gate.
 */
export function WelcomeGate({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const [decision, setDecision] = useState<WelcomeGateDecision>('loading');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // System pages (e.g. the RBAC /forbidden rewrite) are not gated.
      if (pathname === '/forbidden') {
        if (!cancelled) setDecision('allowed');
        return;
      }
      // A public presentation share link is a CAPABILITY URL: it is served to
      // anonymous visitors by design, so the gate must never send them to the
      // sign-in page. (The application shell renders these routes standalone -
      // this is the second, independent layer: neither can drift.)
      if (isAnonymousPresentationPath(pathname)) {
        if (!cancelled) setDecision('allowed');
        return;
      }
      // Local-session gate: the middleware deliberately leaves welcome-gated
      // paths alone for visitors with NO verified session (the page renders
      // and this component is the layer that sends them to sign in). Before
      // this gate, that flow fetched /api/r1/me with an empty cookie jar —
      // the endpoint's 401 contract correctly denied it, and Chromium painted
      // "Failed to load resource … 401" into the console for that request.
      // getSession() reads the same cookie storage the fetch would use and
      // makes NO network call (auth-js returns { session: null } straight
      // from storage), so with no local session the fetch is always provably
      // pointless: decide 'login' immediately instead. With a local session,
      // the API contract stays authoritative below (revoked-mid-flight etc.).
      try {
        const { data } = await createClient().auth.getSession();
        if (!data.session) {
          if (!cancelled) {
            setDecision('login');
            router.replace('/auth/login');
          }
          return;
        }
      } catch {
        // Local read failed (rare) → fall through and let the API contract decide.
      }
      try {
        // Shared single-flight client: concurrent gate/page fetches collapse
        // into one request; fresh snapshots stay live (no stale redirects).
        const res = await fetchR1Me();
        if (res.status === 401) {
          if (!cancelled) {
            setDecision('login');
            router.replace('/auth/login');
          }
          return;
        }
        if (!res.ok) {
          // 5xx → migration not applied yet — render the app as-is.
          if (!cancelled) setDecision('allowed');
          return;
        }
        const data = await res.json();
        const configured = data.configured !== false && !!data.r1;
        if (!configured) {
          // The gate cannot read profiles.r1_onboarded (migrations
          // 20260814000001–0003 not applied to this database) and is
          // therefore deliberately inert. Surface it for debugging instead
          // of silently letting every user through.
          console.warn(
            '[R1 Welcome gate] INACTIVE: the R1 schema is missing from this database. ' +
              'Run supabase/migrations/20260814000001…0003 so un-onboarded users are blocked. ' +
              'See scripts/check-r1-gate.js'
          );
        }
        if (!cancelled) {
          setDecision(
            evaluateWelcomeGate(true, configured, configured ? data.r1.onboarded === true : false)
          );
        }
      } catch {
        if (!cancelled) setDecision('allowed');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router, pathname]);

  if (decision === 'login') {
    return null;
  }

  if (decision === 'blocked') {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-gradient-to-b from-slate-50 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 p-6">
        <div className="w-full max-w-md">
          <Card className="p-8 sm:p-10 text-center space-y-6 border-primary/20 shadow-card dark:bg-slate-900 dark:border-slate-800">
            <div className="space-y-3">
              <Badge variant="secondary" className="text-[10px] uppercase tracking-wider">
                <Sparkles className="h-3 w-3 me-1" /> {t('r1.welcomeBadge')}
              </Badge>
              <h1 className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                {t('r1.welcomeTitle')}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                {t('r1.welcomeBody')}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-left">
              <div className="rounded-xl bg-primary/5 dark:bg-primary/10 border border-primary/10 p-3">
                <Gauge className="h-4 w-4 text-primary mb-1.5" />
                <p className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                  {t('r1.shortDiagnostic')}
                </p>
              </div>
              <div className="rounded-xl bg-primary/5 dark:bg-primary/10 border border-primary/10 p-3">
                <Target className="h-4 w-4 text-primary mb-1.5" />
                <p className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                  {t('r1.learningProfile')}
                </p>
              </div>
              <div className="rounded-xl bg-primary/5 dark:bg-primary/10 border border-primary/10 p-3">
                <Route className="h-4 w-4 text-primary mb-1.5" />
                <p className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                  {t('r1.stageLevelPath')}
                </p>
              </div>
            </div>

            <Button
              className="w-full px-6 py-6 text-base font-semibold"
              onClick={() => router.push('/welcome')}
            >
              {t('r1.startWelcome')} <ArrowRight className="h-4 w-4 ms-1.5 rtl:rotate-180" />
            </Button>

            <p className="text-[11px] text-slate-400">
              {t('r1.requiredStep')}
            </p>
          </Card>
        </div>
      </div>
    );
  }

  if (decision === 'allowed') {
    return <>{children}</>;
  }

  // loading
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
      <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <span className="text-sm font-medium">{t('r1.preparing')}</span>
      </div>
    </div>
  );
}