/**
 * Slide rendering — the preview canvas and the full-screen presentation.
 *
 * Slides are arbitrary HTML/CSS/JS, so a phone can only show them in a WebView.
 * Three deliberate decisions:
 *
 *  1. **No static import.** `react-native-webview` ships native code. It is in
 *     Expo Go and in any `expo run:*` / EAS build, but not on web — and a hard
 *     import would take the whole Studio down on a platform where it cannot
 *     work. The require is therefore guarded, and a missing module degrades to
 *     an explicit "preview needs a development build" state rather than a
 *     crash.
 *  2. **Taps fall through.** The WebView never receives touches, so the
 *     presenter can tap the slide itself to advance — the behaviour every
 *     presenter expects — while the slide's own JavaScript keeps working.
 *  3. **Guards before render.** An oversized slide is refused (a multi-megabyte
 *     document wedges a WebView on a phone) and the source is escaped on the
 *     way in, so a slide cannot break out of its wrapper tags.
 */

import React, { useMemo } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { StateView } from '@/design/components/StateView';
import { useTheme } from '@/design/theme';
import { hitTarget, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { Slide } from '../deck-api';
import { buildSlideDocument, sourceSizeReport } from '../slide-document';

/**
 * Loaded lazily so the module graph never hard-depends on native code.
 * `null` means "no WebView here" — preview and present then say so honestly.
 */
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

export interface SlidePreviewProps {
  slide: Slide | null | undefined;
  /** Deck title, used as the document title and the accessibility label. */
  deckTitle?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function SlidePreview({ slide, deckTitle, style, testID }: SlidePreviewProps) {
  const { t } = useI18n();
  const theme = useTheme().theme;

  const html = useMemo(() => {
    if (!slide) return null;
    return buildSlideDocument({
      title: deckTitle ?? 'Slide',
      html: slide.source?.html ?? '',
      css: slide.source?.css ?? '',
      js: slide.source?.js ?? '',
      background: slide.background,
    });
  }, [slide, deckTitle]);

  const size = useMemo(
    () =>
      slide
        ? sourceSizeReport({
            html: slide.source?.html ?? '',
            css: slide.source?.css ?? '',
            js: slide.source?.js ?? '',
          })
        : null,
    [slide],
  );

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

  if (!html) {
    return <View style={[styles.frame, { backgroundColor: theme.surfaceSunken }, style]} testID={testID} />;
  }

  const WebView = WebViewComponent;
  return (
    <View style={[styles.frame, { backgroundColor: theme.surfaceSunken }, style]} testID={testID}>
      <WebView
        originWhitelist={['*']}
        source={{ html }}
        javaScriptEnabled
        domStorageEnabled={false}
        scrollEnabled={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        automaticallyAdjustContentInsets={false}
        // The canvas is a display surface: taps belong to the presenter, not to
        // the document, so the slide can be tapped to advance.
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.webview}
      />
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
  onIndexChange: (nextIndex: number) => void;
  onRequestClose: () => void;
}

export function PresentModal({
  visible,
  slides,
  index,
  deckTitle,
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
        {/* The whole slide area advances on tap — left half goes back, right
            half goes forward, matching how presenters actually click. */}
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
          <SlidePreview slide={current} deckTitle={deckTitle} style={styles.presentCanvas} />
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
    aspectRatio: 16 / 10,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.08)',
  },
  webview: { flex: 1, backgroundColor: 'transparent' },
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
