import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLocale } from '@/i18n/Provider';
import { useTheme } from '@/theme/ThemeProvider';
import type { Theme } from '@/theme/tokens';

/**
 * Shared mobile primitives.
 *
 * Every screen composes these instead of styling from scratch, so the ivory /
 * charcoal / emerald system, the 44px touch budget, RTL mirroring and the
 * loading–empty–error vocabulary stay consistent across features.
 *
 * Icons are unicode glyphs in <Text> on purpose: shipping an icon font would
 * add a native-linking dependency for decoration only.
 */

export function Screen({
  children,
  scroll = true,
  padded = true,
  testID,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  testID?: string;
}): React.ReactElement {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const base: StyleProp<ViewStyle> = [
    styles.screen,
    { backgroundColor: theme.colors.background },
  ];
  const contentStyle: StyleProp<ViewStyle> = [
    padded ? { paddingHorizontal: theme.spacing.lg } : null,
    { paddingBottom: theme.spacing.xxl + insets.bottom },
  ];

  if (!scroll) {
    return (
      <View style={[base, contentStyle, { paddingTop: theme.spacing.sm }]} testID={testID}>
        {children}
      </View>
    );
  }

  return (
    <ScrollView
      style={base}
      contentContainerStyle={contentStyle}
      keyboardShouldPersistTaps="handled"
      testID={testID}
    >
      {children}
    </ScrollView>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  right,
  onBack,
  backLabel,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  onBack?: () => void;
  backLabel?: string;
}): React.ReactElement {
  const theme = useTheme();
  const { rtl } = useLocale();
  return (
    <View style={{ gap: theme.spacing.xs, marginBottom: theme.spacing.lg }}>
      <View
        style={{
          flexDirection: rtl ? 'row-reverse' : 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: theme.spacing.md,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel={backLabel ?? 'Back'}
              hitSlop={12}
              style={{ minHeight: theme.minTouch, justifyContent: 'center' }}
            >
              <Text style={{ ...theme.typography.label, color: theme.colors.accent }}>
                {rtl ? '›' : '‹'} {backLabel ?? 'Back'}
              </Text>
            </Pressable>
          ) : null}
          <Text style={{ ...theme.typography.display, color: theme.colors.text }}>{title}</Text>
          {subtitle ? (
            <Text style={{ ...theme.typography.body, color: theme.colors.textMuted }}>{subtitle}</Text>
          ) : null}
        </View>
        {right}
      </View>
      <View
        style={{
          height: 3,
          borderRadius: 2,
          backgroundColor: theme.colors.accent,
          width: 48,
        }}
      />
    </View>
  );
}

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  testID,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}): React.ReactElement {
  const theme = useTheme();
  const palette = buttonPalette(theme, variant);
  const inactive = disabled || loading;

  return (
    <Pressable
      onPress={inactive ? undefined : onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => [
        {
          minHeight: theme.minTouch,
          paddingHorizontal: theme.spacing.lg,
          borderRadius: theme.radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: theme.spacing.sm,
          backgroundColor: palette.background,
          borderWidth: palette.borderWidth,
          borderColor: palette.border,
          opacity: inactive ? 0.55 : pressed ? 0.85 : 1,
        },
        fullWidth ? { alignSelf: 'stretch' } : null,
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={palette.text} /> : null}
      <Text style={{ ...theme.typography.bodyStrong, color: palette.text }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function buttonPalette(
  theme: Theme,
  variant: ButtonVariant
): { background: string; text: string; border: string; borderWidth: number } {
  switch (variant) {
    case 'primary':
      return {
        background: theme.colors.accent,
        text: theme.colors.accentText,
        border: theme.colors.accent,
        borderWidth: 0,
      };
    case 'secondary':
      return {
        background: theme.colors.surface,
        text: theme.colors.text,
        border: theme.colors.borderStrong,
        borderWidth: 1,
      };
    case 'danger':
      return {
        background: theme.colors.dangerMuted,
        text: theme.colors.danger,
        border: theme.colors.danger,
        borderWidth: 1,
      };
    case 'ghost':
    default:
      return { background: 'transparent', text: theme.colors.accent, border: 'transparent', borderWidth: 0 };
  }
}

export function Card({
  children,
  onPress,
  style,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}): React.ReactElement {
  const theme = useTheme();
  const cardStyle: StyleProp<ViewStyle> = [
    {
      backgroundColor: theme.colors.surface,
      borderRadius: theme.radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      padding: theme.spacing.lg,
      gap: theme.spacing.sm,
    },
    style,
  ];

  if (!onPress) return <View style={cardStyle}>{children}</View>;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [cardStyle, { opacity: pressed ? 0.9 : 1 }]}
    >
      {children}
    </Pressable>
  );
}

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  secureTextEntry = false,
  keyboardType,
  autoCapitalize,
  maxLength,
  error,
  helper,
  editable = true,
  onBlur,
  returnKeyType,
  onSubmitEditing,
  testID,
}: {
  label?: string;
  value: string;
  onChangeText: (next: string) => void;
  placeholder?: string;
  multiline?: boolean;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address' | 'numeric' | 'number-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words';
  maxLength?: number;
  error?: string | null;
  helper?: string;
  editable?: boolean;
  onBlur?: () => void;
  returnKeyType?: 'done' | 'next' | 'send';
  onSubmitEditing?: () => void;
  testID?: string;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.spacing.xs }}>
      {label ? (
        <Text style={{ ...theme.typography.label, color: theme.colors.textMuted }}>{label}</Text>
      ) : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onBlur={onBlur}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.textFaint}
        multiline={multiline}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        maxLength={maxLength}
        editable={editable}
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
        testID={testID}
        style={{
          minHeight: theme.minTouch,
          borderRadius: theme.radius.md,
          borderWidth: 1,
          borderColor: error ? theme.colors.danger : theme.colors.border,
          backgroundColor: theme.colors.surface,
          color: theme.colors.text,
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.sm,
          ...theme.typography.body,
          ...(multiline ? { minHeight: 96, textAlignVertical: 'top' as TextStyle['textAlignVertical'] } : null),
        }}
      />
      {error ? (
        <Text style={{ ...theme.typography.caption, color: theme.colors.danger }}>{error}</Text>
      ) : helper ? (
        <Text style={{ ...theme.typography.caption, color: theme.colors.textFaint }}>{helper}</Text>
      ) : null}
    </View>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: theme.spacing.sm,
      }}
      accessibilityRole="tablist"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={option.label}
            style={{
              minHeight: theme.minTouch,
              paddingHorizontal: theme.spacing.md,
              borderRadius: theme.radius.pill,
              justifyContent: 'center',
              backgroundColor: active ? theme.colors.accentMuted : theme.colors.surfaceMuted,
              borderWidth: 1,
              borderColor: active ? theme.colors.accent : theme.colors.border,
            }}
          >
            <Text
              style={{
                ...theme.typography.label,
                color: active ? theme.colors.accent : theme.colors.textMuted,
              }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({
  label,
  active = false,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      style={{
        minHeight: 36,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.pill,
        justifyContent: 'center',
        backgroundColor: active ? theme.colors.accentMuted : theme.colors.surfaceMuted,
        borderWidth: 1,
        borderColor: active ? theme.colors.accent : theme.colors.border,
      }}
    >
      <Text style={{ ...theme.typography.caption, color: active ? theme.colors.accent : theme.colors.textMuted }}>
        {label}
      </Text>
    </Pressable>
  );
}

export type Tone = 'neutral' | 'accent' | 'warning' | 'danger';

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: Tone }): React.ReactElement {
  const theme = useTheme();
  const map: Record<Tone, { bg: string; fg: string }> = {
    neutral: { bg: theme.colors.surfaceMuted, fg: theme.colors.textMuted },
    accent: { bg: theme.colors.accentMuted, fg: theme.colors.accent },
    warning: { bg: theme.colors.warningMuted, fg: theme.colors.warning },
    danger: { bg: theme.colors.dangerMuted, fg: theme.colors.danger },
  };
  const colors = map[tone];
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: 2,
        borderRadius: theme.radius.sm,
        backgroundColor: colors.bg,
      }}
    >
      <Text style={{ ...theme.typography.mono, color: colors.fg }}>{label.toUpperCase()}</Text>
    </View>
  );
}

