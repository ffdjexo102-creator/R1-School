/**
 * Plans — the caller's real entitlement.
 *
 * Read from `GET /api/plans/me` with a bearer token. Choosing a paid plan is
 * NOT offered here: the server refuses to self-grant paid plans and answers 402
 * with a checkout path the phone does not implement yet, so the screen explains
 * the situation instead of showing buttons that would fail.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Screen } from '@/design/components/Screen';
import { Badge, Card, Divider, ListRow, SectionHeader } from '@/design/components/Surfaces';
import { Skeleton } from '@/design/components/Feedback';
import { StateView } from '@/design/components/StateView';
import { spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { fetchMyPlan, planLabel } from '@/lib/api/plans';
import { IS_API_ORIGIN_CONFIGURED } from '@/lib/supabase/env';
import { useI18n } from '@/lib/i18n/provider';

export default function PlansScreen() {
  const { t, formatDate } = useI18n();
  const { user } = useAuth();

  const plan = useAsyncData((signal) => fetchMyPlan(signal), [user?.id], {
    enabled: Boolean(user) && IS_API_ORIGIN_CONFIGURED,
  });

  if (!IS_API_ORIGIN_CONFIGURED) {
    return (
      <Screen scroll>
        <StateView
          kind="empty"
          title={t('plans.unavailable')}
          body={`${t('settings.apiOrigin')}: ${t('settings.apiOriginUnset')}`}
        />
      </Screen>
    );
  }

  if (plan.loading) {
    return (
      <Screen scroll>
        <Card style={styles.skeletonCard}>
          <Skeleton width="40%" height={14} />
          <Skeleton width="70%" height={28} />
          <Skeleton width="55%" height={14} />
        </Card>
      </Screen>
    );
  }

  if (plan.error) {
    return (
      <Screen scroll>
        <StateView
          kind={plan.error.kind === 'offline' ? 'offline' : 'error'}
          title={t('plans.loadError')}
          body={t(plan.error.messageKey)}
          onRetry={plan.reload}
        />
      </Screen>
    );
  }

  const entitlement = plan.data?.entitlement;
  const launch = plan.data?.launch;
  const launchAccess = plan.data?.launchAccess;
  if (!entitlement) {
    return (
      <Screen scroll>
        <StateView kind="empty" title={t('plans.unavailable')} onRetry={plan.reload} />
      </Screen>
    );
  }

  return (
    <Screen scroll refreshing={plan.refreshing} onRefresh={plan.reload}>
      <Card style={styles.hero} selected>
        <AppText variant="kicker" tone="faint" style={styles.kicker}>
          {t('plans.current').toUpperCase()}
        </AppText>
        <AppText variant="display">{planLabel(entitlement.effectivePlan)}</AppText>
        <View style={styles.badges}>
          <Badge
            label={entitlement.status}
            tone={entitlement.status === 'expired' ? 'warning' : 'success'}
          />
          <Badge label={entitlement.billingPeriod} tone="neutral" />
          {entitlement.launchAccessActive ? (
            <Badge label={t('plans.launchAccess')} tone="accent" />
          ) : null}
        </View>
        <AppText variant="small" tone="muted">
          {t('plans.subtitle')}
        </AppText>
      </Card>

      {launch?.active ? (
        <Card style={styles.sectionCard}>
          <AppText variant="subheading">{t('plans.launchTrial')}</AppText>
          <AppText variant="small" tone="muted">
            {t('plans.launchTrialBody')}
          </AppText>
          <AppText variant="caption" tone="faint">
            {t('plans.launchAccessUntil', { date: formatDate(launch.end) })}
          </AppText>
        </Card>
      ) : null}

      <SectionHeader title={t('settings.about')} style={styles.section} />
      <Card padded={false}>
        <ListRow
          title={t('plans.current')}
          value={planLabel(entitlement.plan)}
          showChevron={false}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('settings.connection')}
          value={launchAccess?.status ?? '—'}
          showChevron={false}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('profile.since')}
          value={entitlement.updatedAt ? formatDate(entitlement.updatedAt) : '—'}
          showChevron={false}
        />
      </Card>

      <Card style={styles.noteCard}>
        <View style={styles.noteRow}>
          <AppText variant="small" tone="muted" style={styles.noteText}>
            {t('plans.unavailable')}
          </AppText>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  skeletonCard: { gap: spacing.md, marginTop: spacing.lg },
  hero: { marginTop: spacing.lg, gap: spacing.sm },
  kicker: { letterSpacing: 1.4 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  sectionCard: { marginTop: spacing.xl, gap: spacing.xs },
  section: { marginTop: spacing.xxl, marginBottom: spacing.md },
  noteCard: { marginTop: spacing.xl, marginBottom: spacing.huge },
  noteRow: { flexDirection: 'row', gap: spacing.md },
  noteText: { flex: 1 },
});