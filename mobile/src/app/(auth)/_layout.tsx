/**
 * Auth stack layout — no native header; the screens render their own brand
 * mark, and sign-in is the initial route when this group is active.
 */

import React from 'react';
import { Stack } from 'expo-router';

import { useTheme } from '@/design/theme';

export default function AuthLayout() {
  const theme = useTheme().theme;
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.background },
      }}>
      <Stack.Screen name="sign-in" />
      <Stack.Screen name="sign-up" />
      <Stack.Screen name="reset-password" />
    </Stack>
  );
}