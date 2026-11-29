/**
 * Settings — global 6-theme palette + light/dark/system selector, language,
 * full Android notification controls, account and about.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Switch, View } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Icon } from '@/design/components/Icon';
import { Screen } from '@/design/components/Screen';
import { Badge, Card, Divider, ListRow, SectionHeader } from '@/design/components/Surfaces';
import { useTheme, type ThemePreference } from '@/design/theme';
import { radius, spacing, type AppThemeId } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { APP_VERSION, SUPABASE_PROJECT_REF, describeApiOrigin } from '@/lib/config/app';
import { LOCALE_META, LOCALES, type Locale } from '@/lib/i18n/config';
import type { MessageKey } from '@/lib/i18n/messages';
import { useI18n } from '@/lib/i18n/provider';
import { useNetwork } from '@/lib/net/network';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  getNotificationPermissionState,
  getNotificationPreferences,
  requestNotificationPermissionState,
  setNotificationPreferences,
  type NotificationCategory,
  type NotificationPermissionState,
  type NotificationPreferences,
  type NotificationPreferencesPatch,
} from '@/lib/notifications/local';
import { useOptionalNotifications } from '@/lib/notifications/NotificationsProvider';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';

const PALETTE_KEYS: Record<AppThemeId, { title: MessageKey; desc: MessageKey }> = {
  saffron: { title: 'settings.palette.saffron', desc: 'settings.palette.saffronDesc' },
  'sky-day': { title: 'settings.palette.skyDay', desc: 'settings.palette.skyDayDesc' },
  'sky-night': { title: 'settings.palette.skyNight', desc: 'settings.palette.skyNightDesc' },
  monochrome: { title: 'settings.palette.monochrome', desc: 'settings.palette.monochromeDesc' },
  green: { title: 'settings.palette.green', desc: 'settings.palette.greenDesc' },
  red: { title: 'settings.palette.red', desc: 'settings.palette.redDesc' },
};

export default function SettingsScreen() {
  const { t, locale, setLocale, direction } = useI18n();
  const {
    theme,
    themeId,
    preference,
    scheme,
    setThemeId,
    setPreference,
    availableThemes,
  } = useTheme();
  const { user } = useAuth();
  const { isOnline, isUnknown } = useNetwork();
  const notificationsCtx = useOptionalNotifications();

  const [fallbackPrefs, setFallbackPrefs] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFERENCES,
  );
  const [fallbackPerm, setFallbackPerm] = useState<NotificationPermissionState>({
    granted: false,
    status: 'undetermined',
    canAskAgain: true,
  });
  const [permissionDeniedNotice, setPermissionDeniedNotice] = useState(false);

  useEffect(() => {
    if (notificationsCtx) return;
    let cancelled = false;
    void Promise.all([getNotificationPreferences(), getNotificationPermissionState()]).then(
      ([prefs, perm]) => {
        if (cancelled) return;
        setFallbackPrefs(prefs);
        setFallbackPerm(perm);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [notificationsCtx]);

  const prefs = notificationsCtx ? notificationsCtx.preferences : fallbackPrefs;
  const permission = notificationsCtx ? notificationsCtx.permission : fallbackPerm;
  const unreadCount = notificationsCtx ? notificationsCtx.unreadCount : 0;

  const applyPrefsPatch = useCallback(
    async (patch: NotificationPreferencesPatch) => {
      if (notificationsCtx) {
        return notificationsCtx.updatePreferences(patch);
      }
      const next = await setNotificationPreferences(patch);
      setFallbackPrefs(next);
      return next;
    },
    [notificationsCtx],
  );

  const askPermission = useCallback(async () => {
    if (notificationsCtx) {
      return notificationsCtx.requestPermission();
    }
    const next = await requestNotificationPermissionState();
    setFallbackPerm(next);
    return next;
  }, [notificationsCtx]);

  const toggleAlerts = async (next: boolean) => {
    setPermissionDeniedNotice(false);
    if (next) {
      const perm = await askPermission();
      if (!perm.granted) {
        setPermissionDeniedNotice(true);
        await applyPrefsPatch({ enabled: false });
        return;
      }
    }
    await applyPrefsPatch({ enabled: next });
  };

  const toggleCategory = async (category: NotificationCategory, value: boolean) => {
    await applyPrefsPatch({ categories: { [category]: value } });
  };

  const permissionDenied = permissionDeniedNotice || permission.status === 'denied';
  const permissionBadge =
    permission.status === 'granted'
      ? { label: t('settings.notificationsStatusAllowed'), tone: 'success' as const }
      : permission.status === 'denied'
        ? { label: t('settings.notificationsStatusDenied'), tone: 'danger' as const }
        : { label: t('settings.notificationsStatusUnset'), tone: 'neutral' as const };

  const themeOptions: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: t('settings.themeSystem') },
    { value: 'light', label: t('settings.themeLight') },
    { value: 'dark', label: t('settings.themeDark') },
  ];

  const Check = ({ active }: { active: boolean }) =>
    active ? <Icon name="checkmark" size={18} color={theme.accentText} /> : null;

  return (
    <Screen scroll>
      <SectionHeader title={t('settings.appearance')} style={styles.section} />

      <AppText variant="smallStrong" style={styles.subLabel}>
        {t('settings.colorTheme')}
      </AppText>
      <View style={[styles.paletteGrid, { flexDirection: direction.row }]}>
        {availableThemes.map((pair) => {
          const selected = themeId === pair.id;
          const preview = pair[scheme];
          const copy = PALETTE_KEYS[pair.id];
          return (
            <Pressable
              key={pair.id}
              testID={`settings-palette-${pair.id}`}
              onPress={() => setThemeId(pair.id)}
              accessibilityRole="button"
              accessibilityLabel={t(copy.title)}
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.paletteCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: selected ? theme.accent : theme.border,
                  borderWidth: selected ? 1.5 : StyleSheet.hairlineWidth,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}>
              <View
                style={[
                  styles.previewBox,
                  {
                    backgroundColor: preview.background,
                    borderColor: preview.border,
                  },
                ]}>
                <View
                  style={[
                    styles.previewInner,
                    {
                      backgroundColor: preview.surface,
                      borderColor: preview.border,
                      flexDirection: direction.row,
                    },
                  ]}>
                  <View style={[styles.previewPill, { backgroundColor: preview.primary }]} />
                  <View style={styles.previewLines}>
                    <View
                      style={[
                        styles.previewLinePrimary,
                        { backgroundColor: preview.textMuted },
                      ]}
                    />
                    <View
                      style={[
                        styles.previewLineSecondary,
                        { backgroundColor: preview.borderStrong },
                      ]}
                    />
                  </View>
                </View>
              </View>
              <View style={[styles.paletteFooter, { flexDirection: direction.row }]}>
                <View style={styles.paletteMeta}>
                  <AppText variant="smallStrong" numberOfLines={1}>
                    {t(copy.title)}
                  </AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>
                    {t(copy.desc)}
                  </AppText>
                </View>
                {selected ? (
                  <Icon name="checkmark-circle" size={18} color={theme.accent} />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <AppText variant="smallStrong" style={[styles.subLabel, styles.modeLabel]}>
        {t('settings.appearanceMode')}
      </AppText>
      <Card padded={false}>
        {themeOptions.map((option, index) => (
          <View key={option.value}>
            {index > 0 ? <Divider inset={spacing.lg} /> : null}
            <ListRow
              testID={`settings-mode-${option.value}`}
              title={option.label}
              onPress={() => setPreference(option.value)}
              showChevron={false}
              trailing={<Check active={preference === option.value} />}
            />
          </View>
        ))}
      </Card>
      <AppText variant="caption" tone="faint" style={styles.help}>
        {t('settings.appearanceBody')}
      </AppText>

      <SectionHeader title={t('settings.language')} style={styles.section} />
      <Card padded={false}>
        {LOCALES.map((code: Locale, index) => (
          <View key={code}>
            {index > 0 ? <Divider inset={spacing.lg} /> : null}
            <ListRow
              title={LOCALE_META[code].label}
              subtitle={LOCALE_META[code].englishName}
              onPress={() => setLocale(code)}
              showChevron={false}
              trailing={<Check active={locale === code} />}
            />
          </View>
        ))}
      </Card>
      <AppText variant="caption" tone="faint" style={styles.help}>
        {t('settings.languageBody')}
      </AppText>

      <SectionHeader title={t('settings.notifications')} style={styles.section} />
      <Card padded={false}>
        <ListRow
          title={t('settings.notificationsPermissionLabel')}
          leadingIcon="shield-checkmark-outline"
          showChevron={false}
          trailing={<Badge label={permissionBadge.label} tone={permissionBadge.tone} />}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('settings.notificationsAlerts')}
          leadingIcon="notifications-outline"
          showChevron={false}
          trailing={
            <Switch
              testID="settings-notifications-alerts-switch"
              value={prefs.enabled}
              onValueChange={(value) => void toggleAlerts(value)}
              trackColor={{ false: theme.borderStrong, true: theme.accent }}
            />
          }
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('settings.notificationsMuteAll')}
          leadingIcon="volume-mute-outline"
          showChevron={false}
          trailing={
            <Switch
              testID="settings-notifications-mute-switch"
              value={prefs.muted}
              onValueChange={(value) => void applyPrefsPatch({ muted: value })}
              trackColor={{ false: theme.borderStrong, true: theme.accent }}
            />
          }
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('settings.notificationsInAppBanners')}
          leadingIcon="albums-outline"
          showChevron={false}
          trailing={
            <Switch
              testID="settings-notifications-banners-switch"
              value={prefs.inAppBanners}
              onValueChange={(value) => void applyPrefsPatch({ inAppBanners: value })}
              trackColor={{ false: theme.borderStrong, true: theme.accent }}
            />
          }
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('settings.notificationsCatMessages')}
          leadingIcon="chatbubble-outline"
          showChevron={false}
          trailing={
            <Switch
              testID="settings-notifications-cat-messages"
              value={prefs.categories.messages}
              disabled={prefs.muted}
              onValueChange={(value) => void toggleCategory('messages', value)}
              trackColor={{ false: theme.borderStrong, true: theme.accent }}
            />
          }
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('settings.notificationsCatCommunity')}
          leadingIcon="people-outline"
          showChevron={false}
          trailing={
            <Switch
              testID="settings-notifications-cat-community"
              value={prefs.categories.community}
              disabled={prefs.muted}
              onValueChange={(value) => void toggleCategory('community', value)}
              trackColor={{ false: theme.borderStrong, true: theme.accent }}
            />
          }
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('settings.notificationsCatAcademic')}
          leadingIcon="school-outline"
          showChevron={false}
          trailing={
            <Switch
              testID="settings-notifications-cat-academic"
              value={prefs.categories.academic}
              disabled={prefs.muted}
              onValueChange={(value) => void toggleCategory('academic', value)}
              trackColor={{ false: theme.borderStrong, true: theme.accent }}
            />
          }
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('settings.notificationsCatSystem')}
          leadingIcon="megaphone-outline"
          showChevron={false}
          trailing={
            <Switch
              testID="settings-notifications-cat-system"
              value={prefs.categories.system}
              disabled={prefs.muted}
              onValueChange={(value) => void toggleCategory('system', value)}
              trackColor={{ false: theme.borderStrong, true: theme.accent }}
            />
          }
        />
        {permissionDenied ? (
          <>
            <Divider inset={spacing.lg} />
            <ListRow
              testID="settings-notifications-open-system"
              title={t('settings.notificationsOpenSystem')}
              leadingIcon="open-outline"
              onPress={() => void Linking.openSettings().catch(() => undefined)}
            />
          </>
        ) : null}
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('nav.notifications')}
          leadingIcon="mail-unread-outline"
          trailing={
            unreadCount > 0 ? (
              <Badge
                label={t('notifications.unreadCountBadge', { count: unreadCount })}
                tone="accent"
              />
            ) : undefined
          }
          onPress={() => navigatePush(ROUTES.notifications)}
        />
      </Card>
      <AppText variant="caption" tone={permissionDenied ? 'danger' : 'faint'} style={styles.help}>
        {permissionDenied ? t('settings.notificationsDenied') : t('settings.notificationsBody')}
      </AppText>

      <SectionHeader title={t('settings.account')} style={styles.section} />
      <Card padded={false}>
        <ListRow title={t('auth.email')} value={user?.email ?? '—'} showChevron={false} />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('auth.username')}
          value={user ? `@${user.username}` : '—'}
          showChevron={false}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('profile.roles')}
          value={user?.roles.join(', ') ?? '—'}
          showChevron={false}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('auth.updatePasswordTitle')}
          leadingIcon="key-outline"
          onPress={() => navigatePush(ROUTES.updatePassword)}
        />
      </Card>
      <AppText variant="caption" tone="faint" style={styles.help}>
        {t('settings.sessionExpires')}
      </AppText>

      <SectionHeader title={t('settings.about')} style={styles.section} />
      <Card padded={false}>
        <ListRow title={t('settings.version')} value={APP_VERSION} showChevron={false} />
        <Divider inset={spacing.lg} />
        <ListRow title={t('settings.supabase')} value={SUPABASE_PROJECT_REF || '—'} showChevron={false} />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('settings.apiOrigin')}
          value={describeApiOrigin() || t('settings.apiOriginUnset')}
          showChevron={false}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('settings.connection')}
          showChevron={false}
          trailing={
            <Badge
              label={
                isUnknown
                  ? t('state.loading')
                  : isOnline
                    ? t('settings.connectionOnline')
                    : t('settings.connectionOffline')
              }
              tone={isUnknown ? 'neutral' : isOnline ? 'success' : 'warning'}
            />
          }
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.xxl, marginBottom: spacing.md },
  subLabel: { marginBottom: spacing.sm },
  modeLabel: { marginTop: spacing.md },
  paletteGrid: {
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  paletteCard: {
    width: '48.5%',
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  previewBox: {
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.sm,
  },
  previewInner: {
    borderRadius: radius.xs,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.xs,
    alignItems: 'center',
    gap: spacing.xs,
  },
  previewPill: {
    width: 14,
    height: 14,
    borderRadius: radius.pill,
  },
  previewLines: {
    flex: 1,
    gap: 3,
  },
  previewLinePrimary: {
    height: 4,
    borderRadius: 2,
    width: '72%',
  },
  previewLineSecondary: {
    height: 3,
    borderRadius: 2,
    width: '48%',
  },
  paletteFooter: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  paletteMeta: {
    flex: 1,
    gap: 1,
  },
  help: { marginTop: spacing.sm },
});
