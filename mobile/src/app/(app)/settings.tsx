/**
 * Settings — appearance, language, account and about.
 *
 * Appearance and language write through the theme and i18n providers (which
 * persist the choice), and changing the language to Arabic re-lays-out the whole
 * app immediately because direction is a value the primitives read rather than
 * `I18nManager` state. Everything else on this screen is read from the real
 * environment: the version from the manifest, the Supabase project ref from the
 * configured URL, and the connection state from NetInfo.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';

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
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import { APP_VERSION, SUPABASE_PROJECT_REF, describeApiOrigin } from '@/lib/config/app';

export default function SettingsScreen() {
  const { t, locale, setLocale } = useI18n();
  const { preference, setPreference, theme } = useTheme();
  const { user } = useAuth();
  const { isOnline, isUnknown } = useNetwork();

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