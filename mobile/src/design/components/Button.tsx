/**
 * Button — one control, four intents.
 *
 * `primary` carries the single emerald accent; `secondary` is a bordered
 * surface; `ghost` is text-only; `danger` is reserved for destructive actions.
 * Everything meets the 44pt minimum touch target, shows a busy state that also
 * blocks double-submit, and exposes `accessibilityState` so screen readers
 * announce "busy" rather than a silent freeze.
 */

import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { AppText } from '@/design/components/AppText';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import { Icon, type IconName } from '@/design/components/Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconPosition?: 'start' | 'end';
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  testID?: string;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconPosition = 'start',
  disabled = false,
  loading = false,
  fullWidth = true,
  style,
  accessibilityHint,
  testID,
}: ButtonProps) {
  const theme = useTheme().theme;
  const isDisabled = disabled || loading;

  const palette = {
    primary: { bg: theme.accent, fg: theme.onAccent, border: 'transparent' },
    secondary: { bg: theme.surface, fg: theme.text, border: theme.borderStrong },
    ghost: { bg: 'transparent', fg: theme.accentText, border: 'transparent' },
    danger: {
      bg: theme.danger,
      fg: theme.scheme === 'dark' ? '#111111' : '#FFFFFF',
      border: 'transparent',
    },
  }[variant];

  const height = size === 'lg' ? hitTarget.comfortable : hitTarget.min;

  const content = (
    <View style={styles.row}>
      {loading ? (
        <ActivityIndicator size="small" color={palette.fg} />
      ) : (
        <>
          {icon && iconPosition === 'start' ? <Icon name={icon} size={18} color={palette.fg} /> : null}
          <AppText variant={size === 'lg' ? 'bodyStrong' : 'smallStrong'} style={{ color: palette.fg }}>
            {label}
          </AppText>
          {icon && iconPosition === 'end' ? <Icon name={icon} size={18} color={palette.fg} /> : null}
        </>
      )}
    </View>
  );

  return (
    <Pressable
      testID={testID}
      onPress={isDisabled ? undefined : onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        {
          height,
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderRadius: radius.sm,
          opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1,
        },
        fullWidth && styles.fullWidth,
        style,
      ]}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullWidth: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});