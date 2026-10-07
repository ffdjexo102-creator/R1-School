'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Rocket, Target, ArrowRight, Map } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { DIMENSION_LABELS, R1_DIMENSIONS } from '@/lib/r1/dimensions';
import { fetchR1Me } from '@/lib/r1/me-client';
import type { R1Me } from '@/lib/r1/types';
import { useI18n } from '@/lib/i18n/provider';

/**
 * R1 placement card for the dashboard (variant 'compact') and profile page
 * (variant 'full' — adds the dimension bars). All data comes from the
 * deterministic GET /api/r1/me snapshot.
 */
export function R1PlacementCard({ variant = 'compact' }: { variant?: 'compact' | 'full' }) {
  const { t, formatNumber } = useI18n();
  const [r1, setR1] = useState<R1Me | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Shared single-flight client with the gate/page fetches.
    fetchR1Me()
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        if (cancelled) return;
        if (data.configured === false) {
          // R1 migration not applied — the placement feature is unavailable.
          setUnavailable(true);
          return;
        }
        if (data?.r1) setR1(data.r1);
      })
      .catch(() => {
        if (!cancelled) setUnavailable(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (unavailable) return null;
  if (!r1?.onboarded || !r1.domain || !r1.placement) {
    return (
      <Card className="dark:bg-slate-900 dark:border-slate-800">
        <CardHeader>
          <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Rocket className="h-5 w-5 text-primary" /> {t('r1.placement')}
          </CardTitle>
          <CardDescription className="dark:text-slate-400">
            {t('r1.placementBody')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/welcome">
            <Button className="text-xs font-semibold">
              {t('r1.takeDiagnostic')} <ArrowRight className="h-4 w-4 ms-1.5 rtl:rotate-180" />
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  const dims = r1.profile ?? {};
  const profileRows = R1_DIMENSIONS.map((d) => ({ d, v: dims[d] })).filter(
    (row) => row.v != null
  );
  const pathItems = r1.path.filter((p) => p.status !== 'mastered').slice(0, 3);

  return (
    <Card className="dark:bg-slate-900 dark:border-slate-800">
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-base"
              style={{ backgroundColor: `${r1.domain.color}1a`, color: r1.domain.color }}
            >
              {r1.domain.icon}
            </span>
            {t('r1.placement')}
          </CardTitle>
          <CardDescription className="dark:text-slate-400">{r1.domain.name}</CardDescription>
        </div>
        <Badge variant="secondary" className="text-[10px]">
          {t('r1.deterministic', { pct: formatNumber(r1.placement.mastery_pct) })}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-md border border-slate-100 dark:border-slate-800 p-3.5 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{t('r1.stage')}</p>
            <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {r1.placement.stage_number}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{r1.stage?.title}</p>
          </div>
          <div className="rounded-md border border-slate-100 dark:border-slate-800 p-3.5 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{t('r1.level')}</p>
            <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {r1.placement.level_number}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {t('r1.withinStage', { stage: formatNumber(r1.placement.stage_number) })}
            </p>
          </div>
        </div>

        {r1.strategy.length > 0 && (
          <div>
            <p className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Target className="h-3.5 w-3.5 text-primary" /> {t('r1.strategy')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {r1.strategy.slice(0, 2).map((s) => s.label).join(' • ')}
            </p>
          </div>
        )}

        {pathItems.length > 0 && (
          <div>
            <p className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Map className="h-3.5 w-3.5 text-primary" /> {t('r1.nextUp')}
            </p>
            <ol className="space-y-1">
              {pathItems.map((p, i) => (
                <li key={p.skill_code} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className="h-4 w-4 rounded-full bg-primary/10 text-primary text-[9px] font-bold flex items-center justify-center shrink-0">
                    {i + 1}
                  </span>
                  {p.name}
                </li>
              ))}
            </ol>
          </div>
        )}

        {variant === 'full' && profileRows.length > 0 && (
          <div>
            <p className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-3">
              {t('r1.learningDimensions')}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
              {profileRows.map(({ d, v }) => (
                <div key={d} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600 dark:text-slate-300">{DIMENSION_LABELS[d]}</span>
                    <span className="text-slate-400 font-semibold">{v}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className={cn('h-full bg-primary rounded-full')} style={{ width: `${v}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <Link href="/assessments" className="block">
          <Button variant="outline" className="w-full text-xs font-semibold">
            {t('r1.managePath')} <ArrowRight className="h-4 w-4 ms-1.5 rtl:rotate-180" />
          </Button>
        </Link>
      </CardContent>
    </Card>
  );
}