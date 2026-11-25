/**
 * Dashboard — the signed-in landing surface.
 *
 * Renders only data the backend actually has:
 *  - caller's own `profiles` row (level and XP) via Supabase RLS
 *  - plan entitlement via `GET /api/plans/me` (Bearer token)
 *  - R1 Welcome onboarding status via `GET /api/r1/welcome/status` (cookie bridge)
 *  - unread notifications count via `public.notifications` + Realtime alert hook
 */

import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { AppHeader } from '@/design/components/AppHeader';
import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { Icon } from '@/design/components/Icon';
import { Screen } from '@/design/components/Screen';
import { Skeleton, SkeletonList } from '@/design/components/Feedback';
import { StateView } from '@/design/components/StateView';
import { Badge, Card, Divider, SectionHeader } from '@/design/components/Surfaces';
import { FeatureCard } from '@/design/components/FeatureCard';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { fetchProfile } from '@/lib/supabase/profile';
import { fetchMyPlan, planLabel } from '@/lib/api/plans';
import { API_ORIGIN, IS_API_ORIGIN_CONFIGURED } from '@/lib/supabase/env';
import { useNetwork } from '@/lib/net/network';
import { dashboardFeatures } from '@/features/registry';
import { r1Fetch } from '@/features/shared/r1fetch';
import { presentLocalNotification } from '@/lib/notifications/local';
import {
  getUnreadNotificationsCount,
  subscribeToMyNotifications,
} from '@/lib/supabase/notifications';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import { useI18n } from '@/lib/i18n/provider';

interface WelcomeStatusPayload {
  welcome?: {
    onboarded?: boolean;
  } | null;
}

export default function DashboardScreen() {
  const { t, formatNumber, direction } = useI18n();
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

  const welcome = useAsyncData(
    (signal) => r1Fetch<WelcomeStatusPayload>('/api/r1/welcome/status', { signal }),
    [userId],
    { enabled: Boolean(userId) && IS_API_ORIGIN_CONFIGURED },
  );

  const unread = useAsyncData(
    () => getUnreadNotificationsCount(userId as string),
    [userId],
    { enabled: Boolean(userId) },
  );

  const reloadUnread = unread.reload;

  useEffect(() => {
    if (!userId) return undefined;
    const channel = subscribeToMyNotifications(userId, (inserted) => {
      if (inserted) {
        void presentLocalNotification({
          title: inserted.title,
          body: inserted.body,
          data: inserted.data,
        });
      }
      reloadUnread();
    });
    return () => {
      void channel.unsubscribe();
    };
  }, [userId, reloadUnread]);

  const stats = {
    level: profile.data?.current_level ?? 1,
    xp: profile.data?.xp_total ?? 0,
  };

  const refreshing = profile.refreshing || plan.refreshing || welcome.refreshing;
  const onRefresh = () => {
    profile.reload();
    unread.reload();
    if (IS_API_ORIGIN_CONFIGURED) {
      plan.reload();
      welcome.reload();
    }
  };

  const openWelcomeWeb = async () => {
    if (!IS_API_ORIGIN_CONFIGURED) return;
    await WebBrowser.openBrowserAsync(`${API_ORIGIN}/welcome`);
    welcome.reload();
    profile.reload();
  };

  const heading = user ? profile.data?.display_name || user.displayName || user.email : '';
  const needsWelcome = welcome.data?.welcome?.onboarded === false;
  const unreadCount = unread.data ?? 0;

  const bellAction = (
    <Pressable
      onPress={() => navigatePush(ROUTES.notifications)}
      accessibilityRole="button"
      accessibilityLabel={t('nav.notifications')}
      style={({ pressed }) => [
        styles.bellButton,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}>
      <Icon name="notifications-outline" size={20} color={theme.text} />
      {unreadCount > 0 ? (
        <View style={[styles.unreadBadge, { backgroundColor: theme.accent }]} />
      ) : null}
    </Pressable>
  );

  return (
    <Screen scroll refreshing={refreshing} onRefresh={onRefresh}>
      <AppHeader
        title={t('dashboard.greeting', { name: heading })}
        subtitle={t('dashboard.overview')}
        kicker={t('app.name')}
        action={bellAction}
      />

      {needsWelcome ? (
        <Card style={[styles.welcomeCard, { borderColor: theme.warning }]}>
          <AppText variant="subheading">{t('dashboard.welcomeRequiredTitle')}</AppText>
          <AppText variant="small" tone="muted">
            {t('dashboard.welcomeRequiredBody')}
          </AppText>
          <Button
            label={t('dashboard.openWelcome')}
            icon="open-outline"
            onPress={() => void openWelcomeWeb()}
            style={styles.welcomeButton}
          />
        </Card>
      ) : null}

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
        <Card onPress={() => navigatePush(ROUTES.progress)} accessibilityLabel={t('nav.progress')}>
          <View style={[styles.metrics, { flexDirection: direction.row }]}>
            <Metric label={t('common.level')} value={formatNumber(stats.level)} />
            <View style={[styles.metricRule, { backgroundColor: theme.border }]} />
            <Metric
              label={t('nav.progress')}
              value={t('profile.xp', { xp: formatNumber(stats.xp) })}
            />
          </View>
          <Divider />
          <View style={[styles.standingRow, { flexDirection: direction.row }]}>
            <AppText variant="caption" tone="accent" style={styles.metaLine}>
              {t('dashboard.standingHint')}
            </AppText>
            <Icon
              name={direction.isRtl ? 'chevron-back' : 'chevron-forward'}
              size={15}
              color={theme.accentText}
            />
          </View>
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
          <View style={[styles.planRow, { flexDirection: direction.row }]}>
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
      <View style={[styles.grid, { flexDirection: direction.row }]}>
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
  bellButton: {
    width: hitTarget.min,
    height: hitTarget.min,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  welcomeCard: { marginTop: spacing.lg, gap: spacing.sm },
  welcomeButton: { marginTop: spacing.xs },
  metrics: { alignItems: 'center', gap: spacing.lg, marginBottom: spacing.md },
  metric: { flex: 1, gap: spacing.xxs },
  metricLabel: { letterSpacing: 1.2 },
  metricRule: { width: StyleSheet.hairlineWidth, height: 40 },
  standingRow: { alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md },
  metaLine: {},
  stateInCard: { paddingVertical: spacing.lg },
  planSkeleton: { gap: spacing.md },
  planRow: { alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.xs },
  grid: { flexWrap: 'wrap', gap: spacing.md },
  gridItem: { width: '47.6%', flexGrow: 1 },
  offlineCard: { marginTop: spacing.xxl, borderRadius: radius.md },
});
