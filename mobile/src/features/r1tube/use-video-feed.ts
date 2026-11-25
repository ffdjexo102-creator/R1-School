/**
 * useVideoFeed — pagination for every R1Tube list.
 *
 * The R1Tube endpoints share one cursor shape (`page` + `hasMore`), so one hook
 * covers discovery, subscriptions, history, liked and Watch Later. It keeps the
 * same error contract as `useAsyncData` (AppError, offline-aware) and never
 * renders a "load more" that re-requests page 1.
 *
 * The hook is generic over the raw row because history returns
 * `{ video, watchedAt, watchSeconds }` rather than a bare video; each screen
 * supplies a `map` that produces the uniform feed entry.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { AppError } from '@/lib/api/errors';
import { toAppError } from '@/lib/hooks/useAsyncData';
import { useNetwork } from '@/lib/net/network';

import type { Page, PublicVideo } from './types';

export interface VideoFeedEntry {
  video: PublicVideo;
  /** Present only for history entries. */
  watchedAt?: string;
  watchSeconds?: number;
}

export interface VideoFeedState {
  items: VideoFeedEntry[];
  loading: boolean;
  loadingMore: boolean;
  refreshing: boolean;
  error: AppError | null;
  hasMore: boolean;
  teacherCount?: number;
  reload: () => void;
  loadMore: () => void;
}

export interface VideoFeedOptions<T> {
  enabled?: boolean;
  /** Convert one API row into the uniform feed entry. */
  map: (row: T) => VideoFeedEntry;
}

export function useVideoFeed<T>(
  fetchPage: (page: number, signal: AbortSignal) => Promise<Page<T>>,
  deps: readonly unknown[],
  options: VideoFeedOptions<T>,
): VideoFeedState {
  const { enabled = true, map } = options;
  const { isOnline } = useNetwork();

  const [items, setItems] = useState<VideoFeedEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [teacherCount, setTeacherCount] = useState<number | undefined>();
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const runId = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const onlineRef = useRef(isOnline);
  const fetchRef = useRef(fetchPage);
  const mapRef = useRef(map);
  const pageRef = useRef(1);

  useEffect(() => {
    onlineRef.current = isOnline;
  }, [isOnline]);

  // Latest closures without restarting the effect that owns the first load.
  // Declared before the load effect so it has already run by the time a new
  // dependency set triggers the next request.
  useEffect(() => {
    fetchRef.current = fetchPage;
    mapRef.current = map;
  });

  const run = useCallback(
    async (mode: 'initial' | 'refresh' | 'more', targetPage: number) => {
      const id = ++runId.current;
      controller.current?.abort();
      const own = new AbortController();
      controller.current = own;

      if (mode === 'more') setLoadingMore(true);
      else if (mode === 'refresh') setRefreshing(true);
      else {
        // A new filter set replaces the list rather than appending to it.
        setItems([]);
        setHasMore(false);
        setLoading(true);
      }
      setError(null);

      try {
        const result = await fetchRef.current(targetPage, own.signal);
        if (runId.current !== id) return;

        const next = result.items.map(mapRef.current);
        if (mode === 'more') {
          setItems((prev) => {
            const seen = new Set(prev.map((entry) => entry.video.id));
            return [...prev, ...next.filter((entry) => !seen.has(entry.video.id))];
          });
        } else {
          setItems(next);
        }
        pageRef.current = result.page;
        setHasMore(result.hasMore);
        setTeacherCount(result.teacherCount);
      } catch (thrown) {
        if (runId.current !== id) return;
        setError(toAppError(thrown, !onlineRef.current));
      } finally {
        if (runId.current === id) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!enabled) return;
    pageRef.current = 1;
    // Starting the request is what moves the feed into its loading state;
    // there is no external system to subscribe to for a one-shot read.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void run('initial', 1);
    return () => controller.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);

  const reload = useCallback(() => {
    // A refresh replaces the list but keeps the reader's position semantics:
    // the first page is the canonical head of the feed.
    pageRef.current = 1;
    void run('refresh', 1);
  }, [run]);

  const loadMore = useCallback(() => {
    if (loading || loadingMore || refreshing || !hasMore) return;
    void run('more', pageRef.current + 1);
  }, [hasMore, loading, loadingMore, refreshing, run]);

  return {
    items,
    loading: enabled && loading,
    loadingMore,
    refreshing,
    error,
    hasMore,
    teacherCount,
    reload,
    loadMore,
  };
}
