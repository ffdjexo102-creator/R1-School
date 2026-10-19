/**
 * Loading indicators — a spinner and a pulsing skeleton block.
 *
 * The skeleton exists so list and dashboard screens can reserve layout while
 * data loads (no jump when content arrives). It pulses with the native driver so
 * it costs nothing on the JS thread and works identically in both themes.
 */

import React, { useEffect, useMemo } from 'react';
import { ActivityIndicator, Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { AppText } from '@/design/components/AppText';

export function Spinner({ label, style }: { label?: string; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme().theme;
  return (
    <View style={[styles.center, { gap: spacing.md }, style]}>
      <ActivityIndicator color={theme.accent} />
      {label ? (
        <AppText variant="small" tone="muted">
          {label}
        </AppText>
      ) : null}
    </View>
  );
}

export interface SkeletonProps {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export function Skeleton({ width = '100%', height = 16, borderRadius = radius.sm, style }: SkeletonProps) {
  const theme = useTheme().theme;
  // `useMemo` keeps the animation value stable for the component's lifetime
  // without reading a ref during render, which the React Compiler forbids.
  const pulse = useMemo(() => new Animated.Value(0.5), []);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { width, height, borderRadius, backgroundColor: theme.skeleton, opacity: pulse },
        style,
      ]}
    />
  );
}

/** A few stacked skeleton lines — the common "loading a list" placeholder. */
export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <View style={styles.list}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.listRow}>
          <Skeleton width="60%" height={16} />
          <Skeleton width="35%" height={12} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xxl },
  list: { gap: spacing.lg, paddingVertical: spacing.md },
  listRow: { gap: spacing.sm },
});