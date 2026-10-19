/**
 * Study Assistant tab — honest placeholder.
 *
 * The assistant is served by R1's server routes, which authenticate with the
 * web session cookie and cannot serve a native client yet; the copy says exactly
 * that (see `assistant.unavailableBody`) instead of showing a chat box that
 * would always fail.
 */

import React from 'react';

import { AppHeader } from '@/design/components/AppHeader';
import { Screen } from '@/design/components/Screen';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import { useI18n } from '@/lib/i18n/provider';

export default function AssistantScreen() {
  const { t } = useI18n();
  return (
    <Screen scroll>
      <AppHeader
        title={t('assistant.title')}
        subtitle={t('assistant.subtitle')}
        kicker={t('nav.label')}
      />
      <FeaturePlaceholder featureId="assistant" body={t('assistant.unavailableBody')} />
    </Screen>
  );
}