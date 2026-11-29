/**
 * Slide rendering — the preview canvas and the full-screen presentation.
 *
 * Slides are arbitrary HTML/CSS/JS (or canonical v3 element lists), so a phone
 * renders them inside a WebView. Three deliberate decisions:
 *
 *  1. **No static import.** `react-native-webview` ships native code. It is in
 *     Expo Go and in any `expo run:*` / EAS build, but not on web — and a hard
 *     import would take the whole Studio down on a platform where it cannot
 *     work. The require is therefore guarded, and a missing module degrades to
 *     an explicit "preview needs a development build" state rather than a
 *     crash.
 *  2. **Taps fall through safely.** On Android Fabric/libhwui, setting
 *     `pointerEvents="none"` directly on RNCWebView inside a ScrollView +
 *     `overflow: 'hidden'` + transparent background can trigger native
 *     RenderThread/touch dispatch failures. Instead, we keep the WebView
 *     background opaque, use software layer rendering inside scroll previews on
 *     Android, and catch touches with an overlay View above the WebView.
 *  3. **Guards & recovery.** An oversized slide is refused gracefully, source is
 *     escaped on entry, synchronous build failures are caught, and Android
 *     WebView renderer crashes (`onRenderProcessGone`, `onError`) surface an
 *     inline retry state instead of dropping to the Android home screen.
 */

