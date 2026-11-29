'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  History,
  Search,
  X,
  CheckCircle2,
  Heart,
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
import type { Discipline, RecentExperiment, SimulationCategoryId } from '@/lib/phet/types';
import { getRecentExperiments, clearRecentExperiments } from '@/lib/phet/recent';
import { getFavorites, toggleFavorite, getCompletedIds, getRecommendedIds } from '@/lib/phet/favorites';
import { getCompletionPercent } from '@/lib/phet/experiences';
import { SimulationCard } from '@/components/phet/SimulationCard';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { R1Empty, R1Masthead, R1Note, R1Section } from '@/components/r1/R1';
import { useI18n } from '@/lib/i18n/provider';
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
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [discipline, setDiscipline] = useState<DisciplineFilter>('all');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [difficulty, setDifficulty] = useState<DifficultyFilter>('all');
  const [level, setLevel] = useState<LevelFilter>('all');
  const [sortBy, setSortBy] = useState<SortFilter>('title');
  const [page, setPage] = useState(1);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [showCompletedOnly, setShowCompletedOnly] = useState(false);
  const [recent, setRecent] = useState<RecentExperiment[]>([]);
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
    <div className="mx-auto max-w-6xl space-y-6 pb-10 md:space-y-10">
      <R1Masthead
        kicker={t('lab.kicker')}
        title={t('lab.title')}
        lede={t('lab.lede')}
        meta={`${SIMULATIONS.length} simulations · ${verifiedCount} verified · ${DISCIPLINE_GROUPS.length} disciplines · ${totalActivities} activities`}
      />
      <R1Section label={t('lab.browse')}>
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('lab.searchPlaceholder')}
              className="h-12 bg-white pl-10 text-[13.5px] placeholder:text-slate-400 dark:bg-slate-900"
              aria-label={t('lab.searchLabel')}
            />
                {query ? (
                  <button
                    onClick={() => setQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700"
                    aria-label={t('lab.clearSearch')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{t('lab.context')}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Select
              size="sm"
              className="min-w-[132px]"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as never)}
              aria-label={t('lab.sortLabel')}
            >
              <option value="title">{t('lab.sort.title')}</option>
              <option value="difficulty">{t('lab.sort.difficulty')}</option>
              <option value="discipline">{t('lab.sort.discipline')}</option>
              <option value="recent">{t('lab.sort.recent')}</option>
            </Select>
            <Button
              variant={showFavoritesOnly ? 'default' : 'outline'}
              size="sm"
              onClick={() => setShowFavoritesOnly((v) => !v)}
              aria-pressed={showFavoritesOnly}
              className={showFavoritesOnly ? 'gap-1.5 text-xs bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200' : 'gap-1.5 text-xs'}
            >
              <Heart className={cn('h-3.5 w-3.5', showFavoritesOnly && 'fill-current')} /> {t('lab.saved', { count: favorites.size })}
            </Button>
            <Button
              variant={showCompletedOnly ? 'default' : 'outline'}
              size="sm"
              onClick={() => setShowCompletedOnly((v) => !v)}
              aria-pressed={showCompletedOnly}
              className={showCompletedOnly ? 'gap-1.5 text-xs bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200' : 'gap-1.5 text-xs'}
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> {t('lab.done', { count: completed.size })}
            </Button>
          </div>
          <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {t('lab.results', { count: results.length })}
          </span>
        </div>
        <R1Note className="mt-3">
          {t('lab.phetNote')}
        </R1Note>
      </R1Section>

      {/* ── Recent / Saved / Completed — R1 ledger ── */}
      {(recentSims.length > 0 || favoriteSims.length > 0 || completedSims.length > 0) && (
        <R1Section
          label={t('lab.yourShelf')}
          hint={t('lab.shelfHint', { recent: recentSims.length, saved: favorites.size, done: completed.size })}
          action={
            recentSims.length > 0 ? (
              <button
                onClick={() => {
                  clearRecentExperiments();
                  setRecent([]);
                  setRecentIds([]);
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              >
                {t('lab.clearRecent')}
              </button>
            ) : undefined
          }
        >
          <ol className="mt-1">
            {[
              ...recentSims.slice(0, 3).map(({ recent: r, sim }) => ({
                key: `recent-${sim.id}`,
                icon: <History className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />,
                title: sim.title,
                meta: t('lab.recentMeta', { discipline: sim.discipline, count: r.launches }),
                href: `/lab/sim/${sim.id}`,
              })),
              ...favoriteSims.slice(0, 2).map((sim) => ({
                key: `saved-${sim.id}`,
                icon: <Heart className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />,
                title: sim.title,
                meta: t('lab.savedMeta', { discipline: sim.discipline }),
                href: `/lab/sim/${sim.id}`,
              })),
              ...completedSims.slice(0, 2).map((sim) => ({
                key: `done-${sim.id}`,
                icon: <CheckCircle2 className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />,
                title: sim.title,
                meta: t('lab.doneMeta', { discipline: sim.discipline }),
                href: `/lab/sim/${sim.id}`,
              })),
            ].map((row) => (
              <li key={row.key} className="border-t border-slate-200 last:border-b dark:border-slate-800">
                <Link href={row.href} className="group flex items-center gap-3 py-3">
                  {row.icon}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold text-slate-900 group-hover:underline group-hover:underline-offset-4 dark:text-slate-100">
                      {row.title}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">{row.meta}</span>
                  </span>
                  <span className="shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ol>
        </R1Section>
      )}

      {/* Recommended */}
      {recommendedSims.length > 0 && !showFavoritesOnly && !showCompletedOnly && !query && discipline === 'all' && category === 'all' && (
        <R1Section label={t('lab.recommended')} hint={`${recommendedSims.length}`}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recommendedSims.map((sim) => (
              <SimulationCard key={'rec-' + sim.id} sim={sim} />
            ))}
          </div>
        </R1Section>
      )}

      {/* ── Filters — Lessons "Context" quiet row ── */}
      <R1Section label={t('lab.refine')}>
        <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{t('lab.context')}</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <Select
                size="sm"
                className="min-w-[148px]"
                value={discipline}
                onChange={(e) => {
                  setDiscipline(e.target.value as DisciplineFilter);
                  setCategory('all');
                }}
                aria-label={t('lab.disciplineLabel')}
              >
                <option value="all">{t('lab.discipline.all', { count: SIMULATIONS.length })}</option>
                {DISCIPLINE_GROUPS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label} ({SIMULATIONS.filter((s) => s.discipline === g.id).length})
                  </option>
                ))}
              </Select>
              {categoriesForDiscipline.length > 1 && (
                <Select
                  size="sm"
                  className="min-w-[148px]"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CategoryFilter)}
                  aria-label={t('lab.categoryLabel')}
                >
                  <option value="all">{t('lab.allCategories')}</option>
                  {categoriesForDiscipline.map((c) => {
                    const count = SIMULATIONS.filter((s) => s.category === c.id).length;
                    if (count === 0) return null;
                    return (
                      <option key={c.id} value={c.id}>
                        {c.label} ({count})
                      </option>
                    );
                  })}
                </Select>
              )}
              <Select
                size="sm"
                className="min-w-[168px]"
                value={level}
                onChange={(e) => setLevel(e.target.value as LevelFilter)}
                aria-label={t('lab.levelLabel')}
              >
                <option value="all">{t('lab.allLevels')}</option>
                {LEVEL_OPTIONS.map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{t('lab.difficultyGroup')}</span>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Difficulty">
              {(['all', 1, 2, 3] as const).map((d) => (
                <Button
                  key={String(d)}
                  variant={difficulty === d ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setDifficulty(d as never)}
                  className={difficulty === d ? 'text-xs bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200' : 'text-xs'}
                >
                  {d === 'all' ? t('lab.resetFilters') : d === 1 ? t('lab.difficulty.intro') : d === 2 ? t('lab.difficulty.intermediate') : t('lab.difficulty.advanced')}
                </Button>
              ))}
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
                className="ml-auto text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              >
                {t('lab.reset')}
              </button>
            )}
          </div>
        </div>
      </R1Section>

      {/* Catalog index — quiet note */}
      <R1Note>
        {t('lab.catalogIndex')}{' — '}
        {DISCIPLINE_GROUPS.map((g) => `${g.label} ${SIMULATIONS.filter((s) => s.discipline === g.id).length}`).join(' · ')}
      </R1Note>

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
                      'absolute right-2 top-2 inline-flex h-10 w-10 items-center justify-center rounded-[6px] border bg-white text-slate-400 hover:text-slate-900 md:h-7 md:w-7 dark:bg-slate-900 dark:border-slate-700',
                      favorites.has(sim.id) && 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800 dark:border-white dark:bg-white dark:text-slate-900'
                    )}
                  >
                    <Heart className={cn('h-4 w-4 md:h-3.5 md:w-3.5', favorites.has(sim.id) && 'fill-current')} />
                  </button>
                </div>
              );
            })}
          </div>
          {totalPages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="h-10 w-10 p-0 md:h-8 md:w-8"
                aria-label={t('lab.previousPage')}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-xs tabular-nums text-slate-500">
                {String(page).padStart(2, '0')} / {String(totalPages).padStart(2, '0')} · {results.length} results
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="h-10 w-10 p-0 md:h-8 md:w-8"
                aria-label={t('lab.nextPage')}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
          <R1Note className="mt-6 text-center">
            {t('lab.showing', { shown: paged.length, total: SIMULATIONS.length, activities: totalActivities })}
          </R1Note>
        </>
      ) : (
        <R1Empty
          title={t('lab.emptyTitle')}
          body={t('lab.emptyBody')}
          action={
            <Button
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => {
                setDiscipline('all');
                setCategory('all');
                setDifficulty('all');
                setLevel('all');
                setQuery('');
                setShowFavoritesOnly(false);
                setShowCompletedOnly(false);
              }}
            >
              {t('lab.resetFilters')}
            </Button>
          }
        />
      )}

      <R1Note className="text-center">
        {t('lab.attribution')}
      </R1Note>
    </div>
  );
}
