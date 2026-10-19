/**
 * Entry gate — decides where `/` should land.
 *
 * It waits for the persisted-session check before deciding, so a returning user
 * goes straight into the app and a new user goes to sign-in, with no flash of
 * the wrong screen.
 */

import React from 'react';
import { Redirect } from 'expo-router';

import { AppText } from '@/design/components/AppText';
import { Screen } from '@/design/components/Screen';
import { Spinner } from '@/design/components/Feedback';
import { useAuth } from '@/lib/auth/AuthProvider';
import { HOME_ROUTE, SIGN_IN_ROUTE } from '@/lib/routing/policy';
import { useI18n } from '@/lib/i18n/provider';

export default function Index() {
  const { isLoading, isAuthenticated } = useAuth();
  const { t } = useI18n();

  if (isLoading) {
    return (
      <Screen center>
        <AppText variant="title" align="center">
          {t('app.name')}
        </AppText>
        <Spinner label={t('state.loading')} />
      </Screen>
    );
  }

  return <Redirect href={isAuthenticated ? HOME_ROUTE : SIGN_IN_ROUTE} />;
}