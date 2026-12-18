/**
 * R1 Presentation Studio 4.0 — Android Hardened Offline `.r1pt` Player
 *
 * Opens `.r1pt` packages through Android SAF (`importR1ptViaSaf` / incoming
 * `content://` VIEW intents), validates ZIP structure & SHA-256 digests in pure TS,
 * distinguishes Verified Publisher vs Unsigned Local vs Untrusted Signatures,
 * exports copies via Android SAF (`exportR1ptViaSaf`), and renders slides
 * inside an isolated, zero-network WebView (`originWhitelist={['about:blank', 'data:*']}`,
 * `allowFileAccess={false}`, CSP `connect-src 'none'`).
 */

import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import r1ptFileIcon from '../../../../assets/images/r1pt-file-icon.png';
import { AppText, Button, Card, StateView } from '@/design/components';
import { useTheme } from '@/design/theme';
import { spacing } from '@/design/tokens';
import {
  buildAndroidOfflineR1ptHtml,
  extractAndVerifyR1ptMobile,
  type MobileExtractedR1ptPackage,
  type MobileTrustKey,
} from '../r1pt-mobile-package';
import { exportR1ptViaSaf, importR1ptViaSaf, readR1ptFromContentUri } from '../r1pt-saf';

interface WebViewInjectHandle {
  injectJavaScript?: (script: string) => void;
}

function loadWebViewComponent(): React.ComponentType<Record<string, unknown>> | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-webview').WebView as React.ComponentType<Record<string, unknown>>;
  } catch {
    return null;
  }
}

export function isOfflineMobileNavigationAllowed(url: string): boolean {
  return url === 'about:blank' || url.startsWith('data:');
}

export interface AndroidOfflineR1ptPlayerProps {
  initialBytes?: Uint8Array;
  initialFileName?: string;
  initialUri?: string;
  trustedKeys?: readonly MobileTrustKey[];
  initialReducedMotion?: boolean;
}

const SPEED_PRESETS = [0.5, 1, 1.5, 2] as const;

