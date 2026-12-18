'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Clapperboard,
  HelpCircle,
  Loader2,
  PenLine,
  Search as SearchIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { R1Masthead, R1Section, R1Note, R1Empty, R1Loading, R1Error } from '@/components/r1/R1';
import PostCard from '@/components/community/PostCard';
import PeoplePanel from '@/components/community/PeoplePanel';
import NotificationBell from '@/components/community/NotificationBell';
import { useAuth } from '@/context/AuthContext';
import {
  getAcademicFeed,
  getCommunitySubjects,
  type AcademicPostRow,
} from '@/lib/community/api';
import { FEED_FILTERS, type PostType } from '@/lib/community/types';
import { useI18n, type TranslateFn } from '@/lib/i18n/provider';
import { formatRelative as formatRelativeLocale } from '@/lib/community/format';

const PAGE_SIZE = 10;

function EmptyState({
  title,
  body,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  body: string;
}) {
  return <R1Empty title={title} body={body} />;
}

export default function CommunityPage() {
  const { user } = useAuth();
  const { t, locale, formatNumber } = useI18n();
  const viewerId = user?.id || '';
  const signedIn = !!user;

  const [tab, setTab] = useState('feed');
  const [filter, setFilter] = useState<PostType | 'all'>('all');
  const [subject, setSubject] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');

  const [feed, setFeed] = useState<AcademicPostRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [exhausted, setExhausted] = useState(false);

  const [saved, setSaved] = useState<AcademicPostRow[]>([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedError, setSavedError] = useState('');

  const [subjects, setSubjects] = useState<string[]>([]);

  // Debounce the search box → query.
  useEffect(() => {
    const t = window.setTimeout(() => setQuery(searchInput), 350);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadPage = useCallback(
    async (offset: number) => {
      if (!viewerId) return;
      const append = offset > 0;
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setExhausted(false);
      }
      setError('');
      try {
        const rows = await getAcademicFeed({
          viewerId,
          postType: filter,
          subject: subject || undefined,
          query: query || undefined,
          limit: PAGE_SIZE,
          offset,
        });
        setFeed((prev) => (append ? [...prev, ...rows] : rows));
        if (rows.length < PAGE_SIZE) setExhausted(true);
      } catch {
        setError(t('community.loadError'));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [viewerId, filter, subject, query, t],
  );

  useEffect(() => {
    loadPage(0);
  }, [loadPage]);

  useEffect(() => {
    if (!viewerId || tab !== 'feed') return;
    getCommunitySubjects()
      .then(setSubjects)
      .catch(() => {});
  }, [viewerId, tab]);

  const loadSaved = useCallback(async () => {
    if (!viewerId) return;
    setSavedLoading(true);
    setSavedError('');
    try {
      setSaved(await getAcademicFeed({ viewerId, savedOnly: true, limit: 50 }));
    } catch {
      setSavedError(t('community.savedError'));
    } finally {
      setSavedLoading(false);
    }
  }, [viewerId, t]);

  useEffect(() => {
    if (tab === 'saved') loadSaved();
  }, [tab, loadSaved]);

  const refreshAll = useMemo(
    () => () => {
      loadPage(0);
      if (tab === 'saved') loadSaved();
    },
    [loadPage, loadSaved, tab],
  );

  if (!signedIn) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
        <p className="r1-kicker text-[var(--color-text-secondary)]">{t('app.name')}</p>
        <p className="r1-display mt-3 text-2xl text-[var(--color-text-primary)]">{t('community.signInTitle')}</p>
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[var(--color-text-secondary)]">
          {t('community.signInBody')}
        </p>
        <Link href="/auth/login" className="mt-6 inline-flex">
          <Button>{t('dashboard.signIn')}</Button>
        </Link>
      </div>
    );
  }

  const activeFilterMeta = FEED_FILTERS.find((f) => f.value === filter);

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker={t('community.kicker')}
        title={t('community.title')}
        lede={t('community.lede')}
        action={
          <span className="inline-flex items-center gap-2">
            {/* Integration C — R1 Q / Shorts. Neither exists as a separate
                feature in the codebase, so the controls surface what is
                actually there instead of inventing product: "R1 Q" is the
                community's question feed (the Q&A surface), and "Shorts"
                lands on R1Tube, the video platform. R1 Q stays desktop-only
                per spec; R1Tube is reachable on a phone too — icon-only below
                `sm` so the action row never overflows a 320px masthead. */}
            <span className="hidden items-center gap-2 md:inline-flex">
              <Button
                size="sm"
                variant="outline"
                className="h-9 gap-1.5 px-3 text-xs font-semibold"
                onClick={() => {
                  setTab('feed');
                  setFilter('question');
                }}
              >
                <HelpCircle className="h-3.5 w-3.5" /> {t('community.r1q')}
              </Button>
            </span>
            <Link href="/r1tube" className="shrink-0">
              <Button
                size="sm"
                variant="outline"
                className="h-9 gap-1.5 px-3 text-xs font-semibold"
                aria-label={t('nav.r1tube')}
              >
                <Clapperboard className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{t('community.shorts')}</span>
              </Button>
            </Link>
            <NotificationBell userId={viewerId} />
            <Link href="/community/new" className="shrink-0">
              <Button size="sm" className="h-9 gap-1.5 px-4 text-xs font-semibold">
                <PenLine className="h-3.5 w-3.5" /> {t('community.publish')}
              </Button>
            </Link>
          </span>
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="feed">{t('community.feed')}</TabsTrigger>
          <TabsTrigger value="saved">{t('community.saved')}</TabsTrigger>
          <TabsTrigger value="people">{t('community.people')}</TabsTrigger>
        </TabsList>

        {/* ════════ FEED ════════ */}
        <TabsContent value="feed" className="space-y-5">
          {/* Discovery controls — Lessons "Context" quiet row */}
          <section aria-label={t('community.feedFilters')} className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--color-border)] pt-4">
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">{t('community.context')}</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <Select
                  size="sm"
                  className="min-w-[168px]"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as PostType | 'all')}
                  aria-label={t('community.filterByType')}
                >
                  {FEED_FILTERS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.labelKey ? t(f.labelKey) : f.label}
                    </option>
                  ))}
                </Select>
              </div>
              <span className="text-[11px] tabular-nums text-[var(--color-text-secondary)]">
                {t('community.shown', { count: formatNumber(feed.length) })}
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <SearchIcon className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-secondary)] pointer-events-none" aria-hidden />
                <Input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={t('community.searchPlaceholder')}
                  aria-label={t('community.searchLabel')}
                  className="ps-9 h-10 text-sm"
                />
              </div>
              {(subjects.length > 0 || subject) && (
                <Select
                  id="subject-filter"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  aria-label={t('community.filterBySubject')}
                  className="sm:w-auto sm:min-w-[180px]"
                >
                  <option value="">{t('community.allSubjects')}</option>
                  {subjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          </section>

          {/* States */}
          {loading ? (
            <R1Loading label={t('community.loadingCommunity')} rows={3} />
          ) : error ? (
            <R1Error message={error} onRetry={() => loadPage(0)} />
          ) : feed.length === 0 ? (
            <R1Empty
              title={
                query
                  ? t('community.nothingMatches', { query })
                  : activeFilterMeta && activeFilterMeta.value !== 'all'
                    ? t('community.noTypeYet', {
                        type: (activeFilterMeta.labelKey ? t(activeFilterMeta.labelKey) : activeFilterMeta.label).toLowerCase(),
                      })
                    : t('community.quiet')
              }
              body={
                query || filter !== 'all' || subject
                  ? t('community.tryDifferent')
                  : t('community.beFirst')
              }
            />
          ) : (
            <>
              <div className="space-y-4">
                {feed.map((post) => (
                  <PostCard key={post.id} post={post} viewerId={viewerId} viewerRoles={user?.roles || []} onChanged={refreshAll} />
                ))}
              </div>
              {!exhausted && (
                <div className="flex justify-center pt-2">
                  <Button variant="outline" size="sm" className="text-xs font-semibold" disabled={loadingMore} onClick={() => loadPage(feed.length)}>
                    {loadingMore ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" /> {t('common.loading')}
                      </>
                    ) : (
                      t('community.loadMore')
                    )}
                  </Button>
                </div>
              )}
            </>
          )}

          {/* Staff note about moderation powers */}
          {(user?.roles?.includes('teacher') || user?.roles?.includes('admin') || user?.roles?.includes('super_admin')) && (
            <R1Note className="text-end">
              {t('community.facultyTools')}
            </R1Note>
          )}
        </TabsContent>

        {/* ════════ SAVED ════════ */}
        <TabsContent value="saved" className="space-y-4">
          {savedLoading ? (
            <R1Loading label={t('community.loadingSaved')} rows={3} />
          ) : savedError ? (
            <R1Error message={savedError} onRetry={loadSaved} />
          ) : saved.length === 0 ? (
            <R1Empty
              title={t('community.noSaved')}
              body={t('community.noSavedBody')}
            />
          ) : (
            saved.map((post) => (
              <PostCard key={post.id} post={post} viewerId={viewerId} viewerRoles={user?.roles || []} onChanged={loadSaved} />
            ))
          )}
        </TabsContent>

        {/* ════════ PEOPLE ════════ */}
        <TabsContent value="people">
          <PeoplePanel viewerId={viewerId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
