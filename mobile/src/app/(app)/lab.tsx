/**
 * Simulation Library — reserved for Agent 2.
 *
 * Circuit Lab, CAD Studio and Construction Lab are separate, heavier canvases
 * that Agent 2 owns; this route reserves the entry point.
 */

import React from 'react';

import { Screen } from '@/design/components/Screen';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import { useI18n } from '@/lib/i18n/provider';

export default function LabScreen() {
  const { t } = useI18n();
  return (
    <Screen scroll>
      <FeaturePlaceholder featureId="lab" body={t('lab.reserved')} />
    </Screen>
  );
}