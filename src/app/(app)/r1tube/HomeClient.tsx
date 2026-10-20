// ─── R1Tube home feed ───────────────────────────────────────────────────────
// Subject chips, level/sort controls and the video grid. Search lives in the
// shell's top bar and arrives as ?q=; every filter change refetches from
// page 1. Access verdicts on each card come from the server — cards can
// never promise playback the watch page would deny.

'use client';

import React, { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { VideoGrid } from '@/components/r1tube/VideoGrid';
import { useVideoList } from '@/components/r1tube/useVideoList';
import { useI18n } from '@/lib/i18n/provider';
import { EDUCATION_LEVELS } from '@/lib/r1/education';

const SUBJECTS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
  'English',
  'History',
  'Geography',
  'General Studies',
] as const;

const SORTS = ['newest', 'popular', 'price_asc', 'price_desc'] as const;
type Sort = (typeof SORTS)[number];

function HomeFeed() {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const q = searchParams.get('q') ?? '';
  const [subject, setSubject] = useState('');
  const [level, setLevel] = useState('');
  const [sort, setSort] = useState<Sort>('newest');

  const buildUrl = useMemo(() => {
    return (page: number) => {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (subject) params.set('subject', subject);
      if (level) params.set('educationLevel', level);
      params.set('sort', sort);
      params.set('limit', '24');
      params.set('page', String(page));
      return `/api/r1tube/videos?${params.toString()}`;
    };
  }, [q, subject, level, sort]);

  const { items, loading, loadingMore, error, hasMore, loadMore, reload } = useVideoList(buildUrl, [q, subject, level, sort]);

const chipClass = (active: boolean) =>
    `shrink-0 rounded-full border px-3.5 py-2 text-xs font-medium transition-colors ${
      active
        ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
        : 'border-slate-300 text-slate-700 hover:border-slate-500 dark:border-slate-700 dark:text-slate-300 dark:hover:border-slate-500'
    }`;

  return (
    <div className="space-y-5">
      <h1 className="sr-only">{t('nav.r1tube')}</h1>

      {/* Subject chips — a horizontal scroll strip with the shared safe-area
          padding so the first/last chip clears a notched edge and the home
          indicator. Snap so a partial chip stays legible while swiping. */}
      <div
        className="-mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto px-1 pb-1 pt-0.5"
        style={{ scrollbarWidth: 'none' }}
        role="group"
        aria-label={t('r1tube.filter.allSubjects')}
      >
        <button type="button" onClick={() => setSubject('')} className={chipClass(!subject)} aria-pressed={!subject}>
          {t('r1tube.filter.allSubjects')}
        </button>
        {SUBJECTS.map((s) => (
          <button key={s} type="button" onClick={() => setSubject(s)} className={chipClass(subject === s)} aria-pressed={subject === s}>
            {s}
          </button>
        ))}
      </div>

{/* Level + sort */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          aria-label={t('r1tube.filter.allLevels')}
          className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-transparent px-2 text-xs text-slate-700 sm:flex-none dark:border-slate-700 dark:text-slate-300"
        >
          <option value="">{t('r1tube.filter.allLevels')}</option>
          {EDUCATION_LEVELS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.shortLabel}
            </option>
          ))}
        </select>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          aria-label={t('r1tube.sort.newest')}
          className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-transparent px-2 text-xs text-slate-700 sm:flex-none dark:border-slate-700 dark:text-slate-300"
        >
          <option value="newest">{t('r1tube.sort.newest')}</option>
          <option value="popular">{t('r1tube.sort.popular')}</option>
          <option value="price_asc">{t('r1tube.sort.priceAsc')}</option>
          <option value="price_desc">{t('r1tube.sort.priceDesc')}</option>
        </select>
      </div>

      <VideoGrid videos={items} loading={loading} error={error} onRetry={reload} />

      {hasMore && !loading && !error && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="rounded-full border border-slate-300 px-6 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-500 disabled:opacity-60 dark:border-slate-700 dark:text-slate-300 dark:hover:border-slate-500 min-h-[44px] w-full sm:w-auto"
          >
            {loadingMore ? t('r1tube.player.loading') : t('r1tube.loadMore')}
          </button>
        </div>
      )}
    </div>
  );
}

export default function R1TubePage() {
  const { t } = useI18n();
  return (
    <Suspense fallback={<div className="text-sm text-slate-500">{t('r1tube.player.loading')}</div>}>
      <HomeFeed />
    </Suspense>
  );
}
