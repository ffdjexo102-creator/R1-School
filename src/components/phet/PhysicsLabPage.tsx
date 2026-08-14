'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { FlaskConical, History, Search, X } from 'lucide-react';
import {
  SIMULATION_CATEGORIES,
  SIMULATIONS,
  searchSimulations,
  getSimulationById,
} from '@/lib/phet/registry';
import type { SimulationCategoryId } from '@/lib/phet/types';
import { getRecentExperiments, clearRecentExperiments } from '@/lib/phet/recent';
import { SimulationCard } from '@/components/phet/SimulationCard';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type Filter = SimulationCategoryId | 'all';

export function PhysicsLabPage() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [recent, setRecent] = useState(() => getRecentExperiments());

  const results = useMemo(() => {
    const searched = searchSimulations(query);
    return filter === 'all'
      ? searched
      : searched.filter((s) => s.category === filter);
  }, [query, filter]);

  const recentSims = useMemo(
    () =>
      recent
        .map((r) => ({ recent: r, sim: getSimulationById(r.simId) }))
        .filter((r): r is { recent: (typeof recent)[number]; sim: NonNullable<ReturnType<typeof getSimulationById>> } => Boolean(r.sim))
        .slice(0, 4),
    [recent]
  );

  return (
    <div className="mx-auto max-w-6xl">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FlaskConical className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold tracking-tight">R1 Physics Lab</h1>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Interactive physics simulations for every chapter of the syllabus.
          </p>
        </div>
        <div className="w-full max-w-sm">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search simulations, topics, equations…"
              className="pl-9 pr-8"
              aria-label="Search simulations"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Recent experiments */}
      {recentSims.length > 0 && (
        <section className="mb-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <History className="h-4 w-4" />
              Recent experiments
            </h2>
            <button
              onClick={() => {
                clearRecentExperiments();
                setRecent([]);
              }}
              className="text-xs font-medium text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-300"
            >
              Clear history
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {recentSims.map(({ recent: r, sim }) => (
              <Link
                key={sim.id}
                href={`/lab/sim/${sim.id}`}
                className="group flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-primary/50 hover:shadow-elevated dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <span className="h-2 w-2 rounded-full bg-primary" />
                {sim.title}
                <span className="text-[11px] font-normal text-slate-400">
                  {r.launches}×
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Category filter */}
      <div className="mb-6 flex flex-wrap gap-2">
        <button
          onClick={() => setFilter('all')}
          className={cn(
            'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
            filter === 'all'
              ? 'bg-primary text-white shadow-sm'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
          )}
        >
          All ({SIMULATIONS.length})
        </button>
        {SIMULATION_CATEGORIES.map((cat) => {
          const count = SIMULATIONS.filter((s) => s.category === cat.id).length;
          const active = filter === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => setFilter(active ? 'all' : cat.id)}
              className={cn(
                'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
                active
                  ? 'bg-primary text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              )}
            >
              {cat.label}
              <span className={cn('ml-1.5 text-[10px]', active ? 'text-white/70' : 'text-slate-400')}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Simulation grid */}
      {results.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((sim) => (
            <SimulationCard key={sim.id} sim={sim} />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/50 p-12 text-center dark:border-slate-700 dark:bg-slate-900/40">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            No simulations match “{query}”.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Try “force”, “wave”, “circuit”, “light”, “gas” or another topic.
          </p>
        </div>
      )}

      {/* Footer note */}
      <p className="mt-8 flex items-center justify-center gap-2 text-center text-xs text-slate-400">
        <Badge variant="secondary" className="font-normal">
          Physics foundation: PhET Interactive Simulations (University of Colorado Boulder)
        </Badge>
      </p>
    </div>
  );
}