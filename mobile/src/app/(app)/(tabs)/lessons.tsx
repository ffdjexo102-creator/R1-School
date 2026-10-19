/**
 * Lessons tab — honest placeholder.
 *
 * The generated-lessons feature is Agent 2's to build. Until it is wired, this
 * screen names itself, states that it is not built yet and points back to the
 * dashboard — rather than rendering an empty list that looks like a bug.
 */

import React from 'react';

import { AppHeader } from '@/design/components/AppHeader';
import { Screen } from '@/design/components/Screen';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import { useI18n } from '@/lib/i18n/provider';

export default function LessonsScreen() {
  const { t } = useI18n();
  return (
    <Screen scroll>
      <AppHeader title={t('lessons.title')} subtitle={t('lessons.subtitle')} kicker={t('nav.label')} />
      <FeaturePlaceholder featureId="lessons" body={t('lessons.emptyBody')} />
    </Screen>
  );
}