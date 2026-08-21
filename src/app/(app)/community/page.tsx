'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  BookOpen,
  Bookmark,
  FolderKanban,
  HelpCircle,
  Lightbulb,
  Loader2,
  Newspaper,
  PenLine,
  Search as SearchIcon,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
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

const PAGE_SIZE = 10;

const FILTER_ICON: Partial<Record<PostType | 'all', React.ComponentType<{ className?: string }>>> = {
  all: Newspaper,
  question: HelpCircle,
  discussion: Newspaper,
  project: FolderKanban,
  paper: BookOpen,
  tutorial: Lightbulb,
};

function EmptyState({
  icon: Icon,
  title,
  body,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  body: string;
}) {
  return (
    <div className="text-center py-16 space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
      <Icon className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden />
      <p className="text-sm font-bold text-slate-700 dark:text-slate-300">{title}</p>
      <p className="text-xs text-slate-400 max-w-sm mx-auto">{body}</p>
    </div>
  );
}

export default function CommunityPage() {
  const { user } = useAuth();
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
        setError('Could not load the community feed. Check your connection.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [viewerId, filter, subject, query],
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
      setSavedError('Could not load your saved items.');
    } finally {
      setSavedLoading(false);
    }
  }, [viewerId]);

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
      <div className="max-w-4xl mx-auto py-20 text-center space-y-3">
        <Users className="h-10 w-10 text-slate-300 mx-auto" aria-hidden />
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">R1 Academic Community</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Sign in to read discussions, publish scientific papers and follow academic work.
        </p>
        <Link href="/auth/login">
          <Button className="mt-2">Sign in</Button>
        </Link>
      </div>
    );
  }

  const activeFilterMeta = FEED_FILTERS.find((f) => f.value === filter);

  return (
    <div className="max-w-4xl mx-auto space-y-6 md:pb-12">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary dark:text-blue-400 mb-1">
            R1 University
          </p>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Academic Community
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Publish papers, share projects, ask questions and discuss subjects with faculty and students.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 self-start md:self-auto">
          <NotificationBell userId={viewerId} />
          <Link href="/community/new" className="shrink-0">
            <Button size="sm" className="gap-1.5 text-xs font-semibold h-9 px-4">
              <PenLine className="h-3.5 w-3.5" /> Publish
            </Button>
          </Link>
        </div>
      </header>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="feed">Feed</TabsTrigger>
          <TabsTrigger value="saved">Saved</TabsTrigger>
          <TabsTrigger value="people">People</TabsTrigger>
        </TabsList>

        {/* ════════ FEED ════════ */}
        <TabsContent value="feed" className="space-y-5">
          {/* Discovery controls — restrained, single row on desktop */}
          <section aria-label="Feed filters" className="space-y-3">
            <div role="group" aria-label="Filter by contribution type" className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-none">
              {FEED_FILTERS.map((f) => {
                const Icon = FILTER_ICON[f.value];
                return (
                  <button
                    key={f.value}
                    type="button"
                    aria-pressed={filter === f.value}
                    onClick={() => setFilter(f.value)}
                    className={
                      'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ' +
                      (filter === f.value
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400')
                    }
                  >
                    {Icon && <Icon className="h-3 w-3" />}
                    {f.label}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" aria-hidden />
                <Input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search titles, content and keywords…"
                  aria-label="Search the community"
                  className="pl-9 h-10 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
              {(subjects.length > 0 || subject) && (
                <label className="sr-only" htmlFor="subject-filter">
                  Filter by subject
                </label>
              )}
              {(subjects.length > 0 || subject) && (
                <select
                  id="subject-filter"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">All subjects</option>
                  {subjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </section>

          {/* States */}
          {loading ? (
            <div className="flex items-center justify-center py-16 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden /> Loading community…
            </div>
          ) : error ? (
            <EmptyState icon={AlertCircle} title="Something went wrong" body={error} />
          ) : feed.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title={
                query
                  ? `Nothing matches “${query}”`
                  : activeFilterMeta && activeFilterMeta.value !== 'all'
                    ? `No ${activeFilterMeta.label.toLowerCase()} yet`
                    : 'The community is quiet'
              }
              body={
                query || filter !== 'all' || subject
                  ? 'Try different filters or search terms.'
                  : 'Be the first to publish a discussion, question or paper.'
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
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> Loading…
                      </>
                    ) : (
                      'Load more'
                    )}
                  </Button>
                </div>
              )}
            </>
          )}

          {/* Staff note about moderation powers */}
          {(user?.roles?.includes('teacher') || user?.roles?.includes('admin') || user?.roles?.includes('super_admin')) && (
            <p className="text-[11px] text-slate-400 text-right">
              Faculty tools are available on each contribution: pin highlights and hide inappropriate content.
            </p>
          )}
        </TabsContent>

        {/* ════════ SAVED ════════ */}
        <TabsContent value="saved" className="space-y-4">
          {savedLoading ? (
            <div className="flex items-center justify-center py-16 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden /> Loading saved items…
            </div>
          ) : savedError ? (
            <EmptyState icon={AlertCircle} title="Could not load saved items" body={savedError} />
          ) : saved.length === 0 ? (
            <EmptyState
              icon={Bookmark}
              title="No saved posts yet"
              body="Save papers, projects, tutorials and useful discussions with the bookmark button — they will be collected here."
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
