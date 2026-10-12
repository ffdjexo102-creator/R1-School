'use client';

// ─── R1Tube list fetching ───────────────────────────────────────────────────
// One GET-per-endpoint hook for the discovery and library pages: keeps
// loading/error/pagination honest and cancels stale responses when filters
// change mid-flight.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PublicVideo } from '@/lib/r1tube/types';

interface ListState<T> {
  items: T[];
  loading: boolean;
  loadingMore: boolean;
  error: string;
  hasMore: boolean;
  loadMore: () => void;
  reload: () => void;
}

/** Generic list loader for `{ videos: PublicVideo[], hasMore?: boolean }` endpoints. */
export function useVideoList(
  buildUrl: (page: number) => string,
  deps: unknown[],
  extract?: (data: Record<string, unknown>) => PublicVideo[]
): ListState<PublicVideo> {
  const [items, setItems] = useState<PublicVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [nonce, setNonce] = useState(0);
  const requestRef = useRef(0);
  const pageRef = useRef(1);
  const extractRef = useRef(extract);
  extractRef.current = extract;

  useEffect(() => {
    const id = ++requestRef.current;
    pageRef.current = 1;
    setLoading(true);
    setError('');
    const loadPage = async (page: number, append: boolean) => {
      try {
        const res = await fetch(buildUrl(page), { credentials: 'same-origin' });
        if (!res.ok) throw new Error('load_failed');
        const data = await res.json();
        if (requestRef.current !== id) return; // stale response
        const rows = extractRef.current
          ? extractRef.current(data)
          : Array.isArray(data.videos)
            ? data.videos
            : [];
        setItems((prev) => (append ? [...prev, ...rows] : rows));
        setHasMore(rows.length > 0 && data.hasMore === true);
      } catch {
        if (requestRef.current !== id) return;
        setError('generic');
      } finally {
        if (requestRef.current === id) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    };
    void loadPage(1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  const loadMore = useCallback(() => {
    const id = requestRef.current;
    const nextPage = pageRef.current + 1;
    pageRef.current = nextPage;
    setLoadingMore(true);
    void (async () => {
      try {
        const res = await fetch(buildUrl(nextPage), { credentials: 'same-origin' });
        if (!res.ok) throw new Error('load_failed');
        const data = await res.json();
        if (requestRef.current !== id) return;
        const rows = extractRef.current
          ? extractRef.current(data)
          : Array.isArray(data.videos)
            ? (data.videos as PublicVideo[])
            : [];
        setItems((prev) => [...prev, ...rows]);
        setHasMore(rows.length > 0 && data.hasMore === true);
      } catch {
        if (requestRef.current === id) setError('generic');
      } finally {
        if (requestRef.current === id) setLoadingMore(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deps]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  return { items, loading, loadingMore, error, hasMore, loadMore, reload };
}