export function EmptyState({
  title,
  body,
  actionLabel,
  onAction,
  glyph = '◇',
}: {
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
  glyph?: string;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <View
      style={{
        alignItems: 'center',
        gap: theme.spacing.sm,
        paddingVertical: theme.spacing.xxl,
        paddingHorizontal: theme.spacing.lg,
      }}
    >
      <Text style={{ fontSize: 28, color: theme.colors.textFaint }}>{glyph}</Text>
      <Text style={{ ...theme.typography.heading, color: theme.colors.text, textAlign: 'center' }}>
        {title}
      </Text>
      {body ? (
        <Text style={{ ...theme.typography.body, color: theme.colors.textMuted, textAlign: 'center' }}>
          {body}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="secondary" style={{ marginTop: theme.spacing.sm }} />
      ) : null}
    </View>
  );
}

export function ErrorState({
  title,
  body,
  retryLabel,
  onRetry,
}: {
  title: string;
  body?: string;
  retryLabel: string;
  onRetry: () => void;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <View
      style={{
        gap: theme.spacing.sm,
        paddingVertical: theme.spacing.xl,
        paddingHorizontal: theme.spacing.lg,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.colors.dangerMuted,
        borderWidth: 1,
        borderColor: theme.colors.danger,
      }}
    >
      <Text style={{ ...theme.typography.heading, color: theme.colors.danger }}>{title}</Text>
      {body ? <Text style={{ ...theme.typography.body, color: theme.colors.text }}>{body}</Text> : null}
      <Button label={retryLabel} onPress={onRetry} variant="secondary" style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

export function Banner({
  tone = 'neutral',
  title,
  body,
  actionLabel,
  onAction,
}: {
  tone?: Tone;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}): React.ReactElement {
  const theme = useTheme();
  const map: Record<Tone, { bg: string; fg: string }> = {
    neutral: { bg: theme.colors.surfaceMuted, fg: theme.colors.text },
    accent: { bg: theme.colors.accentMuted, fg: theme.colors.accent },
    warning: { bg: theme.colors.warningMuted, fg: theme.colors.warning },
    danger: { bg: theme.colors.dangerMuted, fg: theme.colors.danger },
  };
  const colors = map[tone];
  return (
    <View
      style={{
        gap: theme.spacing.xs,
        padding: theme.spacing.md,
        borderRadius: theme.radius.md,
        backgroundColor: colors.bg,
      }}
    >
      <Text style={{ ...theme.typography.bodyStrong, color: colors.fg }}>{title}</Text>
      {body ? <Text style={{ ...theme.typography.body, color: theme.colors.textMuted }}>{body}</Text> : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="ghost" style={{ alignSelf: 'flex-start' }} />
      ) : null}
    </View>
  );
}

export function Skeleton({ height = 16, width = '100%' }: { height?: number; width?: number | string }): React.ReactElement {
  const theme = useTheme();
  return (
    <View
      style={{
        height,
        width: width as ViewStyle['width'],
        borderRadius: theme.radius.sm,
        backgroundColor: theme.colors.skeleton,
      }}
    />
  );
}

export function SkeletonList({ rows = 3 }: { rows?: number }): React.ReactElement {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.spacing.md }} accessibilityLabel="Loading">
      {Array.from({ length: rows }, (_, index) => (
        <Card key={index}>
          <Skeleton height={18} width="60%" />
          <Skeleton height={12} width="35%" />
        </Card>
      ))}
    </View>
  );
}

