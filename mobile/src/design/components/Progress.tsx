/**
 * ProgressBar — one linear meter for step and score progress.
 *
 * A single track with an accent fill, an optional label and a trailing detail
 * (e.g. "3 / 12"). The fill is laid out with `flexDirection` from the locale,
 * so a right-to-left reader sees it grow from the right edge without a special
 * case in the caller.
 */

import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { radius, spacing } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { useI18n } from '@/lib/i18n/provider';

export interface ProgressBarProps {
  /** Completion between 0 and 100. Values outside the range are clamped. */
  value: number;
  label?: string;
  detail?: string;
  style?: StyleProp<ViewStyle>;
}

export function ProgressBar({ value, label, detail, style }: ProgressBarProps) {
  const theme = useTheme().theme;
  const { direction } = useI18n();

  const pct = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;

  return (
    <View style={[styles.container, style]}>
      {label || detail ? (
        <View style={[styles.head, { flexDirection: direction.row }]}>
          {label ? (
            <AppText variant="caption" tone="muted" numberOfLines={1} style={styles.label}>
              {label}
            </AppText>
          ) : null}
          {detail ? (
            <AppText variant="caption" tone="faint" numberOfLines={1}>
              {detail}
            </AppText>
          ) : null}
        </View>
      ) : null}

      <View
        style={[styles.track, { backgroundColor: theme.surfaceSunken, flexDirection: direction.row }]}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}>
        <View
          style={[
            styles.fill,
            {
              width: `${pct}%`,
              backgroundColor: theme.accent,
              borderRadius: radius.pill,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  head: { alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm },
  label: { flexShrink: 1 },
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%' },
});
