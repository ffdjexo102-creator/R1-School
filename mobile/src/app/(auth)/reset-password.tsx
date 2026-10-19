/**
 * Reset password — request an email link.
 *
 * The success message is deliberately enumeration-neutral: it says a link is on
 * its way *if* the address has an account, so this screen cannot be used to
 * probe which emails are registered.
 */

import React, { useState } from 'react';
import { View } from 'react-native';

import { AuthShell } from '@/components/AuthShell';
import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { TextField } from '@/design/components/TextField';
import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useI18n } from '@/lib/i18n/provider';
import { navigateReplace } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import type { MessageKey } from '@/lib/i18n/messages';

export default function ResetPasswordScreen() {
  const { t } = useI18n();
  const theme = useTheme().theme;
  const { resetPassword } = useAuth();

  const [email, setEmail] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const result = await resetPassword(email);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSent(true);
  };

  return (
    <AuthShell
      title={t('auth.resetTitle')}
      subtitle={t('auth.resetSubtitle')}
      footer={
        <Button
          label={t('auth.signIn')}
          variant="ghost"
          fullWidth={false}
          onPress={() => navigateReplace(ROUTES.signIn)}
        />
      }>
      {sent ? (
        <View style={{ alignItems: 'center', gap: 8 }}>
          <Icon name="mail-open-outline" size={28} color={theme.success} />
          <AppText variant="body" align="center" testID="reset-sent">
            {t('auth.resetSent')}
          </AppText>
        </View>
      ) : (
        <>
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
            onSubmitEditing={submit}
            returnKeyType="go"
            testID="reset-email"
          />

          {error ? (
            <AppText variant="small" tone="danger" testID="reset-error">
              {t(error)}
            </AppText>
          ) : null}

          <Button
            label={t('auth.sendResetLink')}
            onPress={submit}
            loading={busy}
            icon="send-outline"
          />
        </>
      )}
    </AuthShell>
  );
}