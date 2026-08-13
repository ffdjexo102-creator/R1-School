'use client';

import React, { useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Search,
  Wrench,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import {
  getNodeById,
  getSyllabusCoverage,
  getSyllabusForDomain,
  type SyllabusEntry,
} from '@/lib/physics/masterRegistry';
import {
  getSyllabusReadinessReport,
  getSyllabusTopicReadiness,
  type TopicReadiness,
} from '@/lib/physics/engineReadiness';
import type { PhysicsDomain } from '@/lib/physics/types';

const READINESS_BADGE: Record<TopicReadiness, string> = {
  'engine-ready': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400',
  partial: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400',
  'knowledge-only': 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  missing: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400',
};

const READINESS_LABEL: Record<TopicReadiness, string> = {
  'engine-ready': 'Engine Ready',
  partial: 'Partial Engine Support',
  'knowledge-only': 'Knowledge Only',
  missing: 'Missing',
};

const DOMAIN_TABS: { id: PhysicsDomain; label: string }[] = [
  { id: 'classical-mechanics', label: 'Mechanics' },
  { id: 'fluids', label: 'Fluids' },
  { id: 'thermodynamics', label: 'Thermodynamics' },
  { id: 'electromagnetism', label: 'Electromagnetism' },
  { id: 'optics', label: 'Optics' },
  { id: 'waves', label: 'Waves' },
  { id: 'special-relativity', label: 'Special Relativity' },
  { id: 'general-relativity', label: 'General Relativity' },
  { id: 'quantum', label: 'Quantum' },
  { id: 'atomic', label: 'Atomic & Molecular' },
  { id: 'nuclear', label: 'Nuclear' },
  { id: 'particle', label: 'Particle' },
  { id: 'condensed', label: 'Condensed Matter' },
  { id: 'plasma', label: 'Plasma' },
  { id: 'astro', label: 'Astrophysics' },
  { id: 'math', label: 'Mathematics' },
];

function matchesQuery(entries: SyllabusEntry[], query: string): SyllabusEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  return entries.filter((e) => {
    const nodes = e.nodeIds
      .map((id) => getNodeById(id)?.name ?? '')
      .join(' ');
    return (
      e.topic.toLowerCase().includes(q) ||
      e.topicCode.toLowerCase().includes(q) ||
      e.nodeIds.join(' ').toLowerCase().includes(q) ||
      nodes.toLowerCase().includes(q)
    );
  });
}

