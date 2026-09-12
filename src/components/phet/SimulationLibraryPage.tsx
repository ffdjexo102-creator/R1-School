'use client';

import { useEffect, useMemo, useState } from 'react';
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
  Heart,
  Star,
  Clock,
  BookOpen,
  Filter,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  SIMULATIONS,
  DISCIPLINE_GROUPS,
  SIMULATION_CATEGORIES,
  PHYSICS_GROUPS,
  getSimulationsByPhysicsDomain,
  getVerifiedSimulations,
  getSimulationById,
} from '@/lib/phet/registry';
import type { Discipline, SimulationCategoryId } from '@/lib/phet/types';
import { getRecentExperiments, clearRecentExperiments } from '@/lib/phet/recent';
import { getFavorites, toggleFavorite, getCompletedIds, getRecommendedIds } from '@/lib/phet/favorites';
import { getCompletionPercent } from '@/lib/phet/experiences';
import { SimulationCard } from '@/components/phet/SimulationCard';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type DisciplineFilter = Discipline | 'all';
type DifficultyFilter = 1 | 2 | 3 | 'all';
type LevelFilter = string | 'all';
type SortFilter = 'title' | 'difficulty' | 'discipline' | 'recent';
type CategoryFilter = SimulationCategoryId | 'all';

const LEVEL_OPTIONS = [
  'Middle school',
  'Middle school / High school',
  'High school',
  'High school / Introductory university',
  'High school / University',
  'University',
] as const;

const PAGE_SIZE = 24;

