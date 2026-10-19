/**
 * Community tab — honest placeholder.
 *
 * Posts, projects and the leaderboard live in Supabase behind RLS and are
 * reachable from native, but the screens are Agent 2's. This route reserves the
 * destination and says so plainly.
 */

import React from 'react';

import { AppHeader } from '@/design/components/AppHeader';
import { Screen } from '@/design/components/Screen';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import { useI18n } from '@/lib/i18n/provider';

export default function CommunityScreen() {
  const { t } = useI18n();
  return (
    <Screen scroll>
      <AppHeader
        title={t('community.title')}
        subtitle={t('community.subtitle')}
        kicker={t('nav.label')}
      />
      <FeaturePlaceholder featureId="community" body={t('community.emptyBody')} />
    </Screen>
  );
}