export function ProgressBar({ value }: { value: number }): React.ReactElement {
  const theme = useTheme();
  const clamped = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  const { rtl } = useLocale();
  return (
    <View
      style={{ height: 6, borderRadius: 3, backgroundColor: theme.colors.surfaceMuted, overflow: 'hidden' }}
      accessibilityRole="progressbar"
    >
      <View
        style={{
          height: '100%',
          width: `${clamped * 100}%`,
          backgroundColor: theme.colors.accent,
          alignSelf: rtl ? 'flex-end' : 'flex-start',
        }}
      />
    </View>
  );
}

export function Divider(): React.ReactElement {
  const theme = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.border }} />;
}

export function ListRow({
  title,
  subtitle,
  right,
  onPress,
  testID,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  testID?: string;
}): React.ReactElement {
  const theme = useTheme();
  const { rtl } = useLocale();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={title}
      testID={testID}
      style={({ pressed }) => ({
        minHeight: theme.minTouch,
        paddingVertical: theme.spacing.md,
        flexDirection: rtl ? 'row-reverse' : 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: theme.spacing.md,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ ...theme.typography.bodyStrong, color: theme.colors.text }} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ ...theme.typography.caption, color: theme.colors.textMuted }} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </Pressable>
  );
}

export function StatTile({ label, value }: { label: string; value: string }): React.ReactElement {
  const theme = useTheme();
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: 120,
        gap: 2,
        padding: theme.spacing.md,
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surfaceMuted,
      }}
    >
      <Text style={{ ...theme.typography.mono, color: theme.colors.textFaint }}>{label.toUpperCase()}</Text>
      <Text style={{ ...theme.typography.title, color: theme.colors.text }} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

export function Sheet({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}): React.ReactElement {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable
        style={{ flex: 1, backgroundColor: theme.colors.scrim, justifyContent: 'flex-end' }}
        accessibilityLabel="Close"
        onPress={onClose}
      >
        <Pressable
          onPress={(event) => event.stopPropagation()}
          style={{
            backgroundColor: theme.colors.surfaceElevated,
            borderTopLeftRadius: theme.radius.xl,
            borderTopRightRadius: theme.radius.xl,
            padding: theme.spacing.lg,
            paddingBottom: theme.spacing.lg + insets.bottom,
            gap: theme.spacing.md,
            maxHeight: '85%',
          }}
        >
          <View style={{ gap: theme.spacing.sm }}>
            {title ? (
              <Text style={{ ...theme.typography.title, color: theme.colors.text }}>{title}</Text>
            ) : null}
            <View
              style={{
                height: 4,
                width: 40,
                borderRadius: 2,
                backgroundColor: theme.colors.borderStrong,
                alignSelf: 'center',
              }}
            />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function Row({ children, gap = 8 }: { children: React.ReactNode; gap?: number }): React.ReactElement {
  const { rtl } = useLocale();
  return (
    <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap, alignItems: 'center', flexWrap: 'wrap' }}>
      {children}
    </View>
  );
}

export function Column({ children, gap = 12 }: { children: React.ReactNode; gap?: number }): React.ReactElement {
  return <View style={{ gap }}>{children}</View>;
}

export function Mono({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }): React.ReactElement {
  const theme = useTheme();
  return <Text style={[{ ...theme.typography.mono, color: theme.colors.textFaint }, style]}>{children}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});