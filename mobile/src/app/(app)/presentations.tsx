/**
 * Presentation Studio — reserved for Agent 2.
 */

import React from 'react';

import { Screen } from '@/design/components/Screen';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import { useI18n } from '@/lib/i18n/provider';

export default function PresentationsScreen() {
  const { t } = useI18n();
  return (
    <Screen scroll>
      <FeaturePlaceholder featureId="presentations" body={t('presentations.reserved')} />
    </Screen>
  );
}