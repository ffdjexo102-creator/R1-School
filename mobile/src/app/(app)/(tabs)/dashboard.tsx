/**
 * Dashboard — the signed-in landing surface.
 *
 * It renders only data the backend actually has: the caller's own `profiles`
 * row (level and XP) read directly from Supabase under RLS, and the plan
 * entitlement read from `GET /api/plans/me` with a bearer token. When the API
 * origin is not configured the plan card says so instead of inventing one, and
 * every not-yet-built feature is shown through the registry's honest status.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';

import { AppHeader } from '@/design/components/AppHeader';
import { AppText } from '@/design/components/AppText';
import { Screen } from '@/design/components/Screen';
import { Skeleton, SkeletonList } from '@/design/components/Feedback';
import { StateView } from '@/design/components/StateView';
import { Badge, Card, Divider, SectionHeader } from '@/design/components/Surfaces';
import { FeatureCard } from '@/design/components/FeatureCard';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { fetchProfile } from '@/lib/supabase/profile';
import { fetchMyPlan, planLabel } from '@/lib/api/plans';
import { IS_API_ORIGIN_CONFIGURED } from '@/lib/supabase/env';
import { useNetwork } from '@/lib/net/network';
import { dashboardFeatures } from '@/features/registry';
import { navigatePush } from '@/lib/routing/navigation';
import { useI18n } from '@/lib/i18n/provider';

export default function DashboardScreen() {
  const { t } = useI18n();
  const theme = useTheme().theme;
  const { isOnline } = useNetwork();
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const profile = useAsyncData(
    () => fetchProfile(userId as string),
    [userId],
    { enabled: Boolean(userId) },
  );

  const plan = useAsyncData(
    (signal) => fetchMyPlan(signal),
    [userId],
    { enabled: Boolean(userId) && IS_API_ORIGIN_CONFIGURED },
  );

  const stats = {
    level: profile.data?.current_level ?? 1,
    xp: profile.data?.xp_total ?? 0,
  };

  const refreshing = profile.refreshing || plan.refreshing;
  const onRefresh = () => {
    profile.reload();
    if (IS_API_ORIGIN_CONFIGURED) plan.reload();
  };

  const heading = user ? user.displayName || user.email : '';

  return (
    <Screen scroll refreshing={refreshing} onRefresh={onRefresh}>
      <AppHeader
        title={t('dashboard.greeting', { name: heading })}
        subtitle={t('dashboard.overview')}
        kicker={t('app.name')}
      />

      {/* ── Standing: real profile row ─────────────────────────────────────── */}
      <SectionHeader title={t('dashboard.standing')} style={styles.section} />
      {profile.loading ? (
        <Card>
          <SkeletonList rows={2} />
        </Card>
      ) : profile.error ? (
        <Card>
          <StateView
            kind="error"
            body={t(profile.error.messageKey)}
            onRetry={profile.reload}
            style={styles.stateInCard}
          />
        </Card>
      ) : (
        <Card>
          <View style={styles.metrics}>
            <Metric label={t('common.level')} value={String(stats.level)} />
            <View style={[styles.metricRule, { backgroundColor: theme.border }]} />
            <Metric label={t('nav.progress')} value={t('profile.xp', { xp: stats.xp })} />
          </View>
          <Divider />
          <AppText variant="caption" tone="faint" style={styles.metaLine}>
            {t('dashboard.xpToNext', { xp: 0, level: stats.level + 1 })}
          </AppText>
        </Card>
      )}

      {/* ── Plan: real entitlement via bearer API ──────────────────────────── */}
      <SectionHeader title={t('plans.current')} style={styles.section} />
      {!IS_API_ORIGIN_CONFIGURED ? (
        <Card>
          <AppText variant="small" tone="muted">
            {t('settings.apiOrigin')}: {t('settings.apiOriginUnset')}
          </AppText>
          <AppText variant="caption" tone="faint">
            {t('plans.unavailable')}
          </AppText>
        </Card>
      ) : plan.loading ? (
        <Card style={styles.planSkeleton}>
          <Skeleton width="40%" height={14} />
          <Skeleton width="65%" height={20} />
        </Card>
      ) : plan.error ? (
        <Card>
          <AppText variant="small" tone="danger">
            {t('plans.loadError')}
          </AppText>
          <AppText variant="caption" tone="faint">
            {t(plan.error.messageKey)}
          </AppText>
        </Card>
      ) : plan.data ? (
        <Card onPress={() => navigatePush('/plans')} accessibilityLabel={t('nav.plans')}>
          <View style={styles.planRow}>
            <AppText variant="title">{planLabel(plan.data.entitlement.effectivePlan)}</AppText>
            {plan.data.entitlement.launchAccessActive || plan.data.entitlement.launchTrialActive ? (
              <Badge label={t('plans.launchAccess')} tone="accent" />
            ) : (
              <Badge
                label={plan.data.entitlement.status}
                tone={plan.data.entitlement.status === 'expired' ? 'warning' : 'neutral'}
              />
            )}
          </View>
          <AppText variant="small" tone="muted">
            {plan.data.entitlement.launchTrialActive
              ? t('plans.launchTrialBody')
              : t('plans.subtitle')}
          </AppText>
        </Card>
      ) : null}

      {/* ── Quick access: registry-driven, honest statuses ─────────────────── */}
      <SectionHeader title={t('dashboard.quickStart')} style={styles.section} />
      <View style={styles.grid}>
        {dashboardFeatures().map((feature) => (
          <View key={feature.id} style={styles.gridItem}>
            <FeatureCard
              title={t(feature.titleKey)}
              description={feature.blurbKey ? t(feature.blurbKey) : t('common.comingSoonBody')}
              icon={feature.icon}
              status={feature.status}
              onPress={feature.href ? () => navigatePush(feature.href as string) : undefined}
            />
          </View>
        ))}
      </View>

      {!isOnline ? (
        <Card style={styles.offlineCard}>
          <AppText variant="small" tone="warning">
            {t('state.offlineBody')}
          </AppText>
        </Card>
      ) : null}
    </Screen>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <AppText variant="kicker" tone="faint" style={styles.metricLabel}>
        {label.toUpperCase()}
      </AppText>
      <AppText variant="metric">{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.xxl, marginBottom: spacing.md },
  metrics: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginBottom: spacing.md },
  metric: { flex: 1, gap: spacing.xxs },
  metricLabel: { letterSpacing: 1.2 },
  metricRule: { width: StyleSheet.hairlineWidth, height: 40 },
  metaLine: { marginTop: spacing.md },
  stateInCard: { paddingVertical: spacing.lg },
  planSkeleton: { gap: spacing.md },
  planRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  gridItem: { width: '47.6%', flexGrow: 1 },
  offlineCard: { marginTop: spacing.xxl, borderRadius: radius.md },
});