export default function SyllabusPage() {
  const [activeTab, setActiveTab] = useState('classical-mechanics');
  const [query, setQuery] = useState('');

  const coverage = useMemo(() => getSyllabusCoverage(), []);
  const readinessReport = useMemo(() => getSyllabusReadinessReport(), []);
  const topicReadiness = useMemo(() => getSyllabusTopicReadiness(), []);
  const readinessByCode = useMemo(
    () => new Map(topicReadiness.map((t) => [t.topicCode, t])),
    [topicReadiness]
  );

  const domains = useMemo(
    () =>
      DOMAIN_TABS.map((d) => {
        const entries = getSyllabusForDomain(d.id);
        const covered = entries.filter((e) => e.nodeIds.length > 0).length;
        const rd = readinessReport.byDomain[d.id];
        return { ...d, entries, covered, total: entries.length, engineReady: rd?.engineReady ?? 0 };
      }),
    [readinessReport]
  );

  const active = domains.find((d) => d.id === activeTab) ?? domains[0];
  const filtered = useMemo(
    () => matchesQuery(active.entries, query),
    [active.entries, query]
  );
  const filteredCovered = filtered.filter((e) => e.nodeIds.length > 0).length;

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
          Physics Syllabus
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          The full R1 specification — every numbered topic mapped to the capability graph that powers the lab &amp; tutor.
        </p>
      </div>

      {/* Overall coverage + engine readiness */}
      <Card className="dark:bg-slate-900 dark:border-slate-800">
        <CardContent className="pt-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Spec Coverage
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                {coverage.covered}
                <span className="text-base font-medium text-slate-400"> / {coverage.total} topics</span>
              </p>
            </div>
            <div className="w-full md:max-w-xs space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{Math.round(coverage.coverageFraction * 100)}% covered</span>
                <span>{coverage.uncoveredTopics.length} gaps</span>
              </div>
              <Progress
                value={Math.round(coverage.coverageFraction * 100)}
                className="h-2.5 bg-slate-100 dark:bg-slate-800"
                indicatorClassName="bg-gradient-to-r from-blue-500 to-primary"
              />
            </div>
          </div>

          {/* Engine readiness buckets */}
          <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-2">
            {(
              [
                ['engine-ready', readinessReport.engineReady, 'emerald'],
                ['partial', readinessReport.partial, 'amber'],
                ['knowledge-only', readinessReport.knowledgeOnly, 'slate'],
                ['missing', readinessReport.missing, 'rose'],
              ] as const
            ).map(([level, count, tone]) => (
              <div
                key={level}
                className={cn(
                  'rounded-xl border px-3 py-2.5',
                  tone === 'emerald' && 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/60 dark:bg-emerald-950/20',
                  tone === 'amber' && 'border-amber-200 bg-amber-50/60 dark:border-amber-900/60 dark:bg-amber-950/20',
                  tone === 'slate' && 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/40',
                  tone === 'rose' && 'border-rose-200 bg-rose-50/60 dark:border-rose-900/60 dark:bg-rose-950/20'
                )}
              >
                <p className="text-lg font-bold leading-none text-slate-900 dark:text-slate-100 tabular-nums">
                  {count}
                  <span className="text-xs font-semibold text-slate-400 ml-1">
                    {Math.round((count / readinessReport.totalTopics) * 100)}%
                  </span>
                </p>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {READINESS_LABEL[level]}
                </p>
              </div>
            ))}
          </div>

          {/* Search */}
          <div className="mt-6 relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search topics, node names, or ids (e.g. Schrödinger, em.coulomb-law, diffraction)…"
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-10 pr-4 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        </CardContent>
      </Card>

      {/* Domain tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex flex-wrap h-auto">
          {domains.map((d) => (
            <TabsTrigger key={d.id} value={d.id} className="text-xs font-semibold gap-1.5">
              {d.label}
              <span
                className={cn(
                  'text-[10px] font-bold rounded-full px-1.5 py-0.5 tabular-nums',
                  d.covered === d.total
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                    : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                )}
                title={`${d.covered}/${d.total} topics covered`}
              >
                {d.covered}/{d.total}
              </span>
              {d.engineReady > 0 && (
                <span
                  className="text-[10px] font-bold rounded-full px-1.5 py-0.5 tabular-nums bg-emerald-600 text-white"
                  title={`${d.engineReady} topics the engine can execute`}
                >
                  ⚙ {d.engineReady}
                </span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value={activeTab} className="mt-6">
          <Card className="dark:bg-slate-900 dark:border-slate-800">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 dark:text-slate-100">
                  <BookOpenCheck className="h-5 w-5 text-primary" />
                  {active.label}
                  <span className="text-sm font-medium text-slate-400 dark:text-slate-500">
                    • {active.entries.length} topics
                  </span>
                </CardTitle>
                <CardDescription className="dark:text-slate-400">
                  {query
                    ? `${filtered.length} matching topics — ${filteredCovered} covered`
                    : `${filteredCovered} of ${active.total} topics implemented as capability nodes`}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {filtered.length === 0 ? (
                <div className="text-center py-12 space-y-2">
                  <Search className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    No topics match “{query}”
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((e) => {
                    const covered = e.nodeIds.length > 0;
                    return (
                      <div key={e.topicCode} className="py-3.5 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mt-1 tabular-nums shrink-0">
                              {e.topicCode}
                            </span>
<p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {e.topic}
              </p>
            </div>
            <span className="shrink-0 mt-0.5">
              <span className={cn(
                'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                READINESS_BADGE[readinessByCode.get(e.topicCode)?.readiness ?? 'missing']
              )}>
                {READINESS_LABEL[readinessByCode.get(e.topicCode)?.readiness ?? 'missing']}
              </span>
            </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-2 pl-11">
                          {covered ? (
                            e.nodeIds.map((id) => {
                              const node = getNodeById(id);
                              return (
                                <span
                                  key={id}
                                  title={`${id}${node ? ` — ${node.statement.slice(0, 120)}` : ''}`}
                                >
                                  <Badge
                                    variant="secondary"
                                    className="text-[10px] font-semibold normal-case cursor-help hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                                  >
                                    {node?.name ?? id}
                                  </Badge>
                                </span>
                              );
                            })
                          ) : (
                            <Badge variant="warning" className="text-[10px] font-semibold gap-1 normal-case">
                              <Wrench className="h-2.5 w-2.5" /> Not implemented yet
                            </Badge>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            {/* Legend */}
              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                {(Object.keys(READINESS_LABEL) as TopicReadiness[]).map((level) => (
                  <span key={level} className="inline-flex items-center gap-1.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    <span className={cn('h-2 w-2 rounded-full', READINESS_BADGE[level])} />
                    {READINESS_LABEL[level]}
                  </span>
                ))}
                <p className="text-[10px] text-slate-400 dark:text-slate-500 ml-auto">
                  Readiness = can the LabEngine actually execute a mapped capability (not just know it)
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}