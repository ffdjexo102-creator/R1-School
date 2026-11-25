/**
 * R1Tube history — what the viewer actually watched, newest first.
 *
 * `/history` returns `{ video, watchedAt, watchSeconds }` rather than bare
 * videos, so `map` keeps the timestamps on the feed entry and `metaFor`
 * replaces the usual view count with "Watched 2 days ago". Order and
 * de-duplication are the server's; the screen never re-sorts.
 */

import React from 'react';

import { useI18n } from '@/lib/i18n/provider';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';

import { LibraryPage } from '@/features/r1tube/components/LibraryPage';
import { getHistory } from '@/features/r1tube/r1tube-api';
import type { HistoryEntry } from '@/features/r1tube/types';
import { useVideoFeed } from '@/features/r1tube/use-video-feed';

export default function R1TubeHistoryScreen() {
  const { t, relativeTime } = useI18n();

  const feed = useVideoFeed<HistoryEntry>(
    (page, signal) => getHistory(page, signal, 24),
    [],
    {
      map: (entry) => ({
        video: entry.video,
        watchedAt: entry.watchedAt,
        watchSeconds: entry.watchSeconds,
      }),
    },
  );

  return (
    <LibraryPage
      feed={feed}
      emptyTitle={t('r1tube.history.empty.title')}
      emptyBody={t('r1tube.history.empty.body')}
      emptyActionLabel={t('r1tube.history.empty.action')}
      onEmptyAction={() => navigatePush(ROUTES.r1tube)}
      metaFor={(entry) =>
        entry.watchedAt
          ? t('r1tube.watch.watched', { time: relativeTime(entry.watchedAt) })
          : undefined
      }
    />
  );
}
