/**
 * Simulation canvas — runs interactive PhET HTML5 simulations inside a guarded
 * `react-native-webview` with automatic fallback to the official PhET URL or
 * external browser when WebView is unavailable.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { Button, Icon, Screen, Spinner, StateView } from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, spacing } from '@/design/tokens';
import {
  getSimulationById,
  readLabFavorites,
  toggleLabFavorite,
} from '@/features/lab/catalog';
import { useI18n } from '@/lib/i18n/provider';
import { API_ORIGIN } from '@/lib/supabase/env';

const WebViewComponent = (() => {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-webview').WebView as React.ComponentType<Record<string, unknown>>;
  } catch {
    return null;
  }
})();

export default function LabSimulationScreen() {
  const { t, direction } = useI18n();
  const theme = useTheme().theme;
  const { simId } = useLocalSearchParams<{ simId: string }>();
  const id = typeof simId === 'string' ? simId : '';
  const sim = getSimulationById(id);

  const [favorites, setFavorites] = useState<string[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [useFallback, setUseFallback] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void readLabFavorites().then((ids) => {
      if (!cancelled) setFavorites(ids);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const isFavorite = favorites.includes(id);

  const handleToggleFavorite = useCallback(async () => {
    if (!id) return;
    const updated = await toggleLabFavorite(id);
    setFavorites(updated);
  }, [id]);

  if (!sim) {
    return (
      <Screen center>
        <Stack.Screen options={{ title: t('nav.lab') }} />
        <StateView kind="empty" />
      </Screen>
    );
  }

  const primaryUrl = API_ORIGIN ? `${API_ORIGIN}${sim.launchUrl}` : sim.phetUrl;
  const activeUrl = useFallback && sim.phetUrl ? sim.phetUrl : primaryUrl;
  const WebView = WebViewComponent;

  const openExternal = () => {
    if (!activeUrl) return;
    void WebBrowser.openBrowserAsync(activeUrl).catch(() => undefined);
  };

  return (
    <Screen padded={false}>
      <Stack.Screen options={{ title: sim.title }} />

      <View
        style={[
          styles.toolbar,
          { flexDirection: direction.row, borderBottomColor: theme.border, backgroundColor: theme.surface },
        ]}>
        <Pressable
          onPress={() => void handleToggleFavorite()}
          accessibilityRole="button"
          accessibilityLabel={t('lab.filter.saved')}
          accessibilityState={{ selected: isFavorite }}
          style={styles.starButton}>
          <Icon
            name={isFavorite ? 'star' : 'star-outline'}
            size={20}
            color={isFavorite ? theme.accent : theme.textMuted}
          />
        </Pressable>

        <Button
          label={t('lab.reloadSim')}
          icon="refresh-outline"
          variant="secondary"
          fullWidth={false}
          onPress={() => {
            setLoading(true);
            setReloadKey((k) => k + 1);
          }}
        />

        {activeUrl ? (
          <Button
            label={t('lab.openInBrowser')}
            icon="open-outline"
            variant="secondary"
            fullWidth={false}
            onPress={openExternal}
          />
        ) : null}
      </View>

      {!WebView || !activeUrl ? (
        <View style={styles.fallbackWrap}>
          <StateView
            kind="empty"
            title={t('lab.simUnavailable')}
            action={
              activeUrl ? (
                <Button
                  label={t('lab.openInBrowser')}
                  icon="open-outline"
                  fullWidth={false}
                  onPress={openExternal}
                />
              ) : undefined
            }
          />
        </View>
      ) : (
        <View style={styles.stage}>
          <WebView
            key={reloadKey}
            source={{ uri: activeUrl }}
            javaScriptEnabled
            domStorageEnabled
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            onLoadStart={() => setLoading(true)}
            onLoadEnd={() => setLoading(false)}
            onError={() => {
              setLoading(false);
              if (activeUrl !== sim.phetUrl && sim.phetUrl) {
                setUseFallback(true);
                setReloadKey((k) => k + 1);
              }
            }}
            style={styles.webview}
          />
          {loading ? (
            <View style={[styles.loadingOverlay, { backgroundColor: theme.surface }]}>
              <Spinner label={t('state.loading')} />
            </View>
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  starButton: {
    width: hitTarget.min,
    height: hitTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.xl },
  stage: { flex: 1, position: 'relative' },
  webview: { flex: 1, backgroundColor: '#FFFFFF' },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