import React, { useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { StateView } from '@/design/components/StateView';
import { useTheme } from '@/design/theme';
import { hitTarget, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import { API_ORIGIN } from '@/lib/supabase/env';

import type { DeckTheme, PresentationElement, Slide } from '../deck-api';
import { buildSlideDocument, resolveSlideBackground, slidePayloadSizeReport } from '../slide-document';

const WebViewComponent = (() => {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-webview').WebView as React.ComponentType<Record<string, unknown>>;
  } catch {
    return null;
  }
})();

export function isSlidePreviewAvailable(): boolean {
  return WebViewComponent !== null;
}

/**
 * Scale fixed 1280x720 authored slide stages cleanly into the mobile WebView
 * viewport without touching `buildSlideDocument()` output.
 */
const STAGE_SCALE_SCRIPT = `
(function() {
  try {
    var scaleStage = function() {
      var vw = window.innerWidth || document.documentElement.clientWidth || 0;
      var vh = window.innerHeight || document.documentElement.clientHeight || 0;
      if (!vw || !vh) return;
      var stages = document.querySelectorAll('[data-slide-stage="true"]');
      if (!stages.length) {
        stages = document.querySelectorAll('.r1-elements-stage, .r1-canvas-frame');
      }
      for (var i = 0; i < stages.length; i++) {
        var el = stages[i];
        var targetW = 1280;
        var targetH = 720;
        var s = Math.min(vw / targetW, vh / targetH);
        if (s > 0 && s < 4) {
          el.style.width = targetW + 'px';
          el.style.height = targetH + 'px';
          el.style.position = 'absolute';
          el.style.left = Math.max(0, (vw - targetW * s) / 2) + 'px';
          el.style.top = Math.max(0, (vh - targetH * s) / 2) + 'px';
          el.style.transformOrigin = '0 0';
          el.style.transform = 'scale(' + s + ')';
        }
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', scaleStage, { once: true });
    } else {
      scaleStage();
    }
    window.addEventListener('resize', scaleStage);
    window.addEventListener('load', scaleStage);
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(scaleStage).observe(document.documentElement);
    }
  } catch (e) {}
  true;
})();
`;

export interface SlidePreviewProps {
  slide: Slide | null | undefined;
  /** Deck title, used as the document title and the accessibility label. */
  deckTitle?: string;
  /** Deck theme, used to populate `--r1-*` stage CSS variables. */
  deckTheme?: DeckTheme | null;
  /** Whether to render structured elements on top of raw HTML inside the WebView. */
  showElementsOverlay?: boolean;
  /** Optional filter selecting which `slide.elements` are painted inside the WebView layer. */
  elementsFilter?: (el: PresentationElement) => boolean;
  /** Base origin for resolving relative image paths inside slides. */
  baseUrl?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function SlidePreview({
  slide,
  deckTitle,
  deckTheme,
  showElementsOverlay = true,
  elementsFilter,
  baseUrl,
  style,
  testID,
}: SlidePreviewProps) {
  const { t } = useI18n();
  const theme = useTheme().theme;
  const [renderFailed, setRenderFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number } | undefined>(undefined);

  const slideKey = slide?.id ?? 'none';
  const resolvedBaseUrl = baseUrl ?? (API_ORIGIN || undefined);

  const handleLayout = (evt: LayoutChangeEvent) => {
    const { width, height } = evt.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setViewportSize((prev) =>
        prev && Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
          ? prev
          : { width, height },
      );
    }
  };

  const assembled = useMemo(() => {
    if (!slide) return { html: null as string | null, buildFailed: false, bgFill: '#ffffff' };
    try {
      const bg = resolveSlideBackground(slide.background, resolvedBaseUrl);
      const html = buildSlideDocument({
        ...(typeof slide.id === 'string' && slide.id ? { slideId: slide.id } : {}),
        title: typeof deckTitle === 'string' && deckTitle ? deckTitle : 'Slide',
        html: typeof slide.source?.html === 'string' ? slide.source.html : '',
        css: typeof slide.source?.css === 'string' ? slide.source.css : '',
        js: typeof slide.source?.js === 'string' ? slide.source.js : '',
        background: slide.background,
        elements: Array.isArray(slide.elements) ? slide.elements : undefined,
        includeElementsOverlay: showElementsOverlay,
        elementsFilter,
        theme: deckTheme,
        baseUrl: resolvedBaseUrl,
        viewportSize,
      });
      return { html, buildFailed: false, bgFill: bg.fill };
    } catch {
      return { html: null as string | null, buildFailed: true, bgFill: '#ffffff' };
    }
  }, [slide, deckTitle, deckTheme, showElementsOverlay, elementsFilter, resolvedBaseUrl, viewportSize]);

  const size = useMemo(() => (slide ? slidePayloadSizeReport(slide) : null), [slide]);

  if (!WebViewComponent) {
    return (
      <View style={[styles.frame, { backgroundColor: theme.surfaceSunken }, style]} testID={testID}>
        <StateView kind="empty" title={t('presentations.previewUnavailable')} />
      </View>
    );
  }

  if (!size?.ok) {
    return (
      <View style={[styles.frame, { backgroundColor: theme.surfaceSunken }, style]} testID={testID}>
        <StateView
          kind="empty"
          title={t('presentations.sourceTooLarge', { bytes: `${Math.round((size?.bytes ?? 0) / 1024)} KB` })}
        />
      </View>
    );
  }

  if (assembled.buildFailed || renderFailed) {
    return (
      <View style={[styles.frame, { backgroundColor: theme.surfaceSunken }, style]} testID={testID}>
        <StateView
          kind="error"
          title={t('presentations.previewCrash')}
          onRetry={() => {
            setRenderFailed(false);
            setReloadKey((k) => k + 1);
          }}
        />
      </View>
    );
  }

  if (!assembled.html) {
    return <View style={[styles.frame, { backgroundColor: theme.surfaceSunken }, style]} testID={testID} />;
  }

  const WebView = WebViewComponent;
  const frameBg = /^#[0-9a-f]{3,8}$/i.test(assembled.bgFill) ? assembled.bgFill : theme.surfaceSunken;

  return (
    <View onLayout={handleLayout} style={[styles.frame, { backgroundColor: frameBg }, style]} testID={testID}>
      <WebView
        key={`${slideKey}:${reloadKey}`}
        originWhitelist={['*']}
        source={
          resolvedBaseUrl
            ? { html: assembled.html, baseUrl: resolvedBaseUrl }
            : { html: assembled.html }
        }
        javaScriptEnabled
        domStorageEnabled={false}
        scrollEnabled={false}
        textZoom={100}
        setBuiltInZoomControls={false}
        displayZoomControls={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        automaticallyAdjustContentInsets={false}
        allowsFullscreenVideo={false}
        setSupportMultipleWindows={false}
        javaScriptCanOpenWindowsAutomatically={false}
        mixedContentMode="never"
        injectedJavaScript={STAGE_SCALE_SCRIPT}
        androidLayerType={Platform.OS === 'android' ? 'software' : undefined}
        onError={() => setRenderFailed(true)}
        onHttpError={() => setRenderFailed(true)}
        onRenderProcessGone={() => setRenderFailed(true)}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.webview, { backgroundColor: frameBg }]}
      />
      {/* Overlay view absorbs touches cleanly without relying on pointerEvents="none"
          on the underlying native Android WebView surface. */}
      <View style={StyleSheet.absoluteFill} pointerEvents="box-only" />
    </View>
  );
}

