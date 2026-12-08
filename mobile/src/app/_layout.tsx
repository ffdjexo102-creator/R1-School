/**
 * Root layout — providers, splash gate and the protected route switcher.
 *
 * Provider order matters and is deliberate:
 *   GestureHandlerRootView → SafeAreaProvider → ThemeProvider → I18nProvider
 *   → NetworkProvider → AuthProvider
 * Theme and i18n come first because every primitive reads them; AuthProvider is
 * innermost because it is the slowest to settle and nothing above it depends on
 * it.
 *
 * Route protection: the `(app)` group is only rendered when a session exists and
 * the `(auth)` group only when one does not, via `Stack.Protected`. The router
 * therefore cannot leave a user on a screen they are not allowed to see — and
 * because both groups are declared, flipping the guard re-routes automatically.
 */

import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';

import { ErrorBoundary } from '@/design/components/ErrorBoundary';
import { ThemeProvider, useTheme } from '@/design/theme';
import { I18nProvider } from '@/lib/i18n/provider';
import { NetworkProvider } from '@/lib/net/network';
import { AuthProvider, useAuth } from '@/lib/auth/AuthProvider';
import { useAuthDeepLink } from '@/lib/auth/use-auth-deep-link';
import { useNotificationDeepLinks } from '@/lib/notifications/local';
import { useR1ptIntentLink } from '@/features/presentations/use-r1pt-intent-link';

SplashScreen.preventAutoHideAsync().catch(() => {
  /* already hidden (fast refresh) */
});

function RootNavigator() {
  const { theme, scheme } = useTheme();
  const { isLoading, isAuthenticated } = useAuth();

  // Consume password-recovery deep links at the root so they work whether the
  // app opens signed-out or signed-in.
  useAuthDeepLink();
  // Route incoming `.r1pt` VIEW intents directly to `/offline-presentation`.
  useR1ptIntentLink();
  // Route Android notification taps to the referenced chat room / post / inbox.
  useNotificationDeepLinks(isAuthenticated);

  // Keep the splash up only until the persisted session has been restored, so a
  // returning user never sees the sign-in screen flash before landing in the app.
  useEffect(() => {
    if (!isLoading) SplashScreen.hideAsync().catch(() => undefined);
  }, [isLoading]);

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.background },
        }}>
        <Stack.Screen name="index" />
        {/* Outside both guards on purpose: OAuth links and offline .r1pt
            playback work in either auth state (ADR-005). */}
        <Stack.Screen name="auth-callback" />
        <Stack.Screen name="offline-presentation" />
        <Stack.Protected guard={isAuthenticated}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!isAuthenticated}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider>
          <I18nProvider>
            <NetworkProvider>
              <AuthProvider>
                <ErrorBoundary>
                  <RootNavigator />
                </ErrorBoundary>
              </AuthProvider>
            </NetworkProvider>
          </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});