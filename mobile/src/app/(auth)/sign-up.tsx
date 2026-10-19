/**
 * Create account — display name, optional username, email and password.
 *
 * Validation is the shared pure `validateCredentials`, so the rules cannot
 * drift between here and the sign-in form. A confirmation-required project
 * (Supabase "Confirm email" still ON) is reported honestly rather than showing
 * a false success.
 */

import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthShell } from '@/components/AuthShell';
import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { TextField } from '@/design/components/TextField';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useI18n } from '@/lib/i18n/provider';
import { navigateReplace } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import type { MessageKey } from '@/lib/i18n/messages';

export default function SignUpScreen() {
  const { t } = useI18n();
  const { signUpWithEmail } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!displayName.trim()) {
      setError('auth.displayNameRequired');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await signUpWithEmail({
      email,
      password,
      confirmPassword,
      displayName,
      username,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    navigateReplace(ROUTES.home);
  };

  return (
    <AuthShell
      title={t('auth.signUpTitle')}
      subtitle={t('auth.signUpSubtitle')}
      footer={
        <View style={styles.footer}>
          <AppText variant="small" tone="muted">
            {t('auth.haveAccount')}
          </AppText>
          <Button
            label={t('auth.signIn')}
            variant="ghost"
            fullWidth={false}
            onPress={() => navigateReplace(ROUTES.signIn)}
          />
        </View>
      }>
      <TextField
        label={t('auth.displayName')}
        value={displayName}
        onChangeText={setDisplayName}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        leadingIcon="person-outline"
        testID="sign-up-name"
      />
      <TextField
        label={t('auth.username')}
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        autoComplete="username-new"
        leadingIcon="at-outline"
        helper={t('common.optional')}
        testID="sign-up-username"
      />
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
        testID="sign-up-email"
      />
      <TextField
        label={t('auth.password')}
        placeholder={t('auth.passwordPlaceholder')}
        value={password}
        onChangeText={setPassword}
        secure
        autoCapitalize="none"
        autoComplete="password-new"
        textContentType="newPassword"
        leadingIcon="lock-closed-outline"
        testID="sign-up-password"
      />
      <TextField
        label={t('auth.confirmPassword')}
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        secure
        autoCapitalize="none"
        autoComplete="password-new"
        textContentType="newPassword"
        leadingIcon="lock-closed-outline"
        onSubmitEditing={submit}
        returnKeyType="go"
        testID="sign-up-confirm"
      />

      {error ? (
        <AppText variant="small" tone="danger" testID="sign-up-error">
          {t(error)}
        </AppText>
      ) : null}

      <Button label={t('auth.signUp')} onPress={submit} loading={busy} icon="person-add-outline" />
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  footer: { alignItems: 'center', gap: 4 },
});