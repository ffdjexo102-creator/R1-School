/**
 * AuthShell — the shared frame for sign-in, sign-up and password screens.
 *
 * Brand mark, title, supporting line, form slot and footer, all on the ivory
 * field with the same generous spacing. Centralising it keeps the four auth
 * screens visually identical and makes the "no inconsistent design systems"
 * requirement structural rather than a matter of discipline.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';

import { AppText } from '@/design/components/AppText';
import { Screen } from '@/design/components/Screen';
import { useI18n } from '@/lib/i18n/provider';
import { spacing } from '@/design/tokens';
// The real R1 brand mark (copied from the web app's `public/logo.png`), not a
// generated placeholder — the same asset the desktop product ships.
import r1Logo from '../../assets/images/r1-logo.png';

export interface AuthShellProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  const { t } = useI18n();

  return (
    <Screen scroll keyboard center>
      <View style={styles.brand}>
        <Image
          source={r1Logo}
          style={styles.logo}
          contentFit="contain"
          accessibilityLabel={t('app.name')}
        />
        <AppText variant="kicker" tone="accent" style={styles.kicker}>
          {t('app.tagline').toUpperCase()}
        </AppText>
        <AppText variant="title">{t('app.name')}</AppText>
      </View>

      <View style={styles.header}>
        <AppText variant="heading">{title}</AppText>
        {subtitle ? (
          <AppText variant="small" tone="muted">
            {subtitle}
          </AppText>
        ) : null}
      </View>

      <View style={styles.form}>{children}</View>

      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { gap: spacing.xxs, marginBottom: spacing.xxl, alignItems: 'center' },
  logo: { width: 64, height: 64, marginBottom: spacing.sm },
  kicker: { letterSpacing: 1.6 },
  header: { gap: spacing.xs, marginBottom: spacing.xl },
  form: { gap: spacing.lg },
  footer: { marginTop: spacing.xxl, gap: spacing.md, alignItems: 'center' },
});