/**
 * Card / ListRow / Divider / SectionHeader / Badge — the small structural
 * pieces shared by every screen.
 *
 * Kept together because they are all "surface" primitives with the same visual
 * grammar: hairline borders, one radius step, a single spacing scale. Splitting
 * them into five files would only add import noise for the screens.
 */

import React from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { AppText, type TextTone } from '@/design/components/AppText';
import { Icon, type IconName } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { elevation, radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

// ─── Card ─────────────────────────────────────────────────────────────────────

export interface CardProps {
  children: React.ReactNode;
  onPress?: () => void;
  /** Adds a subtle shadow — use only for raised/modal surfaces. */
  raised?: boolean;
  /** Highlight border, e.g. a selected plan. */
  selected?: boolean;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

export function Card({
  children,
  onPress,
  raised = false,
  selected = false,
  padded = true,
  style,
  accessibilityLabel,
  testID,
}: CardProps) {
  const theme = useTheme().theme;
  const base: StyleProp<ViewStyle> = [
    styles.card,
    {
      backgroundColor: theme.surface,
      borderColor: selected ? theme.accent : theme.border,
      borderRadius: radius.lg,
    },
    padded && styles.cardPadded,
    raised && elevation.card,
    selected && { borderWidth: 1.5 },
    style,
  ];

  if (!onPress) return <View style={base} testID={testID}>{children}</View>;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [base, pressed && { opacity: 0.9 }]}>
      {children}
    </Pressable>
  );
}

// ─── ListRow ──────────────────────────────────────────────────────────────────

export interface ListRowProps {
  title: string;
  subtitle?: string;
  leadingIcon?: IconName;
  /** Text shown on the trailing edge before the chevron (e.g. a value). */
  value?: string;
  trailing?: React.ReactNode;
  onPress?: () => void;
  /** Renders the title in the danger colour (sign out, delete). */
  destructive?: boolean;
  showChevron?: boolean;
  disabled?: boolean;
  testID?: string;
}

export function ListRow({
  title,
  subtitle,
  leadingIcon,
  value,
  trailing,
  onPress,
  destructive = false,
  showChevron = Boolean(onPress),
  disabled = false,
  testID,
}: ListRowProps) {
  const theme = useTheme().theme;
  const { direction } = useI18n();

  const body = (
    <View style={[styles.row, { flexDirection: direction.row }]}>
      {leadingIcon ? (
        <View style={[styles.leading, { backgroundColor: theme.surfaceSunken }]}>
          <Icon name={leadingIcon} size={18} color={destructive ? theme.danger : theme.textMuted} />
        </View>
      ) : null}

      <View style={styles.rowBody}>
        <AppText variant="body" tone={destructive ? 'danger' : 'default'} numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="small" tone="muted" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>

      {value ? (
        <AppText variant="small" tone="faint" numberOfLines={1} style={styles.value}>
          {value}
        </AppText>
      ) : null}
      {trailing}
      {showChevron ? (
        <Icon
          name={direction.isRtl ? 'chevron-back' : 'chevron-forward'}
          size={18}
          color={theme.textFaint}
        />
      ) : null}
    </View>
  );

  if (!onPress) return <View testID={testID}>{body}</View>;

  return (
    <Pressable
      testID={testID}
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={subtitle}
      style={({ pressed }) => [
        { opacity: disabled ? 0.5 : pressed ? 0.7 : 1, backgroundColor: theme.surface },
      ]}>
      {body}
    </Pressable>
  );
}

// ─── Divider ──────────────────────────────────────────────────────────────────

export function Divider({ inset = 0, style }: { inset?: number; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme().theme;
  return (
    <View
      style={[
        styles.divider,
        { backgroundColor: theme.border, marginStart: inset },
        style,
      ]}
    />
  );
}

// ─── SectionHeader ────────────────────────────────────────────────────────────

export interface SectionHeaderProps {
  title: string;
  /** Small uppercase label above the title. */
  kicker?: string;
  action?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function SectionHeader({ title, kicker, action, style }: SectionHeaderProps) {
  const { direction } = useI18n();
  return (
    <View style={[styles.sectionHeader, { flexDirection: direction.row }, style]}>
      <View style={styles.sectionHeaderBody}>
        {kicker ? (
          <AppText variant="kicker" tone="faint" style={styles.kicker}>
            {kicker.toUpperCase()}
          </AppText>
        ) : null}
        <AppText variant="heading">{title}</AppText>
      </View>
      {action}
    </View>
  );
}

// ─── Badge ────────────────────────────────────────────────────────────────────

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  style?: StyleProp<ViewStyle>;
}

export function Badge({ label, tone = 'neutral', style }: BadgeProps) {
  const theme = useTheme().theme;
  const map: Record<BadgeTone, { bg: string; fg: string }> = {
    neutral: { bg: theme.surfaceSunken, fg: theme.textMuted },
    accent: { bg: theme.accentSoft, fg: theme.accentText },
    success: { bg: theme.successSoft, fg: theme.success },
    warning: { bg: theme.warningSoft, fg: theme.warning },
    danger: { bg: theme.dangerSoft, fg: theme.danger },
    info: { bg: theme.infoSoft, fg: theme.info },
  };
  const { bg, fg } = map[tone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }, style]}>
      <AppText variant="caption" style={{ color: fg }}>
        {label}
      </AppText>
    </View>
  );
}

/** Small dot + label used for feature status and connection state. */
export function StatusDot({ tone }: { tone: BadgeTone }) {
  const theme = useTheme().theme;
  const color = (mapTone(theme, tone) as { fg: string }).fg;
  return <View style={[styles.dot, { backgroundColor: color }]} />;
}

function mapTone(theme: ReturnType<typeof useTheme>['theme'], tone: BadgeTone) {
  const map: Record<BadgeTone, { fg: string }> = {
    neutral: { fg: theme.textMuted },
    accent: { fg: theme.accentText },
    success: { fg: theme.success },
    warning: { fg: theme.warning },
    danger: { fg: theme.danger },
    info: { fg: theme.info },
  };
  return map[tone];
}

/** Kicker text helper so screens do not uppercase inconsistently. */
export function Kicker({ children, tone = 'faint' }: { children: string; tone?: TextTone }) {
  return (
    <AppText variant="kicker" tone={tone} style={styles.kicker}>
      {children.toUpperCase()}
    </AppText>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  cardPadded: { padding: spacing.lg },
  row: { alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, minHeight: 56 },
  leading: { width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, gap: spacing.xxs },
  value: { maxWidth: 120 },
  divider: { height: StyleSheet.hairlineWidth, width: '100%' },
  sectionHeader: { alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.md },
  sectionHeaderBody: { flex: 1, gap: spacing.xxs },
  kicker: { letterSpacing: 1.4 },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xxs, borderRadius: radius.pill, alignSelf: 'flex-start' },
  dot: { width: 8, height: 8, borderRadius: 4 },
});