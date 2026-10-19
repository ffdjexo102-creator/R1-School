/**
 * +not-found — the fallback route for an unknown deep link or bad navigation.
 */

import React from 'react';
import { router } from 'expo-router';

import { Screen } from '@/design/components/Screen';
import { StateView } from '@/design/components/StateView';
import { Button } from '@/design/components/Button';
import { useI18n } from '@/lib/i18n/provider';

export default function NotFound() {
  const { t } = useI18n();
  return (
    <Screen center>
      <StateView
        kind="empty"
        title={t('state.notFoundTitle')}
        body={t('state.notFoundBody')}
        action={
          <Button
            label={t('common.back')}
            variant="secondary"
            fullWidth={false}
            onPress={() => router.replace('/')}
          />
        }
      />
    </Screen>
  );
}