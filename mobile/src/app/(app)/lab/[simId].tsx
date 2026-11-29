/**
 * Simulation canvas — runs interactive PhET HTML5 simulations inside a
 * touch-hardened `react-native-webview` with native Play/Pause/Reset controls,
 * fullscreen landscape/portrait support, navigation lock, renderer crash
 * recovery, and direct PhET HTML5 fallback.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';

import { AppText, Button, Icon, Screen, Spinner, StateView } from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import {
  getSimulationById,
  getSimulationSources,
  readLabFavorites,
  toggleLabFavorite,
} from '@/features/lab/catalog';
import {
  buildPhetCommandJs,
  isAllowedSimulationRequest,
  parsePhetBridgeMessage,
  PHET_LOAD_TIMEOUT_MS,
  PHET_TOUCH_AND_BRIDGE_INJECTED_JS,
  type PhetCommand,
} from '@/features/lab/phet-webview';
import { useI18n } from '@/lib/i18n/provider';
import { API_ORIGIN } from '@/lib/supabase/env';

interface WebViewHandle {
  injectJavaScript?: (script: string) => void;
  stopLoading?: () => void;
}

const WebViewComponent = (() => {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-webview').WebView as React.ComponentType<Record<string, unknown>>;
  } catch {
    return null;
  }
})();

interface ToolbarIconButtonProps {
  icon: React.ComponentProps<typeof Icon>['name'];
  label: string;
  onPress: () => void;
  color: string;
  backgroundColor?: string;
  disabled?: boolean;
  selected?: boolean;
  testID: string;
}

function ToolbarIconButton({
  icon,
  label,
  onPress,
  color,
  backgroundColor,
  disabled = false,
  selected,
  testID,
}: ToolbarIconButtonProps) {
  return (
    <Pressable
      testID={testID}
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, ...(selected !== undefined ? { selected } : {}) }}
      style={({ pressed }) => [
        styles.iconButton,
        backgroundColor ? { backgroundColor } : null,
        { opacity: disabled ? 0.38 : pressed ? 0.65 : 1 },
      ]}>
      <Icon name={icon} size={20} color={color} />
    </Pressable>
  );
}

export default function LabSimulationScreen() {
  const { t } = useI18n();
  const { simId } = useLocalSearchParams<{ simId: string }>();
  const id = typeof simId === 'string' ? simId : '';
  const sim = getSimulationById(id);

  if (!sim) {
    return (
      <Screen center>
        <Stack.Screen options={{ title: t('nav.lab') }} />
        <StateView kind="empty" />
      </Screen>
    );
  }

  return <LabSimulationStage key={sim.id} sim={sim} />;
}

function LabSimulationStage({ sim }: { sim: NonNullable<ReturnType<typeof getSimulationById>> }) {
  const id = sim.id;
  const { t, direction } = useI18n();
  const theme = useTheme().theme;
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const webViewRef = useRef<WebViewHandle | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [favorites, setFavorites] = useState<string[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [useFallback, setUseFallback] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [bridgeReady, setBridgeReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const clearLoadTimer = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void readLabFavorites().then((ids) => {
      if (!cancelled) setFavorites(ids);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Stop any pending load on unmount
  useEffect(() => {
    const view = webViewRef;
    return () => {
      clearLoadTimer();
      try {
        view.current?.stopLoading?.();
      } catch {
        /* ignore unmount cleanup errors */
      }
    };
  }, [clearLoadTimer]);

  // Hardware back exits fullscreen first before popping navigation
  useEffect(() => {
    if (!isFullscreen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setIsFullscreen(false);
      return true;
    });
    return () => sub.remove();
  }, [isFullscreen]);

  const sources = useMemo(
    () => (sim ? getSimulationSources(sim, API_ORIGIN) : null),
    [sim],
  );
  const primaryUrl = sources?.primaryUrl ?? '';
  const fallbackUrl = sources?.fallbackUrl ?? '';
  const activeUrl = useFallback && fallbackUrl ? fallbackUrl : primaryUrl;
  const browserUrl = activeUrl || sources?.infoUrl || '';

  const triggerFallbackOrError = useCallback(() => {
    clearLoadTimer();
    setBridgeReady(false);
    setLoading(false);
    if (!useFallback && fallbackUrl && fallbackUrl !== primaryUrl) {
      setUseFallback(true);
      setLoadError(false);
      setLoading(true);
      setReloadKey((k) => k + 1);
      return;
    }
    setLoadError(true);
  }, [clearLoadTimer, fallbackUrl, primaryUrl, useFallback]);

  // Guard against silent blank loads when WebView hangs without onError
  useEffect(() => {
    clearLoadTimer();
    if (!loading || !WebViewComponent || !activeUrl || loadError) return;
    timeoutRef.current = setTimeout(() => {
      if (!useFallback && fallbackUrl && fallbackUrl !== primaryUrl) {
        triggerFallbackOrError();
      } else {
        setLoading(false);
      }
    }, PHET_LOAD_TIMEOUT_MS);
    return clearLoadTimer;
  }, [loading, activeUrl, loadError, useFallback, fallbackUrl, primaryUrl, clearLoadTimer, triggerFallbackOrError]);

  const isFavorite = favorites.includes(id);

  const handleToggleFavorite = useCallback(async () => {
    if (!id) return;
    const updated = await toggleLabFavorite(id);
    setFavorites(updated);
  }, [id]);

  const sendCommand = useCallback((cmd: PhetCommand) => {
    if (!bridgeReady) return;
    webViewRef.current?.injectJavaScript?.(buildPhetCommandJs(cmd));
    if (cmd === 'play') setIsPlaying(true);
    else if (cmd === 'pause') setIsPlaying(false);
    else if (cmd === 'toggle') setIsPlaying((p) => !p);
    else if (cmd === 'reset') setIsPlaying(true);
  }, [bridgeReady]);

  const handleReload = useCallback(() => {
    clearLoadTimer();
    setLoadError(false);
    setBridgeReady(false);
    setIsPlaying(true);
    setLoading(true);
    setReloadKey((k) => k + 1);
  }, [clearLoadTimer]);

  const openExternal = useCallback(() => {
    if (!browserUrl) return;
    void WebBrowser.openBrowserAsync(browserUrl).catch(() => undefined);
  }, [browserUrl]);

  const handleMessage = useCallback(
    (event: { nativeEvent?: { data?: string } }) => {
      const data = event?.nativeEvent?.data;
      if (typeof data !== 'string') return;
      const msg = parsePhetBridgeMessage(data);
      if (!msg) return;
      if (msg.type === 'phet-ready') {
        clearLoadTimer();
        setLoading(false);
        setLoadError(false);
        setBridgeReady(true);
        setIsPlaying(msg.playing);
      } else if (msg.type === 'phet-playing') {
        setIsPlaying(msg.playing);
      } else if (msg.type === 'phet-timeout') {
        clearLoadTimer();
        if (!useFallback && fallbackUrl && fallbackUrl !== primaryUrl) {
          triggerFallbackOrError();
        } else {
          setLoading(false);
        }
      }
    },
    [clearLoadTimer, fallbackUrl, primaryUrl, triggerFallbackOrError, useFallback],
  );

  const handleShouldStartLoad = useCallback(
    (request: { url?: string; navigationType?: string }) => {
      const reqUrl = request?.url ?? '';
      if (isAllowedSimulationRequest(reqUrl, activeUrl)) {
        return true;
      }
      if (/^https?:\/\//i.test(reqUrl) && request?.navigationType === 'click') {
        void WebBrowser.openBrowserAsync(reqUrl).catch(() => undefined);
      }
      return false;
    },
    [activeUrl],
  );

  const WebView = WebViewComponent;

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: theme.background }]}
      edges={isFullscreen ? ['top', 'bottom', 'left', 'right'] : ['bottom', 'left', 'right']}>
      <StatusBar hidden={isFullscreen} />
      <Stack.Screen options={{ title: sim.title, headerShown: !isFullscreen }} />

      {!isFullscreen ? (
        <View
          style={[
            styles.toolbar,
            isLandscape ? styles.toolbarCompact : null,
            {
              flexDirection: direction.row,
              borderBottomColor: theme.border,
              backgroundColor: theme.surface,
            },
          ]}>
          <View style={[styles.toolbarGroup, { flexDirection: direction.row }]}>
            <ToolbarIconButton
              testID="lab-play-pause"
              icon={isPlaying ? 'pause-circle-outline' : 'play-circle-outline'}
              label={isPlaying ? t('lab.pause') : t('lab.play')}
              disabled={!bridgeReady || loadError}
              color={theme.accent}
              backgroundColor={theme.accentSoft}
              onPress={() => sendCommand('toggle')}
            />
            <ToolbarIconButton
              testID="lab-reset"
              icon="play-skip-back-outline"
              label={t('lab.reset')}
              disabled={!bridgeReady || loadError}
              color={theme.text}
              onPress={() => sendCommand('reset')}
            />
            <ToolbarIconButton
              testID="lab-reload"
              icon="refresh-outline"
              label={t('lab.reloadSim')}
              color={theme.text}
              onPress={handleReload}
            />
          </View>

          <View style={[styles.toolbarGroup, { flexDirection: direction.row }]}>
            <ToolbarIconButton
              testID="lab-favorite"
              icon={isFavorite ? 'star' : 'star-outline'}
              label={t('lab.filter.saved')}
              selected={isFavorite}
              color={isFavorite ? theme.accent : theme.textMuted}
              onPress={() => void handleToggleFavorite()}
            />
            <ToolbarIconButton
              testID="lab-fullscreen"
              icon="expand-outline"
              label={t('lab.fullscreen')}
              color={theme.text}
              onPress={() => setIsFullscreen(true)}
            />
            {browserUrl ? (
              <ToolbarIconButton
                testID="lab-open-browser"
                icon="open-outline"
                label={t('lab.openInBrowser')}
                color={theme.textMuted}
                onPress={openExternal}
              />
            ) : null}
          </View>
        </View>
      ) : null}

      {!isFullscreen && useFallback && !loadError ? (
        <View
          testID="lab-fallback-banner"
          style={[styles.noticeBanner, { backgroundColor: theme.surfaceSunken, borderBottomColor: theme.border }]}>
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {t('lab.usingFallback')}
          </AppText>
        </View>
      ) : null}

      {!WebView || !activeUrl ? (
        <View style={styles.fallbackWrap}>
          <StateView
            kind="empty"
            title={t('lab.simUnavailable')}
            action={
              browserUrl ? (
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
      ) : loadError ? (
        <View style={styles.fallbackWrap}>
          <StateView
            kind="error"
            title={t('lab.loadFailed')}
            onRetry={() => {
              setUseFallback(false);
              handleReload();
            }}
            action={
              browserUrl ? (
                <Button
                  label={t('lab.openInBrowser')}
                  icon="open-outline"
                  variant="secondary"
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
            ref={webViewRef}
            testID="lab-webview"
            key={`${id}-${useFallback ? 'fallback' : 'primary'}-${reloadKey}`}
            source={{ uri: activeUrl }}
            originWhitelist={['https://*', 'http://*', 'data:*', 'blob:*', 'about:*']}
            javaScriptEnabled
            domStorageEnabled
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo
            cacheEnabled
            mixedContentMode="compatibility"
            setBuiltInZoomControls={false}
            setDisplayZoomControls={false}
            scalesPageToFit={false}
            bounces={false}
            overScrollMode="never"
            scrollEnabled={false}
            nestedScrollEnabled={false}
            injectedJavaScript={PHET_TOUCH_AND_BRIDGE_INJECTED_JS}
            onMessage={handleMessage}
            onShouldStartLoadWithRequest={handleShouldStartLoad}
            onLoadStart={() => {
              setLoading(true);
              setLoadError(false);
              setBridgeReady(false);
            }}
            onLoadEnd={() => {
              clearLoadTimer();
              setLoading(false);
            }}
            onError={triggerFallbackOrError}
            onHttpError={(event: { nativeEvent?: { statusCode?: number } }) => {
              const code = event?.nativeEvent?.statusCode ?? 0;
              if (code >= 400) triggerFallbackOrError();
            }}
            onRenderProcessGone={() => {
              setBridgeReady(false);
              setLoading(false);
              setLoadError(true);
            }}
            style={styles.webview}
          />

          {isFullscreen ? (
            <Pressable
              testID="lab-exit-fullscreen"
              onPress={() => setIsFullscreen(false)}
              accessibilityRole="button"
              accessibilityLabel={t('lab.exitFullscreen')}
              style={({ pressed }) => [
                styles.fullscreenExitButton,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.borderStrong,
                  opacity: pressed ? 0.75 : 0.94,
                },
              ]}>
              <Icon name="contract-outline" size={20} color={theme.text} />
            </Pressable>
          ) : null}

          {loading ? (
            <View
              pointerEvents="none"
              testID="lab-loading-overlay"
              style={[styles.loadingOverlay, { backgroundColor: theme.surface }]}>
              <Spinner label={t('state.loading')} />
            </View>
          ) : null}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  toolbar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  toolbarCompact: {
    paddingVertical: spacing.xxs,
  },
  toolbarGroup: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  iconButton: {
    width: hitTarget.min,
    height: hitTarget.min,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeBanner: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  fallbackWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.xl },
  stage: { flex: 1, position: 'relative' },
  webview: { flex: 1, backgroundColor: '#FFFFFF' },
  fullscreenExitButton: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: hitTarget.min,
    height: hitTarget.min,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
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