// ─── Presentation mode ────────────────────────────────────────────────────────

export interface PresentModalProps {
  visible: boolean;
  /** Already-filtered visible slides, in order. */
  slides: Slide[];
  index: number;
  deckTitle?: string;
  deckTheme?: DeckTheme | null;
  onIndexChange: (nextIndex: number) => void;
  onRequestClose: () => void;
}

export function PresentModal({
  visible,
  slides,
  index,
  deckTitle,
  deckTheme,
  onIndexChange,
  onRequestClose,
}: PresentModalProps) {
  const { t } = useI18n();
  const theme = useTheme().theme;

  if (slides.length === 0) return null;

  const safeIndex = Math.min(Math.max(index, 0), slides.length - 1);
  const current = slides[safeIndex];
  const atEnd = safeIndex >= slides.length - 1;
  const atStart = safeIndex <= 0;

  const advance = () => {
    if (!atEnd) onIndexChange(safeIndex + 1);
  };
  const retreat = () => {
    if (!atStart) onIndexChange(safeIndex - 1);
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onRequestClose}
      presentationStyle="fullScreen">
      <View style={[styles.presentRoot, { backgroundColor: theme.scrim }]}>
        <Pressable
          style={styles.presentStage}
          onPress={advance}
          onLongPress={retreat}
          accessibilityRole="button"
          accessibilityLabel={t('presentations.present')}
          accessibilityHint={t('presentations.slideOf', {
            index: safeIndex + 1,
            total: slides.length,
          })}>
          <SlidePreview
            slide={current}
            deckTitle={deckTitle}
            deckTheme={deckTheme}
            style={styles.presentCanvas}
          />
        </Pressable>

        <View style={[styles.presentBar, { borderTopColor: theme.border }]}>
          <Button
            label={t('common.back')}
            variant="ghost"
            icon="chevron-back"
            fullWidth={false}
            disabled={atStart}
            onPress={retreat}
            style={styles.presentButton}
          />
          <AppText variant="small" tone="muted" style={styles.presentCount}>
            {t('presentations.slideOf', { index: safeIndex + 1, total: slides.length })}
          </AppText>
          {atEnd ? (
            <Button
              label={t('presentations.exitPresent')}
              variant="ghost"
              fullWidth={false}
              onPress={onRequestClose}
              style={styles.presentButton}
            />
          ) : (
            <Button
              label={t('common.continue')}
              variant="ghost"
              icon="chevron-forward"
              iconPosition="end"
              fullWidth={false}
              onPress={advance}
              style={styles.presentButton}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  frame: {
    aspectRatio: 16 / 9,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.08)',
  },
  // 0.99 opacity avoids an Android WebView HW-clipping crash inside ScrollViews.
  webview: { flex: 1, opacity: 0.99 },
  presentRoot: { flex: 1 },
  presentStage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  presentCanvas: {
    flex: 1,
    aspectRatio: undefined,
    width: '100%',
    borderRadius: 0,
    borderWidth: 0,
  },
  presentBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: hitTarget.min + spacing.lg,
  },
  presentButton: { flexGrow: 0, flexShrink: 1 },
  presentCount: { flexShrink: 0 },
});