export function SimulationLibraryPage() {
  const [query, setQuery] = useState('');
  const [discipline, setDiscipline] = useState<DisciplineFilter>('all');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [difficulty, setDifficulty] = useState<DifficultyFilter>('all');
  const [level, setLevel] = useState<LevelFilter>('all');
  const [sortBy, setSortBy] = useState<SortFilter>('title');
  const [page, setPage] = useState(1);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [showCompletedOnly, setShowCompletedOnly] = useState(false);
  const [recent, setRecent] = useState(() => getRecentExperiments());
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const [completed, setCompleted] = useState<Set<string>>(() => new Set());
  const [recentIds, setRecentIds] = useState<string[]>([]);

  useEffect(() => {
    setFavorites(getFavorites());
    setCompleted(getCompletedIds());
    const recents = getRecentExperiments();
    setRecent(recents);
    setRecentIds(recents.map(r=>r.simId));
  }, []);

  const verifiedCount = getVerifiedSimulations().length;
  const totalActivities = SIMULATIONS.length * 6;
  const byDisc = useMemo(()=>{
    const m: Record<string, number> = {};
    for(const s of SIMULATIONS) m[s.discipline]=(m[s.discipline]??0)+1;
    return m;
  },[]);

  const categoriesForDiscipline = useMemo(()=> {
    if(discipline==='all') return SIMULATION_CATEGORIES;
    const group = DISCIPLINE_GROUPS.find(g=>g.id===discipline);
    if(!group) return SIMULATION_CATEGORIES.filter(c=>c.id===discipline);
    return SIMULATION_CATEGORIES.filter(c=> (group.categories as readonly string[]).includes(c.id));
  }, [discipline]);

  const results = useMemo(() => {
    let filtered = SIMULATIONS.filter((sim) => {
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = [sim.title, sim.description, sim.subjects.join(' '), sim.keywords.join(' '), sim.category, sim.discipline]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (discipline !== 'all' && sim.discipline !== discipline) return false;
      if (category !== 'all' && sim.category !== category) return false;
      if (difficulty !== 'all' && sim.difficulty !== difficulty) return false;
      if (level !== 'all' && sim.educationalLevel !== level) return false;
      if (showFavoritesOnly && !favorites.has(sim.id)) return false;
      if (showCompletedOnly && !completed.has(sim.id)) return false;
      return true;
    });

    filtered = [...filtered].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'difficulty') return a.difficulty - b.difficulty;
      if (sortBy === 'discipline') return a.discipline.localeCompare(b.discipline);
      if (sortBy === 'recent') {
        const ai = recentIds.indexOf(a.id);
        const bi = recentIds.indexOf(b.id);
        if(ai===-1 && bi===-1) return a.title.localeCompare(b.title);
        if(ai===-1) return 1;
        if(bi===-1) return -1;
        return ai - bi;
      }
      return 0;
    });
    return filtered;
  }, [query, discipline, category, difficulty, level, sortBy, showFavoritesOnly, showCompletedOnly, favorites, completed, recentIds]);

  useEffect(()=> setPage(1), [query, discipline, category, difficulty, level, showFavoritesOnly, showCompletedOnly, sortBy]);

  const totalPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const paged = useMemo(()=> results.slice((page-1)*PAGE_SIZE, page*PAGE_SIZE), [results, page]);

  const recentSims = useMemo(
    () =>
      recent
        .map((r) => ({ recent: r, sim: getSimulationById(r.simId) }))
        .filter((r): r is { recent: (typeof recent)[number]; sim: NonNullable<ReturnType<typeof getSimulationById>> } => Boolean(r.sim))
        .slice(0, 6),
    [recent]
  );

  const favoriteSims = useMemo(()=> SIMULATIONS.filter(s=>favorites.has(s.id)).slice(0,6), [favorites]);
  const completedSims = useMemo(()=> SIMULATIONS.filter(s=>completed.has(s.id)).slice(0,6), [completed]);
  const recommendedIds = useMemo(()=> getRecommendedIds(SIMULATIONS.map(s=>s.id), favorites, recentIds, completed, 6), [favorites, recentIds, completed]);
  const recommendedSims = useMemo(()=> recommendedIds.map(id=>getSimulationById(id)).filter(Boolean) as typeof SIMULATIONS, [recommendedIds]);

  const handleToggleFav = (id: string) => {
    const next = toggleFavorite(id);
    setFavorites(new Set(next));
  };

  return (
    <div className="mx-auto max-w-[1280px] px-0">
      {/* ── Header — lab ledger ── */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="h-[3px] bg-slate-900 dark:bg-white" />
        <div className="h-px bg-slate-200 dark:bg-slate-800" />
        <div className="p-6 md:p-8">
          <p className="font-mono text-[11px] tracking-[0.16em] text-slate-500 dark:text-slate-400">
            LABORATORY CATALOG · R1 UNIVERSITY · PHET · UNIVERSITY OF COLORADO BOULDER
          </p>
          <div className="mt-3 flex flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 flex-1">
              <h1 className="font-serif text-[28px] md:text-[32px] font-semibold leading-none tracking-tight text-slate-900 dark:text-white">
                Simulation Library
              </h1>
              <p className="mt-3 max-w-[640px] text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-400">
                167 interactive builds — Physics, Chemistry, Biology, Earth &amp; Space, Mathematics. Every simulation is the official PhET HTML5, augmented by six R1 investigations, progress tracking, and tutor context.
              </p>
              <div className="mt-5 flex flex-wrap gap-2 font-mono text-[11px] tracking-wide">
                <span className="inline-flex items-center gap-1.5 rounded border border-slate-900 bg-slate-900 px-2.5 py-1 text-white dark:border-white dark:bg-white dark:text-slate-900">
                  <Layers className="h-3 w-3" /> {SIMULATIONS.length} SIMULATIONS
                </span>
                <span className="inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" /> {verifiedCount} VERIFIED
                </span>
                <span className="rounded border border-slate-200 bg-white px-2.5 py-1 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  5 DISCIPLINES · {totalActivities} ACTIVITIES
                </span>
                <span className="hidden sm:inline-flex rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                  PHET CC BY 4.0 · R1 content © R1
                </span>
              </div>
            </div>

            {/* Search + controls — instrument panel */}
            <div className="w-full shrink-0 space-y-3 lg:w-[360px]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search title, equation, concept…"
                  className="h-11 rounded-md border-slate-200 bg-white pl-9 pr-9 font-mono text-[13px] placeholder:font-sans placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800"
                  aria-label="Search simulations"
                />
                {query ? (
                  <button
                    onClick={() => setQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700"
                    aria-label="Clear search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1 font-mono text-[11px] tracking-wide text-slate-500">
                  <ArrowUpDown className="h-3 w-3" /> SORT
                </span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as never)}
                  className="h-8 flex-1 rounded-md border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="title">Title A–Z</option>
                  <option value="difficulty">Difficulty</option>
                  <option value="discipline">Discipline</option>
                  <option value="recent">Recent</option>
                </select>
                <span className="font-mono text-[11px] text-slate-400">
                  {results.length} · p{page}/{totalPages}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowFavoritesOnly((v) => !v)}
                  className={cn(
                    'flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 font-mono text-xs tracking-wide',
                    showFavoritesOnly
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  )}
                >
                  <Heart className={cn('h-3.5 w-3.5', showFavoritesOnly && 'fill-current')} /> SAVED {favorites.size}
                </button>
                <button
                  onClick={() => setShowCompletedOnly((v) => !v)}
                  className={cn(
                    'flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 font-mono text-xs tracking-wide',
                    showCompletedOnly
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  )}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> DONE {completed.size}
                </button>
              </div>
              <p className="font-mono text-[11px] leading-relaxed text-slate-400">
                PhET builds are the original University of Colorado work. R1 adds notes, progress, and tutor.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Recent / Saved / Completed — ledger strip ── */}
      {(recentSims.length > 0 || favoriteSims.length > 0 || completedSims.length > 0) && (
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {recentSims.length > 0 && (
            <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-widest text-slate-500">
                  <History className="h-3.5 w-3.5" /> RECENT
                </h2>
                <button
                  onClick={() => {
                    clearRecentExperiments();
                    setRecent([]);
                    setRecentIds([]);
                  }}
                  className="font-mono text-[11px] text-slate-400 hover:text-slate-600"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentSims.map(({ recent: r, sim }) => (
                  <Link
                    key={sim.id}
                    href={`/lab/sim/${sim.id}`}
                    className="group inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-slate-900 dark:bg-white" />
                    <span className="max-w-[14ch] truncate">{sim.title}</span>
                    <span className="rounded bg-slate-100 px-1 py-0.5 text-[10px] text-slate-500 dark:bg-slate-700 dark:text-slate-300">
                      {r.launches}×
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}
          {favoriteSims.length > 0 && (
            <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold tracking-widest text-slate-500">
                <Heart className="h-3.5 w-3.5" /> SAVED
              </h2>
              <div className="flex flex-wrap gap-2">
                {favoriteSims.map((sim) => (
                  <Link
                    key={sim.id}
                    href={`/lab/sim/${sim.id}`}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {sim.title}
                  </Link>
                ))}
              </div>
            </section>
          )}
          {completedSims.length > 0 && (
            <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold tracking-widest text-slate-500">
                <CheckCircle2 className="h-3.5 w-3.5" /> COMPLETED
              </h2>
              <div className="flex flex-wrap gap-2">
                {completedSims.map((sim) => (
                  <Link
                    key={sim.id}
                    href={`/lab/sim/${sim.id}`}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {sim.title}
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Recommended */}
      {recommendedSims.length > 0 && !showFavoritesOnly && !showCompletedOnly && !query && discipline === 'all' && category === 'all' && (
        <section className="mt-6">
          <h2 className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold tracking-widest text-slate-500">
            <Star className="h-3.5 w-3.5" /> RECOMMENDED
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recommendedSims.map((sim) => (
              <SimulationCard key={'rec-' + sim.id} sim={sim} />
            ))}
          </div>
        </section>
      )}

      {/* ── Filters — instrument index ── */}
      <div className="mt-6 space-y-4 rounded-lg border border-slate-200 bg-white p-4 md:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-widest text-slate-500">
            <FlaskConical className="h-3.5 w-3.5" /> DISCIPLINE
          </span>
          <button
            onClick={() => {
              setDiscipline('all');
              setCategory('all');
            }}
            className={cn(
              'rounded-md px-3 py-1.5 font-mono text-xs tracking-wide border',
              discipline === 'all'
                ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            )}
          >
            All <span className="ml-1 text-[10px] opacity-60">{SIMULATIONS.length}</span>
          </button>
          {DISCIPLINE_GROUPS.map((g) => {
            const count = SIMULATIONS.filter((s) => s.discipline === g.id).length;
            const active = discipline === g.id;
            return (
              <button
                key={g.id}
                onClick={() => {
                  setDiscipline(active ? 'all' : (g.id as Discipline));
                  setCategory('all');
                }}
                className={cn(
                  'rounded-md px-3 py-1.5 font-mono text-xs tracking-wide border',
                  active
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                )}
                title={g.description}
              >
                {g.label} <span className={cn('ml-1 text-[10px]', active ? 'text-white/60 dark:text-slate-500' : 'text-slate-400')}>{count}</span>
              </button>
            );
          })}
        </div>

        {categoriesForDiscipline.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-widest text-slate-500">
              <Filter className="h-3.5 w-3.5" /> CATEGORY
            </span>
            <button
              onClick={() => setCategory('all')}
              className={cn(
                'rounded-md px-2.5 py-1 font-mono text-[11px] tracking-wide border',
                category === 'all'
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              )}
            >
              All
            </button>
            {categoriesForDiscipline.map((c) => {
              const count = SIMULATIONS.filter((s) => s.category === c.id).length;
              if (count === 0) return null;
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => setCategory(active ? 'all' : c.id)}
                  className={cn(
                    'rounded-md px-2.5 py-1 font-mono text-[11px] tracking-wide border',
                    active
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  )}
                  title={c.description}
                >
                  {c.label} <span className="ml-1 text-[10px] opacity-60">{count}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
          <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-widest text-slate-500">
            <SlidersHorizontal className="h-3.5 w-3.5" /> FILTERS
          </span>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-slate-500">Difficulty</span>
            {(['all', 1, 2, 3] as const).map((d) => (
              <button
                key={String(d)}
                onClick={() => setDifficulty(d as never)}
                className={cn(
                  'rounded-md border px-2.5 py-1 font-mono text-[11px] tracking-wide',
                  difficulty === d
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                )}
              >
                {d === 'all' ? 'All' : d === 1 ? 'Intro' : d === 2 ? 'Intermediate' : 'Advanced'}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 font-mono text-[11px] text-slate-500">
              <GraduationCap className="h-3.5 w-3.5" /> Level
            </span>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as LevelFilter)}
              className="h-8 rounded-md border border-slate-200 bg-white px-2 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All levels</option>
              {LEVEL_OPTIONS.map((lv) => (
                <option key={lv} value={lv}>
                  {lv}
                </option>
              ))}
            </select>
          </div>
          {(discipline !== 'all' || category !== 'all' || difficulty !== 'all' || level !== 'all' || query || showFavoritesOnly || showCompletedOnly) && (
            <button
              onClick={() => {
                setDiscipline('all');
                setCategory('all');
                setDifficulty('all');
                setLevel('all');
                setQuery('');
                setShowFavoritesOnly(false);
                setShowCompletedOnly(false);
              }}
              className="ml-auto font-mono text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400"
            >
              Reset →
            </button>
          )}
        </div>
      </div>

      {/* R1 Lab disciplines — ledger */}
      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/30">
        <p className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-widest text-slate-600 dark:text-slate-300">
          <BookOpen className="h-3.5 w-3.5" /> CATALOG INDEX
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5 font-mono text-[11px]">
          {DISCIPLINE_GROUPS.map((g) => (
            <span
              key={g.id}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              {g.label}: {SIMULATIONS.filter((s) => s.discipline === g.id).length}
            </span>
          ))}
        </div>
      </div>

      {/* Grid */}
      {results.length > 0 ? (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {paged.map((sim, idx) => {
              const catalogNo = String((page - 1) * PAGE_SIZE + idx + 1).padStart(3, '0');
              return (
                <div key={sim.id} className="relative">
                  <SimulationCard sim={sim} catalogNo={catalogNo} />
                  <button
                    onClick={() => handleToggleFav(sim.id)}
                    aria-label={favorites.has(sim.id) ? 'Remove saved' : 'Save'}
                    className={cn(
                      'absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-md border bg-white/90 text-slate-400 backdrop-blur hover:text-slate-900 dark:bg-slate-800/90 dark:border-slate-700',
                      favorites.has(sim.id) && 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800 dark:border-white dark:bg-white dark:text-slate-900'
                    )}
                  >
                    <Heart className={cn('h-3.5 w-3.5', favorites.has(sim.id) && 'fill-current')} />
                  </button>
                </div>
              );
            })}
          </div>
          {totalPages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-3">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="font-mono text-xs text-slate-500">
                {String(page).padStart(2, '0')} / {String(totalPages).padStart(2, '0')} · {results.length} results
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
          <p className="mt-6 text-center font-mono text-[11px] tracking-wide text-slate-400">
            SHOWING {paged.length} OF {results.length} · {SIMULATIONS.length} TOTAL · {totalActivities} ACTIVITIES · THUMBNAILS LAZY · BUILDS LAZY
          </p>
        </>
      ) : (
        <div className="mt-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-12 text-center dark:border-slate-700 dark:bg-slate-900/40">
          <p className="font-serif text-sm font-semibold text-slate-700 dark:text-slate-200">No simulations match the index.</p>
          <p className="mt-1 font-mono text-xs text-slate-400">Try “circuit”, “wave”, “pendulum”, “gas” — or reset.</p>
          <button
            onClick={() => {
              setDiscipline('all');
              setCategory('all');
              setDifficulty('all');
              setLevel('all');
              setQuery('');
              setShowFavoritesOnly(false);
              setShowCompletedOnly(false);
            }}
            className="mt-4 rounded-md border border-slate-900 bg-slate-900 px-4 py-2 font-mono text-xs font-semibold tracking-wide text-white hover:bg-slate-800 dark:border-white dark:bg-white dark:text-slate-900"
          >
            RESET INDEX
          </button>
        </div>
      )}

      <p className="mt-8 flex flex-wrap items-center justify-center gap-2 text-center font-mono text-[11px] leading-relaxed tracking-wide text-slate-400">
        <span className="rounded border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-800">PHET · UNIVERSITY OF COLORADO BOULDER · CC BY 4.0 · PHET.COLORADO.EDU</span>
        <span className="hidden sm:inline">·</span>
        <span>R1 content (objectives, activities, notes, tutor) © R1 · PhET builds retain original licensing</span>
      </p>
    </div>
  );
}
