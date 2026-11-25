/**
 * Progress — level, XP and the real leaderboard.
 *
 * Every number comes from the caller's own rows: `profiles` (level and XP),
 * `view_global_leaderboard` (rank, top five, total ranked learners) and
 * `xp_transactions` (the activity ledger). Nothing is estimated and no level
 * curve is invented — "XP to next level" is deliberately absent because the
 * backend does not expose one to the client.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppHeader,
  AppText,
  Avatar,
  Badge,
  Card,
  Divider,
  Screen,
  SectionHeader,
  SkeletonList,
  StateView,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { fetchProfile, type ProfileRow } from '@/lib/supabase/profile';
import {
  getGlobalLeaderboard,
  getLeaderboardCount,
  getMyLeaderboardEntry,
  getMyXpActivity,
  type LeaderboardEntry,
  type XpActivity,
} from '@/lib/supabase/social';

interface ProgressData {
  profile: ProfileRow | null;
  top: LeaderboardEntry[];
  me: LeaderboardEntry | null;
  total: number;
  activity: XpActivity[];
}

export default function ProgressScreen() {
  const { t, formatDate, formatNumber, direction } = useI18n();
  const theme = useTheme().theme;
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const state = useAsyncData<ProgressData>(
    async () => {
      const [profile, top, me, total, activity] = await Promise.all([
        fetchProfile(userId as string),
        getGlobalLeaderboard(5),
        getMyLeaderboardEntry(userId as string),
        getLeaderboardCount(),
        getMyXpActivity(userId as string, 10),
      ]);
      return { profile, top, me, total, activity };
    },
    [userId],
    { enabled: Boolean(userId) },
  );

  const profile = state.data?.profile ?? null;
  const top = state.data?.top ?? [];
  const me = state.data?.me ?? null;
  const total = state.data?.total ?? 0;
  const activity = state.data?.activity ?? [];

  return (
    <Screen scroll refreshing={state.refreshing} onRefresh={state.reload}>
      <AppHeader title={t('nav.progress')} subtitle={t('progress.subtitle')} kicker={t('nav.label')} />

      {state.loading ? (
        <Card style={styles.loadingCard}>
          <SkeletonList rows={3} />
        </Card>
      ) : state.error ? (
        <Card>
          <StateView kind="error" body={t(state.error.messageKey)} onRetry={state.reload} />
        </Card>
      ) : (
        <>
          <Card style={styles.standing}>
            <View style={[styles.metrics, { flexDirection: direction.row }]}>
              <Metric label={t('common.level')} value={formatNumber(profile?.current_level ?? me?.current_level ?? 1)} />
              <View style={[styles.ruleVertical, { backgroundColor: theme.border }]} />
              <Metric label={t('profile.xpLabel')} value={formatNumber(profile?.xp_total ?? me?.xp_total ?? 0)} />
              <View style={[styles.ruleVertical, { backgroundColor: theme.border }]} />
              <Metric label={t('progress.rank')} value={me ? `#${me.global_rank}` : '—'} />
            </View>
            <Divider />
            <View style={[styles.standingFoot, { flexDirection: direction.row }]}>
              <AppText variant="caption" tone="faint">
                {me
                  ? t('community.yourRank', { rank: me.global_rank, xp: formatNumber(me.xp_total) })
                  : t('progress.unranked')}
              </AppText>
              {total > 0 ? (
                <Badge label={t('progress.rankedCount', { count: formatNumber(total) })} tone="neutral" />
              ) : null}
            </View>
          </Card>

          <SectionHeader title={t('community.leaderboard')} style={styles.section} />
          {top.length === 0 ? (
            <Card>
              <AppText variant="small" tone="muted" align="center">
                {t('progress.noLeaderboard')}
              </AppText>
            </Card>
          ) : (
            <Card padded={false}>
              {top.map((entry, index) => (
                <View key={entry.user_id}>
                  {index > 0 ? <Divider inset={spacing.lg} /> : null}
                  <View
                    style={[
                      styles.leaderRow,
                      { flexDirection: direction.row },
                      entry.user_id === userId ? { backgroundColor: theme.accentSoft } : null,
                    ]}>
                    <AppText variant="smallStrong" tone={entry.global_rank <= 3 ? 'accent' : 'faint'} style={styles.rank}>
                      {entry.global_rank}
                    </AppText>
                    <Avatar uri={entry.avatar_url} name={entry.display_name} size={30} />
                    <View style={styles.leaderBody}>
                      <AppText variant="smallStrong" numberOfLines={1}>
                        {entry.display_name || entry.username}
                      </AppText>
                      <AppText variant="caption" tone="faint">
                        {t('common.level')} {entry.current_level}
                      </AppText>
                    </View>
                    <AppText variant="small" tone="muted">
                      {formatNumber(entry.xp_total)} XP
                    </AppText>
                  </View>
                </View>
              ))}
            </Card>
          )}

          <SectionHeader title={t('progress.xpActivity')} style={styles.section} />
          {activity.length === 0 ? (
            <Card>
              <AppText variant="small" tone="muted" align="center">
                {t('progress.noActivity')}
              </AppText>
            </Card>
          ) : (
            <Card padded={false}>
              {activity.map((entry, index) => (
                <View key={entry.id}>
                  {index > 0 ? <Divider inset={spacing.lg} /> : null}
                  <View style={[styles.activityRow, { flexDirection: direction.row }]}>
                    <View style={styles.activityBody}>
                      <AppText variant="small" numberOfLines={2}>
                        {entry.description || entry.source_type}
                      </AppText>
                      <AppText variant="caption" tone="faint">
                        {formatDate(entry.created_at)}
                      </AppText>
                    </View>
                    <Badge
                      label={`+${formatNumber(entry.amount)} XP`}
                      tone={entry.amount > 0 ? 'success' : 'neutral'}
                    />
                  </View>
                </View>
              ))}
            </Card>
          )}
        </>
      )}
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
  loadingCard: { marginTop: spacing.xl },
  standing: { gap: spacing.md, marginTop: spacing.lg },
  metrics: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  metric: { flex: 1, gap: spacing.xxs },
  metricLabel: { letterSpacing: 1.1 },
  ruleVertical: { width: StyleSheet.hairlineWidth, height: 40 },
  standingFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  section: { marginTop: spacing.xxl, marginBottom: spacing.md },
  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.none,
  },
  rank: { width: 26, textAlign: 'center' },
  leaderBody: { flex: 1, gap: spacing.xxs },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  activityBody: { flex: 1, gap: spacing.xxs },
});
