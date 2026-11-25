/**
 * Settings — appearance, language, notifications, account and about.
 */

import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Icon } from '@/design/components/Icon';
import { Screen } from '@/design/components/Screen';
import { Badge, Card, Divider, ListRow, SectionHeader } from '@/design/components/Surfaces';
import { useTheme, type ThemePreference } from '@/design/theme';
import { spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useNetwork } from '@/lib/net/network';
import { useI18n } from '@/lib/i18n/provider';
import { LOCALE_META, LOCALES, type Locale } from '@/lib/i18n/config';
import {
  getNotificationsPreference,
  requestNotificationPermission,
  setNotificationsPreference,
} from '@/lib/notifications/local';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import { APP_VERSION, SUPABASE_PROJECT_REF, describeApiOrigin } from '@/lib/config/app';

export default function SettingsScreen() {
  const { t, locale, setLocale } = useI18n();
  const { preference, setPreference, theme } = useTheme();
  const { user } = useAuth();
  const { isOnline, isUnknown } = useNetwork();

  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);

  useEffect(() => {
    void getNotificationsPreference().then(setAlertsEnabled);
  }, []);

  const toggleAlerts = async (next: boolean) => {
    setPermissionDenied(false);
    if (next) {
      const granted = await requestNotificationPermission();
      if (!granted) {
        setPermissionDenied(true);
        setAlertsEnabled(false);
        await setNotificationsPreference(false);
        return;
      }
    }
    setAlertsEnabled(next);
    await setNotificationsPreference(next);
  };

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
      <Card padded={false}>
        {themeOptions.map((option, index) => (
          <View key={option.value}>
            {index > 0 ? <Divider inset={spacing.lg} /> : null}
            <ListRow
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
          title={t('settings.notificationsAlerts')}
          leadingIcon="notifications-outline"
          showChevron={false}
          trailing={
            <Switch
              value={alertsEnabled}
              onValueChange={(value) => void toggleAlerts(value)}
              trackColor={{ false: theme.borderStrong, true: theme.accent }}
            />
          }
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('nav.notifications')}
          leadingIcon="mail-unread-outline"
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
  help: { marginTop: spacing.sm },
});
