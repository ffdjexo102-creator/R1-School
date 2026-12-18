'use client';

// ─── R1Tube library page shell ──────────────────────────────────────────────
// Subscriptions / History / Watch Later / Liked share this layout: a title,
// the same grid as home, an honest empty state (with a real next action), and
// a real cursor — the page number is threaded into the fetch so "load more"
// actually advances rather than re-requesting page 1.

import React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { VideoGrid } from '@/components/r1tube/VideoGrid';
import { useVideoList } from '@/components/r1tube/useVideoList';
import { useI18n } from '@/lib/i18n/provider';
import type { MessageKey } from '@/lib/i18n/provider';
import type { PublicVideo } from '@/lib/r1tube/types';

/** Append a page number to an endpoint that may already carry a query string. */
function withPage(endpoint: string, page: number): string {
  const sep = endpoint.includes('?') ? '&' : '?';
  return `${endpoint}${sep}page=${page}`;
}

export function LibraryPage({
  titleKey,
  endpoint,
  emptyTitleKey,
  emptyBodyKey,
  actionHref,
  actionLabelKey,
  extract,
}: {
  titleKey: MessageKey;
  endpoint: string;
  emptyTitleKey: MessageKey;
  emptyBodyKey: MessageKey;
  actionHref?: string;
  actionLabelKey?: MessageKey;
  extract?: (data: Record<string, unknown>) => PublicVideo[];
}) {
  const { t } = useI18n();
  const { items, loading, loadingMore, error, hasMore, loadMore, reload } = useVideoList(
    (page) => withPage(endpoint, page),
    [endpoint],
    extract
  );

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold tracking-tight text-[var(--color-text-primary)]">{t(titleKey)}</h1>

      <VideoGrid
        videos={items}
        loading={loading}
        error={error}
        onRetry={reload}
        emptyTitleKey={emptyTitleKey}
        emptyBodyKey={emptyBodyKey}
      />

      {!loading && !error && items.length === 0 && actionHref && actionLabelKey && (
        <div className="flex justify-center">
          <Link
            href={actionHref}
            className="rounded-full bg-[var(--color-accent)] px-5 py-2 text-sm font-medium text-[var(--color-on-accent)] transition-colors hover:bg-[var(--color-accent-hover)]"
          >
            {t(actionLabelKey)}
          </Link>
        </div>
      )}

      {!loading && !error && hasMore && (
        <div className="flex justify-center pt-2">
          <Button variant="secondary" onClick={loadMore} disabled={loadingMore}>
            {t('r1tube.loadMore')}
          </Button>
        </div>
      )}
    </div>
  );
}
