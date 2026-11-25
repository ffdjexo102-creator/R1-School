/**
 * IconAction — a 44pt square icon button for a page header.
 *
 * The design system has no icon-only control yet; this is the one place it is
 * needed (the R1Tube library shortcut). It keeps the minimum target, a visible
 * press state and a real accessibility label, and it never renders without
 * one.
 */

import React from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { Icon, type IconName } from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, radius } from '@/design/tokens';

export interface IconActionProps {
  icon: IconName;
  label: string;
  onPress: () => void;
}

export function IconAction({ icon, label, onPress }: IconActionProps) {
  const theme = useTheme().theme;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: pressed ? theme.surfaceSunken : theme.surface,
          borderColor: theme.border,
        },
      ]}>
      <Icon name={icon} size={20} color={theme.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: hitTarget.min,
    height: hitTarget.min,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
