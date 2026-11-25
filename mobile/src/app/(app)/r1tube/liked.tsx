/**
 * R1Tube liked — every video the viewer gave a thumbs-up, newest like first.
 */

import React from 'react';

import { useI18n } from '@/lib/i18n/provider';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';

import { LibraryPage } from '@/features/r1tube/components/LibraryPage';
import { getLiked } from '@/features/r1tube/r1tube-api';
import type { PublicVideo } from '@/features/r1tube/types';
import { useVideoFeed } from '@/features/r1tube/use-video-feed';

export default function R1TubeLikedScreen() {
  const { t } = useI18n();

  const feed = useVideoFeed<PublicVideo>(
    (page, signal) => getLiked(page, signal, 24),
    [],
    { map: (video) => ({ video }) },
  );

  return (
    <LibraryPage
      feed={feed}
      emptyTitle={t('r1tube.liked.empty.title')}
      emptyBody={t('r1tube.liked.empty.body')}
      emptyActionLabel={t('r1tube.liked.empty.action')}
      onEmptyAction={() => navigatePush(ROUTES.r1tube)}
    />
  );
}
