/**
 * Offline `.r1pt` Presentation Player screen (Android SAF + Hardened WebView).
 * Mounted outside `Stack.Protected` so students can open `.r1pt` files offline
 * without authentication (ADR-005).
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useTheme } from '@/design/theme';
import { AndroidOfflineR1ptPlayer } from '@/features/presentations/components/AndroidOfflineR1ptPlayer';

export default function OfflinePresentationScreen() {
  const { theme } = useTheme();
  const params = useLocalSearchParams<{ uri?: string }>();
  const initialUri = typeof params.uri === 'string' && params.uri.length > 0 ? params.uri : undefined;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <AndroidOfflineR1ptPlayer initialUri={initialUri} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
});
