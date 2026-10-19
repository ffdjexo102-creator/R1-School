/**
 * App stack layout — the authenticated shell.
 *
 * `(tabs)` is the first screen (the five primary destinations); the detail
 * routes are pushed on top of it with a native header, which gives them a back
 * button, a title and platform back gestures for free. Header colours come from
 * the theme so the chrome matches the page in both light and dark.
 */

import React from 'react';
import { Stack } from 'expo-router';

import { useTheme } from '@/design/theme';
import { useI18n } from '@/lib/i18n/provider';
import { fontFamily } from '@/design/tokens';

export default function AppLayout() {
  const theme = useTheme().theme;
  const { t } = useI18n();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: theme.chrome },
        headerTintColor: theme.text,
        headerTitleStyle: { color: theme.text, fontFamily: fontFamily.serif, fontSize: 18 },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: theme.background },
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="courses" options={{ title: t('nav.courses') }} />
      <Stack.Screen name="chat" options={{ title: t('nav.chat') }} />
      <Stack.Screen name="presentations" options={{ title: t('nav.presentations') }} />
      <Stack.Screen name="lab" options={{ title: t('nav.lab') }} />
      <Stack.Screen name="progress" options={{ title: t('nav.progress') }} />
      <Stack.Screen name="plans" options={{ title: t('nav.plans') }} />
      <Stack.Screen name="settings" options={{ title: t('nav.settings') }} />
      <Stack.Screen name="update-password" options={{ title: t('auth.updatePasswordTitle') }} />
    </Stack>
  );
}