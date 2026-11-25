/**
 * OAuth / recovery landing screen (`/auth-callback`).
 *
 * On the web build `WebBrowser.openAuthSessionAsync` is a popup: it only
 * resolves when the popup itself calls `WebBrowser.maybeCompleteAuthSession()`,
 * which posts the redirect URL back to the window that opened it. Before this
 * route existed the popup landed on the 404 screen, never reported back, and
 * `signInWithGoogle` saw a dismissal and surfaced `auth.networkError`.
 *
 * On native this screen is inert: the Google flow never unloads
 * `openAuthSessionAsync`, and recovery links are consumed by `useAuthDeepLink`
 * before this route can matter. It renders a spinner rather than redirecting so
 * it cannot race that hook's trip to the change-password screen.
 */

import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { Spinner } from '@/design/components/Feedback';
import { Screen } from '@/design/components/Screen';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useI18n } from '@/lib/i18n/provider';
import { navigateReplace } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';

export default function AuthCallbackScreen() {
  const { t } = useI18n();
  const { isLoading, isAuthenticated } = useAuth();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    // Fails harmlessly ("no auth session is currently in progress") when the
    // page is opened directly instead of as the OAuth popup. The result is a
    // one-shot handshake with the opener, not derived state, so reporting it
    // from the effect is deliberate.
    const result = WebBrowser.maybeCompleteAuthSession();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (result.type !== 'success') setFailed(true);
  }, []);

  if (Platform.OS !== 'web') {
    return (
      <Screen center>
        <Spinner label={t('state.loading')} />
      </Screen>
    );
  }

  if (failed && !isLoading && !isAuthenticated) {
    return (
      <Screen center>
        <AppText variant="title" align="center">
          {t('auth.networkError')}
        </AppText>
        <Button label={t('auth.signIn')} onPress={() => navigateReplace(ROUTES.signIn)} />
      </Screen>
    );
  }

  return (
    <Screen center>
      <Spinner label={t('state.loading')} />
    </Screen>
  );
}
