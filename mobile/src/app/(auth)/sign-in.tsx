/**
 * Sign in — email/password plus Google.
 *
 * The error line is a single catalogue key rendered through `t()`, so the
 * wording is identical on web and phone and never leaks whether an account
 * exists. On success the router is sent to the home route; because the root
 * guard flips to authenticated, the `(auth)` group unmounts regardless.
 */

import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { AuthShell } from '@/components/AuthShell';
import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { TextField } from '@/design/components/TextField';
import { useTheme } from '@/design/theme';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useI18n } from '@/lib/i18n/provider';
import { resolvePostAuthDestination } from '@/lib/routing/policy';
import { navigateReplace } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import type { MessageKey } from '@/lib/i18n/messages';

export default function SignInScreen() {
  const { t } = useI18n();
  const theme = useTheme().theme;
  const { signInWithEmail, signInWithGoogle } = useAuth();
  const params = useLocalSearchParams<{ next?: string }>();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const result = await signInWithEmail(email, password);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    // A newly signed-in user holds at least the base role; role-specific
    // destinations (admin/teacher) fall back to home.
    navigateReplace(resolvePostAuthDestination(params.next ?? null, ['student']));
  };

  const google = async () => {
    setGoogleBusy(true);
    setError(null);
    const result = await signInWithGoogle();
    setGoogleBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    navigateReplace(ROUTES.home);
  };

  return (
    <AuthShell
      title={t('auth.signInTitle')}
      subtitle={t('auth.signInSubtitle')}
      footer={
        <>
          <AppText variant="small" tone="muted">
            {t('auth.noAccount')}
          </AppText>
          <Button
            label={t('auth.signUp')}
            variant="ghost"
            fullWidth={false}
            onPress={() => navigateReplace(ROUTES.signUp)}
          />
        </>
      }>
      <TextField
        label={t('auth.email')}
        placeholder={t('auth.emailPlaceholder')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        leadingIcon="mail-outline"
        returnKeyType="next"
        testID="sign-in-email"
      />
      <TextField
        label={t('auth.password')}
        placeholder={t('auth.passwordPlaceholder')}
        value={password}
        onChangeText={setPassword}
        secure
        autoCapitalize="none"
        autoComplete="password"
        textContentType="password"
        leadingIcon="lock-closed-outline"
        returnKeyType="go"
        onSubmitEditing={submit}
        testID="sign-in-password"
      />

      {error ? (
        <AppText variant="small" tone="danger" testID="sign-in-error">
          {t(error)}
        </AppText>
      ) : null}

      <View style={styles.actions}>
        <Button label={t('auth.signIn')} onPress={submit} loading={busy} icon="log-in-outline" />
        <Button
          label={t('auth.forgotPassword')}
          variant="ghost"
          onPress={() => navigateReplace(ROUTES.resetPassword)}
        />
      </View>

      <View style={styles.dividerRow}>
        <View style={[styles.rule, { backgroundColor: theme.border }]} />
        <AppText variant="caption" tone="faint">
          {t('auth.orDivider')}
        </AppText>
        <View style={[styles.rule, { backgroundColor: theme.border }]} />
      </View>

      <Button
        label={t('auth.continueWithGoogle')}
        variant="secondary"
        icon="logo-google"
        onPress={google}
        loading={googleBusy}
      />
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 8 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
});