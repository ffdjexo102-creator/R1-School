/**
 * R1Tube Watch later — videos the viewer saved from the watch page.
 *
 * Saved is the same server-side collection the watch page toggles, so a
 * video removed there disappears here on the next refresh with no local
 * bookkeeping.
 */

import React from 'react';

import { useI18n } from '@/lib/i18n/provider';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';

import { LibraryPage } from '@/features/r1tube/components/LibraryPage';
import { getSaved } from '@/features/r1tube/r1tube-api';
import type { PublicVideo } from '@/features/r1tube/types';
import { useVideoFeed } from '@/features/r1tube/use-video-feed';

export default function R1TubeLaterScreen() {
  const { t } = useI18n();

  const feed = useVideoFeed<PublicVideo>(
    (page, signal) => getSaved(page, signal, 24),
    [],
    { map: (video) => ({ video }) },
  );

  return (
    <LibraryPage
      feed={feed}
      emptyTitle={t('r1tube.later.empty.title')}
      emptyBody={t('r1tube.later.empty.body')}
      emptyActionLabel={t('r1tube.later.empty.action')}
      onEmptyAction={() => navigatePush(ROUTES.r1tube)}
    />
  );
}
