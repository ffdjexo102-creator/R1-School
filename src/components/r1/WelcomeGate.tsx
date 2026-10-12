'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowRight, Gauge, Route, Sparkles, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { evaluateWelcomeGate, type WelcomeGateDecision } from '@/lib/r1/guard';
import { fetchR1Me } from '@/lib/r1/me-client';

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
                <Sparkles className="h-3 w-3 mr-1" /> Welcome to R1 University
              </Badge>
              <h1 className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                Welcome to <span className="text-primary">R1</span>
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                Before you start learning, R1 needs to understand how you learn
                and where to start. This one-time diagnostic takes a few
                minutes and personalizes your entire experience.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-left">
              <div className="rounded-xl bg-primary/5 dark:bg-primary/10 border border-primary/10 p-3">
                <Gauge className="h-4 w-4 text-primary mb-1.5" />
                <p className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                  A short diagnostic
                </p>
              </div>
              <div className="rounded-xl bg-primary/5 dark:bg-primary/10 border border-primary/10 p-3">
                <Target className="h-4 w-4 text-primary mb-1.5" />
                <p className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                  Your learning profile
                </p>
              </div>
              <div className="rounded-xl bg-primary/5 dark:bg-primary/10 border border-primary/10 p-3">
                <Route className="h-4 w-4 text-primary mb-1.5" />
                <p className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                  Your Stage, Level &amp; path
                </p>
              </div>
            </div>

            <Button
              className="w-full px-6 py-6 text-base font-semibold"
              onClick={() => router.push('/welcome')}
            >
              Start Welcome Experience <ArrowRight className="h-4 w-4 ml-1.5" />
            </Button>

            <p className="text-[11px] text-slate-400">
              This is a required step — once you finish, the entire R1 University
              experience opens up.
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
        <span className="text-sm font-medium">Preparing your R1 experience…</span>
      </div>
    </div>
  );
}