/**
 * Update password — reachable two ways:
 *  1. from Settings → Account while signed in, and
 *  2. from a password-recovery email: the deep link is exchanged for a session
 *     (see useAuthDeepLink) and the user is routed here.
 * Both paths have an authenticated session, which is what Supabase requires to
 * change a password.
 */

import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { Screen } from '@/design/components/Screen';
import { TextField } from '@/design/components/TextField';
import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useI18n } from '@/lib/i18n/provider';
import { navigateReplace } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import type { MessageKey } from '@/lib/i18n/messages';

export default function UpdatePasswordScreen() {
  const { t } = useI18n();
  const theme = useTheme().theme;
  const { updatePassword } = useAuth();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (password !== confirm) {
      setError('auth.passwordsDoNotMatch');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await updatePassword(password);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDone(true);
  };

  if (done) {
    return (
      <Screen center>
        <View style={styles.done}>
          <Icon name="checkmark-circle-outline" size={36} color={theme.success} />
          <AppText variant="subheading" align="center">
            {t('auth.passwordUpdated')}
          </AppText>
          <Button
            label={t('common.continue')}
            fullWidth={false}
            onPress={() => navigateReplace(ROUTES.home)}
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen scroll keyboard>
      <View style={styles.form}>
        <AppText variant="small" tone="muted">
          {t('auth.updatePasswordSubtitle')}
        </AppText>
        <TextField
          label={t('auth.newPassword')}
          value={password}
          onChangeText={setPassword}
          secure
          autoCapitalize="none"
          autoComplete="password-new"
          textContentType="newPassword"
          leadingIcon="lock-closed-outline"
          testID="update-password-new"
        />
        <TextField
          label={t('auth.confirmPassword')}
          value={confirm}
          onChangeText={setConfirm}
          secure
          autoCapitalize="none"
          autoComplete="password-new"
          textContentType="newPassword"
          leadingIcon="lock-closed-outline"
          onSubmitEditing={submit}
          returnKeyType="go"
          testID="update-password-confirm"
        />
        {error ? (
          <AppText variant="small" tone="danger" testID="update-password-error">
            {t(error)}
          </AppText>
        ) : null}
        <Button label={t('auth.updatePassword')} onPress={submit} loading={busy} icon="key-outline" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg, paddingTop: spacing.lg },
  done: { alignItems: 'center', gap: spacing.lg },
});