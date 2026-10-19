/**
 * Profile tab — real identity and stats.
 *
 * Shows the signed-in user's own details (from the Supabase session) and their
 * `profiles` row (level, XP) read under RLS, plus their trusted roles from the
 * database. It is the account hub: settings, plans, progress and sign-out all
 * hang off it.
 */

import React from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';

import { AppHeader } from '@/design/components/AppHeader';
import { AppText } from '@/design/components/AppText';
import { Badge, Card, Divider, ListRow, SectionHeader } from '@/design/components/Surfaces';
import { Screen } from '@/design/components/Screen';
import { SkeletonList } from '@/design/components/Feedback';
import { StateView } from '@/design/components/StateView';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { fetchProfile } from '@/lib/supabase/profile';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import { useI18n } from '@/lib/i18n/provider';

export default function ProfileScreen() {
  const { t } = useI18n();
  const theme = useTheme().theme;
  const { user, signOut, profileReady } = useAuth();
  const userId = user?.id ?? null;

  const profile = useAsyncData(() => fetchProfile(userId as string), [userId], {
    enabled: Boolean(userId),
  });

  const confirmSignOut = () => {
    Alert.alert(t('profile.signOutConfirmTitle'), t('profile.signOutConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('auth.signOut'), style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  if (!user) return null;

  const initials = (user.displayName || user.email || '?')
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase())
    .slice(0, 2)
    .join('');

  return (
    <Screen scroll refreshing={profile.refreshing} onRefresh={profile.reload}>
      <AppHeader title={t('profile.title')} subtitle={user.email} kicker={t('nav.settings')} />

      <Card style={styles.identity}>
        <View style={styles.identityRow}>
          {user.avatarUrl ? (
            <Image source={{ uri: user.avatarUrl }} style={styles.avatar} contentFit="cover" />
          ) : (
            <View style={[styles.avatar, styles.initials, { backgroundColor: theme.accentSoft }]}>
              <AppText variant="heading" style={{ color: theme.accentText }}>
                {initials}
              </AppText>
            </View>
          )}
          <View style={styles.identityBody}>
            <AppText variant="subheading" numberOfLines={1}>
              {user.displayName}
            </AppText>
            <AppText variant="small" tone="muted" numberOfLines={1}>
              @{user.username}
            </AppText>
            <View style={styles.badges}>
              <Badge label={user.provider} tone="neutral" />
              {profileReady
                ? user.roles.map((role) => <Badge key={role} label={role} tone="accent" />)
                : null}
            </View>
          </View>
        </View>
      </Card>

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
        <Card style={styles.statsCard}>
          <View style={styles.statsRow}>
            <Stat label={t('common.level')} value={String(profile.data?.current_level ?? 1)} />
            <Stat
              label={t('nav.progress')}
              value={t('profile.xp', { xp: profile.data?.xp_total ?? 0 })}
            />
          </View>
        </Card>
      )}

      <SectionHeader title={t('profile.account')} style={styles.section} />
      <Card padded={false}>
        <ListRow
          title={t('nav.settings')}
          leadingIcon="settings-outline"
          onPress={() => navigatePush(ROUTES.settings)}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('nav.plans')}
          leadingIcon="card-outline"
          onPress={() => navigatePush(ROUTES.plans)}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('nav.progress')}
          leadingIcon="ribbon-outline"
          onPress={() => navigatePush(ROUTES.progress)}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('auth.updatePasswordTitle')}
          leadingIcon="key-outline"
          onPress={() => navigatePush(ROUTES.updatePassword)}
        />
      </Card>

      <Card padded={false} style={styles.signOutCard}>
        <ListRow
          title={t('auth.signOut')}
          leadingIcon="log-out-outline"
          destructive
          showChevron={false}
          onPress={confirmSignOut}
        />
      </Card>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <AppText variant="kicker" tone="faint" style={styles.statLabel}>
        {label.toUpperCase()}
      </AppText>
      <AppText variant="heading">{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  identity: { marginTop: spacing.lg },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  avatar: { width: 64, height: 64, borderRadius: radius.pill },
  initials: { alignItems: 'center', justifyContent: 'center' },
  identityBody: { flex: 1, gap: spacing.xxs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  section: { marginTop: spacing.xxl, marginBottom: spacing.md },
  stateInCard: { paddingVertical: spacing.lg },
  statsCard: {},
  statsRow: { flexDirection: 'row', gap: spacing.lg },
  stat: { flex: 1, gap: spacing.xxs },
  statLabel: { letterSpacing: 1.2 },
  signOutCard: { marginTop: spacing.xxl, marginBottom: spacing.huge },
});