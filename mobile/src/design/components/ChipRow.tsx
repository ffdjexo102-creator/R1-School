/**
 * ChipRow — a horizontal single-choice filter.
 *
 * Used by the community feed, the post-type picker and the R1Tube discovery
 * filters. The row itself scrolls horizontally (never the page), each chip
 * keeps the 44pt touch target, and the selected state is announced to
 * assistive tech.
 */

import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from './AppText';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';

export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

export interface ChipRowProps<T extends string> {
  options: readonly ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

export function ChipRow<T extends string>({ options, value, onChange }: ChipRowProps<T>) {
  const theme = useTheme().theme;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityRole="tablist">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: selected ? theme.accentSoft : theme.surface,
                borderColor: selected ? theme.accent : theme.border,
                opacity: pressed ? 0.75 : 1,
              },
            ]}>
            <AppText variant="caption" tone={selected ? 'accent' : 'muted'}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
      <View style={styles.endGap} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.sm, paddingVertical: spacing.sm },
  chip: {
    minHeight: hitTarget.min,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  endGap: { width: spacing.xs },
});