export function AndroidOfflineR1ptPlayer({
  initialBytes,
  initialFileName,
  initialUri,
  trustedKeys,
  initialReducedMotion = false,
}: AndroidOfflineR1ptPlayerProps) {
  const { theme } = useTheme();
  const safeInsets = useContext(SafeAreaInsetsContext) ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const webViewRef = useRef<WebViewInjectHandle | null>(null);
  const WebViewComp = useMemo(() => loadWebViewComponent(), []);

  const [rawBytes, setRawBytes] = useState<Uint8Array | null>(() => initialBytes ?? null);
  const [fileName, setFileName] = useState<string | null>(() =>
    initialBytes ? initialFileName ?? 'presentation.r1pt' : null,
  );
  const [pkg, setPkg] = useState<MobileExtractedR1ptPackage | null>(null);
  const [errorInfo, setErrorInfo] = useState<{ code: string; error: string } | null>(null);
  const [acknowledgedUntrusted, setAcknowledgedUntrusted] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [slideIndex, setSlideIndex] = useState(0);
  const [fragmentStep, setFragmentStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rateIndex, setRateIndex] = useState(1); // 1x default
  const [reducedMotion, setReducedMotion] = useState(initialReducedMotion);
  const [metaExpanded, setMetaExpanded] = useState(false);

  const slideCount = pkg?.presentation.slides.filter((s) => !s.hidden).length ?? 0;

  useEffect(() => {
    if (initialBytes) {
      setRawBytes(initialBytes);
      setFileName(initialFileName ?? 'presentation.r1pt');
      setAcknowledgedUntrusted(false);
      setErrorInfo(null);
    }
  }, [initialBytes, initialFileName]);

  useEffect(() => {
    if (!initialUri || initialBytes) return;
    let alive = true;
    void readR1ptFromContentUri(initialUri).then((res) => {
      if (!alive) return;
      if (!res.ok) {
        setErrorInfo({ code: res.code, error: res.error });
        return;
      }
      setRawBytes(res.bytes);
      setFileName(res.fileName);
      setAcknowledgedUntrusted(false);
      setErrorInfo(null);
    });
    return () => {
      alive = false;
    };
  }, [initialUri, initialBytes]);

  useEffect(() => {
    if (!rawBytes) {
      setPkg(null);
      return;
    }
    let cancelled = false;
    void extractAndVerifyR1ptMobile(rawBytes, { trustedKeys }).then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        setPkg(null);
        setErrorInfo({ code: res.code, error: res.error });
        return;
      }
      setPkg(res);
      setErrorInfo(null);
      setSlideIndex(0);
      setFragmentStep(0);
      setPlaying(false);
    });
    return () => {
      cancelled = true;
    };
  }, [rawBytes, trustedKeys]);

  const htmlDocument = useMemo(() => {
    if (!pkg) return null;
    if (pkg.trustState === 'untrusted-signature' && !acknowledgedUntrusted) return null;
    return buildAndroidOfflineR1ptHtml(pkg, { initialReducedMotion });
  }, [pkg, acknowledgedUntrusted, initialReducedMotion]);

  const sendPlayerCmd = useCallback((jsExpr: string) => {
    webViewRef.current?.injectJavaScript?.(`try { ${jsExpr} } catch (e) {} true;`);
  }, []);

  const handleOpenSaf = async () => {
    setStatusMessage(null);
    const res = await importR1ptViaSaf();
    if (!res.ok) {
      if (!res.canceled) {
        setErrorInfo({ code: res.code, error: res.error });
      }
      return;
    }
    setRawBytes(res.bytes);
    setFileName(res.fileName);
    setAcknowledgedUntrusted(false);
    setErrorInfo(null);
  };

  const handleExportSaf = async () => {
    if (!rawBytes) return;
    const targetName = fileName ?? `${pkg?.presentation.title || 'presentation'}.r1pt`;
    const res = await exportR1ptViaSaf(targetName, rawBytes);
    if (res.ok) {
      setStatusMessage(`Saved ${res.fileName} (${res.byteLength} bytes)`);
    } else if (!res.canceled) {
      setStatusMessage(`Export failed (${res.code}): ${res.error}`);
    }
  };

  const handleWebViewMessage = (event: { nativeEvent?: { data?: string } }) => {
    try {
      const data = JSON.parse(event?.nativeEvent?.data ?? '{}') as {
        type?: string;
        slideIndex?: number;
        fragmentStep?: number;
        playing?: boolean;
      };
      if (data.type === 'player:state') {
        if (typeof data.slideIndex === 'number') setSlideIndex(data.slideIndex);
        if (typeof data.fragmentStep === 'number') setFragmentStep(data.fragmentStep);
        if (typeof data.playing === 'boolean') setPlaying(data.playing);
      }
    } catch {
      // ignore malformed messages
    }
  };

  const cycleRate = () => {
    const nextIdx = (rateIndex + 1) % SPEED_PRESETS.length;
    setRateIndex(nextIdx);
    sendPlayerCmd(`window.__r1Player && window.__r1Player.setRate(${SPEED_PRESETS[nextIdx]});`);
  };

  const toggleReducedMotion = () => {
    const next = !reducedMotion;
    setReducedMotion(next);
    sendPlayerCmd(`window.__r1Player && window.__r1Player.setReducedMotion(${next ? 'true' : 'false'});`);
  };

  const trustLabel =
    pkg?.authenticity.status === 'verified-publisher'
      ? `Verified Publisher: ${pkg.authenticity.label}`
      : pkg?.authenticity.status === 'unsigned'
        ? 'Unsigned Local Package'
        : pkg
          ? `Untrusted Signature (${pkg.authenticity.status})`
          : '';

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.background,
          paddingBottom: Math.max(spacing.md, safeInsets.bottom + spacing.xs),
        },
      ]}
      testID="r1pt-android-player">
      {/* Action Header */}
      <View style={styles.toolbar}>
        <Image source={r1ptFileIcon} style={styles.headerIcon} accessibilityLabel="R1PT file icon" />
        <Button
          label="Open .r1pt"
          icon="folder-open-outline"
          fullWidth={false}
          onPress={() => void handleOpenSaf()}
          testID="r1pt-android-open-btn"
        />
        {rawBytes ? (
          <Button
            label="Save .r1pt"
            variant="secondary"
            icon="download-outline"
            fullWidth={false}
            onPress={() => void handleExportSaf()}
            testID="r1pt-android-export-btn"
          />
        ) : null}
        {fileName ? (
          <AppText variant="caption" tone="muted" numberOfLines={1} style={styles.fileBadge}>
            {fileName}
          </AppText>
        ) : null}
      </View>

      {statusMessage ? (
        <AppText variant="caption" tone="muted" testID="r1pt-android-status">
          {statusMessage}
        </AppText>
      ) : null}

      {errorInfo ? (
        <Card style={styles.errorCard} testID="r1pt-android-error-banner">
          <AppText variant="subheading">Package Rejected ({errorInfo.code})</AppText>
          <AppText variant="small" tone="muted">
            {errorInfo.error}
          </AppText>
        </Card>
      ) : null}

      {!pkg && !errorInfo ? (
        <Card style={styles.emptyCard} testID="r1pt-android-empty">
          <View style={styles.emptyIconWrap}>
            <Image source={r1ptFileIcon} style={styles.emptyIcon} accessibilityLabel="R1PT presentation emblem" />
          </View>
          <StateView
            kind="empty"
            title="Offline .r1pt Presentation Player"
            body="Select a .r1pt package via Android file picker (SAF) to verify SHA-256 digests and view slides offline without login."
          />
        </Card>
      ) : null}

      {pkg ? (
        <Card style={styles.metaCard}>
          <View style={styles.metaHeader}>
            <View style={styles.metaTextWrap}>
              <AppText variant="small" numberOfLines={metaExpanded ? 2 : 1} testID="r1pt-android-trust-badge">
                {trustLabel}
              </AppText>
              <AppText variant="caption" tone="muted" numberOfLines={metaExpanded ? 3 : 1} testID="r1pt-android-integrity-badge">
                SHA-256 Verified · {pkg.filesVerified} files · {pkg.presentation.stage.width}×
                {pkg.presentation.stage.height} · {pkg.fontDataUrls.length} fonts
              </AppText>
            </View>
            <Button
              label={metaExpanded ? 'Less' : 'Details'}
              variant="ghost"
              fullWidth={false}
              onPress={() => setMetaExpanded((v) => !v)}
            />
          </View>
          {metaExpanded ? (
            <AppText variant="caption" tone="faint" numberOfLines={2}>
              Digest: {pkg.manifestSha256.slice(0, 24)}… · Offline sandbox CSP active
            </AppText>
          ) : null}
        </Card>
      ) : null}

      {pkg && pkg.trustState === 'untrusted-signature' && !acknowledgedUntrusted ? (
        <Card style={styles.warningCard} testID="r1pt-android-untrusted-gate">
          <AppText variant="subheading">Signature Could Not Be Verified</AppText>
          <AppText variant="small" tone="muted">
            {pkg.authenticity.status !== 'verified-publisher' ? pkg.authenticity.reason : ''}
          </AppText>
          <Button
            label="View in Offline Sandbox Anyway"
            onPress={() => setAcknowledgedUntrusted(true)}
            testID="r1pt-android-ack-untrusted"
          />
        </Card>
      ) : null}

      {/* Hardened Zero-Network Offline WebView Stage */}
      {pkg && htmlDocument ? (
        <>
          <View style={[styles.stageBox, { backgroundColor: theme.background }]}>
            {WebViewComp ? (
              <WebViewComp
                ref={webViewRef}
                testID="r1pt-android-webview"
                source={{ html: htmlDocument }}
                originWhitelist={['about:blank', 'data:*']}
                javaScriptEnabled={true}
                allowFileAccess={false}
                allowFileAccessFromFileURLs={false}
                allowUniversalAccessFromFileURLs={false}
                domStorageEnabled={false}
                mixedContentMode="never"
                setSupportMultipleWindows={false}
                javaScriptCanOpenWindowsAutomatically={false}
                onShouldStartLoadWithRequest={(req: { url?: string }) =>
                  isOfflineMobileNavigationAllowed(req?.url ?? '')
                }
                onMessage={handleWebViewMessage}
                style={styles.webview}
              />
            ) : (
              <View style={styles.webFallback} testID="r1pt-android-webview-fallback">
                <AppText variant="subheading">{pkg.presentation.title}</AppText>
                <AppText variant="caption" tone="muted">
                  Native WebView unavailable in this runtime ({pkg.presentation.stage.width}×
                  {pkg.presentation.stage.height})
                </AppText>
              </View>
            )}
          </View>

          {/* Native Playback Controls */}
          <View style={styles.controlsWrap} testID="r1pt-android-controls">
            <View style={styles.transportRow}>
              <Button
                label="Prev"
                variant="ghost"
                fullWidth={false}
                onPress={() => sendPlayerCmd('window.__r1Player && window.__r1Player.prevSlide();')}
                testID="r1pt-android-prev-slide"
              />
              <Button
                label="Step -"
                variant="ghost"
                fullWidth={false}
                onPress={() => sendPlayerCmd('window.__r1Player && window.__r1Player.prevFragment();')}
                testID="r1pt-android-prev-frag"
              />
              <Button
                label={playing ? 'Pause' : 'Play'}
                fullWidth={false}
                onPress={() =>
                  sendPlayerCmd(
                    playing
                      ? 'window.__r1Player && window.__r1Player.pause();'
                      : 'window.__r1Player && window.__r1Player.play();',
                  )
                }
                testID="r1pt-android-play-pause"
              />
              <Button
                label="Step +"
                variant="ghost"
                fullWidth={false}
                onPress={() => sendPlayerCmd('window.__r1Player && window.__r1Player.nextFragment();')}
                testID="r1pt-android-next-frag"
              />
              <Button
                label="Next"
                variant="ghost"
                fullWidth={false}
                onPress={() => sendPlayerCmd('window.__r1Player && window.__r1Player.nextSlide();')}
                testID="r1pt-android-next-slide"
              />
            </View>
            <View style={styles.utilityRow}>
              <AppText variant="caption" tone="muted" testID="r1pt-android-counter">
                {slideIndex + 1}/{Math.max(1, slideCount)} · Frag {fragmentStep}
              </AppText>
              <View style={styles.utilityChips}>
                <Button
                  label={`${SPEED_PRESETS[rateIndex]}x`}
                  variant="secondary"
                  fullWidth={false}
                  onPress={cycleRate}
                  testID="r1pt-android-rate-btn"
                />
                <Button
                  label={reducedMotion ? 'Motion: Off' : 'Motion: On'}
                  variant="secondary"
                  fullWidth={false}
                  onPress={toggleReducedMotion}
                  testID="r1pt-android-reduced-motion-btn"
                />
              </View>
            </View>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.xs },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  headerIcon: { width: 28, height: 28, resizeMode: 'contain' },
  emptyIconWrap: { alignItems: 'center', paddingTop: spacing.xs },
  emptyIcon: { width: 56, height: 56, resizeMode: 'contain' },
  fileBadge: { flexShrink: 1, minWidth: 80 },
  metaCard: { padding: spacing.xs, paddingHorizontal: spacing.sm, gap: 4 },
  metaHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs },
  metaTextWrap: { flex: 1, minWidth: 0, gap: 2 },
  errorCard: { padding: spacing.md, gap: spacing.xs },
  warningCard: { padding: spacing.md, gap: spacing.sm },
  emptyCard: { padding: spacing.md },
  stageBox: {
    flex: 1,
    minHeight: 220,
    borderRadius: 12,
    overflow: 'hidden',
  },
  webview: { flex: 1, opacity: 0.99 },
  webFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.md, gap: 4 },
  controlsWrap: {
    gap: spacing.xs,
    paddingTop: spacing.xxs,
  },
  transportRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xxs,
  },
  utilityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  utilityChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
});
