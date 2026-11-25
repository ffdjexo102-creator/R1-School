/**
 * R1Tube subscriptions — newest videos from every teacher the viewer follows.
 *
 * `GET /subscriptions` is the only list endpoint that also returns
 * `teacherCount`, so the header can say how many channels feed the list
 * without a second request.
 */

import React from 'react';

import { useI18n } from '@/lib/i18n/provider';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';

import { LibraryPage } from '@/features/r1tube/components/LibraryPage';
import { getSubscriptions } from '@/features/r1tube/r1tube-api';
import type { PublicVideo } from '@/features/r1tube/types';
import { useVideoFeed } from '@/features/r1tube/use-video-feed';

export default function R1TubeSubscriptionsScreen() {
  const { t } = useI18n();

  const feed = useVideoFeed<PublicVideo>(
    (page, signal) => getSubscriptions(page, signal, 24),
    [],
    { map: (video) => ({ video }) },
  );

  return (
    <LibraryPage
      feed={feed}
      emptyTitle={t('r1tube.subs.empty.title')}
      emptyBody={t('r1tube.subs.empty.body')}
      emptyActionLabel={t('r1tube.subs.empty.action')}
      onEmptyAction={() => navigatePush(ROUTES.r1tube)}
      endNote={
        typeof feed.teacherCount === 'number'
          ? t('r1tube.subs.teacherCount', { count: feed.teacherCount })
          : undefined
      }
    />
  );
}
