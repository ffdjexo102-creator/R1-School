/**
 * TextField — labelled text input.
 *
 * Wraps the platform TextInput so every form gets the same label, helper,
 * error and focus treatment, and so a screen never has to reassemble them.
 * The error is wired to `accessibilityHint`/`aria-describedby`-style props so
 * assistive tech announces it, and the input is `accessibilityLabelledBy` the
 * label element.
 */

import React, { useId, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  /** Validation message. When present the field renders in its error state. */
  error?: string | null;
  /** Helper text shown when there is no error. */
  helper?: string;
  /** Adds a show/hide toggle. Ignore for non-password fields. */
  secure?: boolean;
  /** Renders as a multi-line text area. */
  multiline?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** React key of an icon rendered inside the input on the leading edge. */
  leadingIcon?: React.ComponentProps<typeof Icon>['name'];
}

export function TextField({
  label,
  error,
  helper,
  secure = false,
  multiline = false,
  style,
  testID,
  leadingIcon,
  ...inputProps
}: TextFieldProps) {
  const theme = useTheme().theme;
  const { direction } = useI18n();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const labelId = useId();

  const hasError = Boolean(error);
  const borderColor = hasError ? theme.danger : focused ? theme.accent : theme.border;

  return (
    <View style={[styles.container, style]}>
      <AppText
        variant="smallStrong"
        tone="muted"
        nativeID={labelId}
        style={styles.label}>
        {label}
      </AppText>

      <View
        style={[
          styles.inputRow,
          {
            backgroundColor: theme.surfaceSunken,
            borderColor,
            borderRadius: radius.md,
            minHeight: multiline ? 96 : hitTarget.comfortable,
            alignItems: multiline ? 'flex-start' : 'center',
          },
        ]}>
        {leadingIcon ? (
          <Icon name={leadingIcon} size={18} color={theme.textFaint} />
        ) : null}

        <TextInput
          {...inputProps}
          testID={testID}
          multiline={multiline}
          secureTextEntry={secure && !revealed}
          placeholderTextColor={theme.textFaint}
          aria-labelledby={labelId}
          accessibilityLabel={label}
          accessibilityHint={hasError ? error ?? undefined : helper}
          onFocus={(e) => {
            setFocused(true);
            inputProps.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            inputProps.onBlur?.(e);
          }}
          style={[
            styles.input,
            {
              color: theme.text,
              textAlign: direction.textAlign,
              paddingVertical: multiline ? spacing.md : 0,
            },
            multiline && styles.multiline,
          ]}
        />

        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            hitSlop={8}
            onPress={() => setRevealed((v) => !v)}>
            <Icon
              name={revealed ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={theme.textMuted}
            />
          </Pressable>
        ) : null}
      </View>

      {hasError ? (
        <View style={styles.helperRow}>
          <Icon name="alert-circle-outline" size={14} color={theme.danger} />
          <AppText variant="caption" tone="danger" style={styles.helperText}>
            {error}
          </AppText>
        </View>
      ) : helper ? (
        <AppText variant="caption" tone="faint" style={styles.helperText}>
          {helper}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  label: { paddingStart: spacing.xxs },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
  },
  input: { flex: 1, fontSize: 16, lineHeight: 22 },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  helperRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  helperText: { flex: 1, paddingStart: spacing.xxs },
});