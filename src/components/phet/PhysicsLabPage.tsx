'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  FlaskConical,
  History,
  Search,
  X,
  Beaker,
  CheckCircle2,
  Layers,
  GraduationCap,
  SlidersHorizontal,
  ArrowUpDown,
} from 'lucide-react';
import {
  SIMULATIONS,
  PHYSICS_GROUPS,
  getSimulationsByPhysicsDomain,
  getVerifiedSimulations,
  getSimulationById,
} from '@/lib/phet/registry';
import type { PhysicsDomain } from '@/lib/phet/types';
import { getRecentExperiments, clearRecentExperiments } from '@/lib/phet/recent';
import { SimulationCard } from '@/components/phet/SimulationCard';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type DomainFilter = PhysicsDomain | 'all' | 'chemistry-math';
type DifficultyFilter = 1 | 2 | 3 | 'all';
type LevelFilter = string | 'all';

const LEVEL_OPTIONS = [
  'Middle school',
  'Middle school / High school',
  'High school',
  'High school / Introductory university',
  'High school / University',
  'University',
] as const;

export function PhysicsLabPage() {
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState<DomainFilter>('all');
  const [difficulty, setDifficulty] = useState<DifficultyFilter>('all');
  const [level, setLevel] = useState<LevelFilter>('all');
  const [sortBy, setSortBy] = useState<'title' | 'difficulty' | 'domain'>('title');
  const [recent, setRecent] = useState(() => getRecentExperiments());

  const verifiedCount = getVerifiedSimulations().length;
  const physicsCount = SIMULATIONS.filter((s) => s.physicsDomain).length;
  const totalActivities = SIMULATIONS.length * 6;

  const results = useMemo(() => {
    let filtered = SIMULATIONS.filter((sim) => {
      // Text search
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = [sim.title, sim.description, sim.subjects.join(' '), sim.keywords.join(' '), sim.category]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      // Domain filter
      if (domain !== 'all') {
        if (domain === 'chemistry-math') {
          if (sim.physicsDomain) return false;
        } else if (sim.physicsDomain !== domain) return false;
      }
      // Difficulty
      if (difficulty !== 'all' && sim.difficulty !== difficulty) return false;
      // Level
      if (level !== 'all' && sim.educationalLevel !== level) return false;
      return true;
    });

    // Sorting
    filtered = [...filtered].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'difficulty') return a.difficulty - b.difficulty;
      if (sortBy === 'domain') return (a.physicsDomain ?? 'zzz').localeCompare(b.physicsDomain ?? 'zzz');
      return 0;
    });
    return filtered;
  }, [query, domain, difficulty, level, sortBy]);

  const recentSims = useMemo(
    () =>
      recent
        .map((r) => ({ recent: r, sim: getSimulationById(r.simId) }))
        .filter((r): r is { recent: (typeof recent)[number]; sim: NonNullable<ReturnType<typeof getSimulationById>> } => Boolean(r.sim))
        .slice(0, 6),
    [recent]
  );

  return (
    <div className="mx-auto max-w-7xl">
      {/* ── Lab header ── */}
      <div className="mb-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                <Beaker className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  R1 Physics Lab
                </h1>
                <p className="text-xs font-medium uppercase tracking-widest text-slate-500">
                  PhET Interactive Simulations — University of Colorado Boulder
                </p>
              </div>
            </div>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              A serious laboratory for physics. Every simulation is a real PhET build, verified and
              launchable. Each experience includes exploration, guided procedure, challenges and
              investigation — not just a link.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Badge variant="secondary" className="gap-1.5 font-normal">
                <Layers className="h-3 w-3" /> {SIMULATIONS.length} simulations
              </Badge>
              <Badge variant="secondary" className="gap-1.5 font-normal">
                <CheckCircle2 className="h-3 w-3 text-emerald-600" /> {verifiedCount} verified
              </Badge>
              <Badge variant="secondary" className="gap-1.5 font-normal">
                {physicsCount} physics · {SIMULATIONS.length - physicsCount} supplementary
              </Badge>
              <Badge variant="secondary" className="gap-1.5 font-normal">
                {totalActivities} activities
              </Badge>
            </div>
          </div>

          {/* Search + controls */}
          <div className="w-full max-w-sm space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, topic, equation, concept…"
                className="h-10 pl-9 pr-8 text-sm"
                aria-label="Search simulations"
              />
              {query && (
                <button
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="flex items-center gap-1 text-slate-500">
                <ArrowUpDown className="h-3 w-3" /> Sort
              </span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as never)}
                className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="title">Title A–Z</option>
                <option value="difficulty">Difficulty</option>
                <option value="domain">Domain</option>
              </select>
              <span className="ml-auto text-slate-500">
                {results.length} results
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Recent */}
      {recentSims.length > 0 && (
        <section className="mb-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-500">
              <History className="h-4 w-4" /> Recent
            </h2>
            <button
              onClick={() => {
                clearRecentExperiments();
                setRecent([]);
              }}
              className="text-xs font-medium text-slate-400 hover:text-slate-600"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {recentSims.map(({ recent: r, sim }) => (
              <Link
                key={sim.id}
                href={`/lab/sim/${sim.id}`}
                className="group inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {sim.title}
                <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-700">
                  {r.launches}×
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Filters */}
      <div className="mb-6 space-y-4">
        {/* Domain */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1 text-xs font-semibold uppercase tracking-widest text-slate-500">
            <FlaskConical className="h-3.5 w-3.5" /> Domain
          </span>
          <button
            onClick={() => setDomain('all')}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
              domain === 'all'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            )}
          >
            All <span className="ml-1 text-[10px] opacity-60">{SIMULATIONS.length}</span>
          </button>
          {PHYSICS_GROUPS.map((g) => {
            const count = getSimulationsByPhysicsDomain(g.id).length;
            const active = domain === g.id;
            return (
              <button
                key={g.id}
                onClick={() => setDomain(active ? 'all' : g.id)}
                className={cn(
                  'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
                  active
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                )}
                title={g.description}
              >
                {g.label} <span className={cn('ml-1 text-[10px]', active ? 'text-white/60' : 'text-slate-400')}>{count}</span>
              </button>
            );
          })}
          <button
            onClick={() => setDomain(domain === 'chemistry-math' ? 'all' : 'chemistry-math')}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
              domain === 'chemistry-math'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            )}
          >
            Chemistry / Math <span className="ml-1 text-[10px] opacity-60">{SIMULATIONS.length - physicsCount}</span>
          </button>
        </div>

        {/* Secondary filters */}
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <span className="flex items-center gap-1 text-xs font-semibold uppercase tracking-widest text-slate-500">
            <SlidersHorizontal className="h-3.5 w-3.5" /> Filters
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">Difficulty</span>
            {(['all', 1, 2, 3] as const).map((d) => (
              <button
                key={String(d)}
                onClick={() => setDifficulty(d as never)}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium transition',
                  difficulty === d
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                )}
              >
                {d === 'all' ? 'All' : d === 1 ? 'Beginner' : d === 2 ? 'Intermediate' : 'Advanced'}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 text-xs text-slate-500">
              <GraduationCap className="h-3.5 w-3.5" /> Level
            </span>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as LevelFilter)}
              className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="all">All levels</option>
              {LEVEL_OPTIONS.map((lv) => (
                <option key={lv} value={lv}>
                  {lv}
                </option>
              ))}
            </select>
          </div>
          {(domain !== 'all' || difficulty !== 'all' || level !== 'all' || query) && (
            <button
              onClick={() => {
                setDomain('all');
                setDifficulty('all');
                setLevel('all');
                setQuery('');
              }}
              className="ml-auto text-xs font-medium text-slate-500 hover:text-slate-700"
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Grid */}
      {results.length > 0 ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3">
            {results.map((sim) => (
              <SimulationCard key={sim.id} sim={sim} />
            ))}
          </div>
          <p className="mt-6 text-center text-xs text-slate-400">
            Showing {results.length} of {SIMULATIONS.length} simulations · Each simulation includes 6 lab activities
          </p>
        </>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-12 text-center dark:border-slate-700 dark:bg-slate-900/40">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            No simulations match your filters.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Try “circuit”, “wave”, “pendulum”, “gas”, or reset filters.
          </p>
          <button
            onClick={() => {
              setDomain('all');
              setDifficulty('all');
              setLevel('all');
              setQuery('');
            }}
            className="mt-4 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
          >
            Reset all filters
          </button>
        </div>
      )}

      <p className="mt-8 flex flex-wrap items-center justify-center gap-2 text-center text-xs text-slate-400">
        <Badge variant="secondary" className="font-normal">
          Physics foundation: PhET Interactive Simulations · University of Colorado Boulder · CC BY 4.0
        </Badge>
        <span className="hidden sm:inline">·</span>
        <span>All builds verified locally under /phet/sims/</span>
      </p>
    </div>
  );
}
