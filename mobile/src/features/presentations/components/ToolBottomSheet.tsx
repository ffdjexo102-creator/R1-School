/**
 * 3-state expandable Canva-style tool bottom sheet (`closed` · `half` · `full`).
 *
 * Uses native RN responder drag on the header grabber, expand/collapse button,
 * close button, safe-area bottom padding, and keyboard overlap awareness.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/design/components/AppText';
import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { elevation, hitTarget, radius, spacing } from '@/design/tokens';
import { useKeyboardOverlap } from '@/features/assistant/useKeyboardOverlap';
import { useI18n } from '@/lib/i18n/provider';

import type { SheetSnap } from '../usePresentationEditor';

export interface ToolBottomSheetProps {
  snap: SheetSnap;
  title: string;
  onSnapChange: (snap: SheetSnap) => void;
  onClose: () => void;
  children: React.ReactNode;
}

export function ToolBottomSheet({
  snap,
  title,
  onSnapChange,
  onClose,
  children,
}: ToolBottomSheetProps) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const { containerRef, keyboardOverlap, keyboardVisible, onContainerLayout } =
    useKeyboardOverlap(snap !== 'closed');

  const halfHeight = Math.round(height * (isLandscape ? 0.54 : 0.44));
  const fullHeight = Math.round(height * (isLandscape ? 0.86 : 0.82));

  const targetHeight =
    snap === 'closed'
      ? 0
      : keyboardVisible
        ? Math.max(halfHeight, fullHeight - keyboardOverlap - spacing.lg)
        : snap === 'full'
          ? fullHeight
          : halfHeight;

  const [animatedHeight] = useState(() => new Animated.Value(targetHeight));
  const dragStartRef = useRef<{ pageY: number; time: number }>({ pageY: 0, time: 0 });

  useEffect(() => {
    Animated.spring(animatedHeight, {
      toValue: targetHeight,
      useNativeDriver: false,
      bounciness: 3,
      speed: 18,
    }).start();
  }, [animatedHeight, targetHeight]);

  if (snap === 'closed') return null;

  const onHeaderGrant = (evt: GestureResponderEvent) => {
    dragStartRef.current = { pageY: evt.nativeEvent.pageY, time: Date.now() };
  };

  const onHeaderRelease = (evt: GestureResponderEvent) => {
    const dy = evt.nativeEvent.pageY - dragStartRef.current.pageY;
    const dt = Math.max(16, Date.now() - dragStartRef.current.time);
    const vy = dy / dt;
    if (dy < -40 || vy < -0.5) {
      onSnapChange('full');
    } else if (dy > 90 || vy > 0.7) {
      if (snap === 'full' && dy < 160) onSnapChange('half');
      else onClose();
    } else if (dy > 35 && snap === 'full') {
      onSnapChange('half');
    }
  };

  return (
    <View
      ref={containerRef}
      onLayout={onContainerLayout}
      pointerEvents="box-none"
      style={[
        styles.overlay,
        keyboardOverlap > 0 && { paddingBottom: keyboardOverlap },
      ]}
      testID="tool-bottom-sheet">
      <Animated.View
        style={[
          styles.sheet,
          elevation.overlay,
          isLandscape && styles.sheetLandscape,
          {
            height: animatedHeight,
            backgroundColor: theme.surface,
            borderColor: theme.border,
            paddingBottom: keyboardOverlap > 0 ? spacing.xs : Math.max(spacing.xs, insets.bottom),
          },
        ]}>
        {/* Drag handle + header */}
        <View
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={onHeaderGrant}
          onResponderRelease={onHeaderRelease}
          style={[styles.header, { borderBottomColor: theme.border }]}>
          <View style={[styles.grabber, { backgroundColor: theme.borderStrong }]} />
          <View style={styles.titleRow}>
            <AppText variant="subheading" numberOfLines={1} style={styles.title}>
              {title}
            </AppText>
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => onSnapChange(snap === 'full' ? 'half' : 'full')}
                accessibilityRole="button"
                accessibilityLabel={snap === 'full' ? 'Collapse panel' : 'Expand panel'}
                testID="sheet-toggle-expand"
                style={styles.headerBtn}>
                <Icon
                  name={snap === 'full' ? 'chevron-down' : 'chevron-up'}
                  size={20}
                  color={theme.textMuted}
                />
              </Pressable>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                testID="sheet-close"
                style={styles.headerBtn}>
                <Icon name="close" size={20} color={theme.text} />
              </Pressable>
            </View>
          </View>
        </View>

        <View style={styles.body}>{children}</View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 50,
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  sheetLandscape: {
    maxWidth: 560,
  },
  header: {
    paddingTop: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  grabber: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    marginBottom: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 34,
  },
  title: {
    flex: 1,
    fontWeight: '600',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
  },
  headerBtn: {
    width: hitTarget.min - 4,
    height: hitTarget.min - 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  body: {
    flex: 1,
  },
});
