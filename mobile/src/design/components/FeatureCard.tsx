/**
 * FeatureCard — the honest status tile used by the dashboard's "quick access"
 * grid and by the feature registry screen.
 *
 * The `status` badge is the point: this foundation exists so the app never
 * presents a not-yet-built feature as working. Agent 2 flips a status in
 * `src/features/registry.ts` when it actually wires a feature up.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Badge, Card, type BadgeTone } from '@/design/components/Surfaces';
import { Icon, type IconName } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

/**
 * Lifecycle of a mobile feature:
 *  - `implemented`   fully wired on device, backed by real data
 *  - `integrated`    reachable and calling the shared backend contract
 *  - `partial`       some of the surface works; gaps are documented
 *  - `planned`       reserved for Agent 2; renders an honest placeholder
 */
export type FeatureStatus = 'implemented' | 'integrated' | 'partial' | 'planned';

const STATUS_TONE: Record<FeatureStatus, BadgeTone> = {
  implemented: 'success',
  integrated: 'accent',
  partial: 'warning',
  planned: 'neutral',
};

const STATUS_KEY = {
  implemented: 'status.available',
  integrated: 'status.available',
  partial: 'status.partial',
  planned: 'common.notAvailable',
} as const;

export interface FeatureCardProps {
  title: string;
  description: string;
  icon: IconName;
  status: FeatureStatus;
  onPress?: () => void;
  /** Overrides the default status badge label. */
  statusLabel?: string;
}

export function FeatureCard({
  title,
  description,
  icon,
  status,
  onPress,
  statusLabel,
}: FeatureCardProps) {
  const theme = useTheme().theme;
  const { t, direction } = useI18n();

  return (
    <Card onPress={onPress} accessibilityLabel={title} style={styles.card}>
      <View style={[styles.top, { flexDirection: direction.row }]}>
        <View style={[styles.iconBox, { backgroundColor: theme.accentSoft }]}>
          <Icon name={icon} size={20} color={theme.accentText} />
        </View>
        <Badge label={statusLabel ?? t(STATUS_KEY[status])} tone={STATUS_TONE[status]} />
      </View>
      <AppText variant="subheading" numberOfLines={2}>
        {title}
      </AppText>
      <AppText variant="small" tone="muted" numberOfLines={3}>
        {description}
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, minHeight: 150 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconBox: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});