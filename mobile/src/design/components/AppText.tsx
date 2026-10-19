/**
 * AppText — the only text primitive in the app.
 *
 * Every string on every screen goes through this component so that type scale,
 * colours, font family and (crucially) right-to-left alignment are decided in
 * one place. A screen that renders `<Text>` directly has opted out of the design
 * system, which is why the lint rule `react-native/no-raw-text` is not needed:
 * the primitives make the correct choice the easy one.
 */

import React from 'react';
import { Text, type TextProps, type TextStyle } from 'react-native';

import { useTheme } from '@/design/theme';
import { familyForVariant, type, type TypeVariant } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

export type TextTone =
  | 'default'
  | 'muted'
  | 'faint'
  | 'accent'
  | 'accentText'
  | 'onAccent'
  | 'danger'
  | 'success'
  | 'warning';

export type TextAlign = 'start' | 'center' | 'end';

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  tone?: TextTone;
  /**
   * Text alignment. `start`/`end` mirror automatically under Arabic; `center`
   * stays centred. Omit to inherit (block layout left/right).
   */
  align?: TextAlign;
  /** Render as a single line regardless of width. */
  numberOfLines?: number;
}

export function AppText({
  variant = 'body',
  tone = 'default',
  align,
  style,
  ...rest
}: AppTextProps) {
  const theme = useTheme().theme;
  const { direction } = useI18n();

  const toneColor: Record<TextTone, string> = {
    default: theme.text,
    muted: theme.textMuted,
    faint: theme.textFaint,
    accent: theme.accentText,
    accentText: theme.accentText,
    onAccent: theme.onAccent,
    danger: theme.danger,
    success: theme.success,
    warning: theme.warning,
  };

  const variantStyle = type[variant];
  const base: TextStyle = {
    fontSize: variantStyle.fontSize,
    lineHeight: variantStyle.lineHeight,
    fontWeight: variantStyle.fontWeight,
    letterSpacing: variantStyle.letterSpacing,
    fontFamily: familyForVariant(variant),
  };

  return (
    <Text
      {...rest}
      style={[
        base,
        { color: toneColor[tone] },
        align ? { textAlign: direction.align(align) } : null,
        style,
      ]}
    />
  );
}