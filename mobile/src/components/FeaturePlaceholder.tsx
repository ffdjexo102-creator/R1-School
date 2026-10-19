/**
 * FeaturePlaceholder — the honest body for a surface that is not built yet.
 *
 * Every reserved route renders this: the feature's real title, its status from
 * the registry, a plain explanation of what is missing and (where one exists) a
 * route back to something that does work. It is the mechanism that keeps the
 * app from pretending. Agent 2 deletes the placeholder for a feature when the
 * real screen lands.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { StateView } from '@/design/components/StateView';
import { Badge, Card } from '@/design/components/Surfaces';
import { AppText } from '@/design/components/AppText';
import { useTheme } from '@/design/theme';
import { spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import { featureById } from '@/features/registry';
import type { FeatureStatus } from '@/design/components/FeatureCard';

const STATUS_TONE: Record<FeatureStatus, 'success' | 'accent' | 'warning' | 'neutral'> = {
  implemented: 'success',
  integrated: 'accent',
  partial: 'warning',
  planned: 'neutral',
};

export interface FeaturePlaceholderProps {
  /** Registry id of the feature. */
  featureId: string;
  /** Optional explanation of why the surface is not ready. */
  body?: string;
}

export function FeaturePlaceholder({ featureId, body }: FeaturePlaceholderProps) {
  const theme = useTheme().theme;
  const { t } = useI18n();
  const feature = featureById(featureId);

  const title = feature ? t(feature.titleKey) : featureId;
  const status: FeatureStatus = feature?.status ?? 'planned';

  return (
    <View style={styles.wrap}>
      <Card style={styles.card}>
        <View style={styles.top}>
          <AppText variant="kicker" tone="faint" style={styles.kicker}>
            {title.toUpperCase()}
          </AppText>
          <Badge
            label={status === 'planned' ? t('common.notAvailable') : t('common.soon')}
            tone={STATUS_TONE[status]}
          />
        </View>
        <AppText variant="title">{title}</AppText>
        <AppText variant="small" tone="muted">
          {body ?? t('common.comingSoonBody')}
        </AppText>
      </Card>

      <StateView
        kind="empty"
        title={t('state.emptyTitle')}
        body={t('common.comingSoonBody')}
        style={{ paddingTop: spacing.lg }}
        action={
          <View style={styles.actions}>
            <AppText
              variant="smallStrong"
              tone="accent"
              onPress={() => router.replace('/dashboard')}>
              {t('nav.dashboard')}
            </AppText>
          </View>
        }
      />

      <AppText variant="caption" tone="faint" style={styles.footnote}>
        {t('common.notAvailable')} · {theme.scheme === 'dark' ? 'dark' : 'light'}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg },
  card: { gap: spacing.sm },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kicker: { letterSpacing: 1.4 },
  actions: { marginTop: spacing.md },
  footnote: { textAlign: 'center', marginTop: spacing.md },
});