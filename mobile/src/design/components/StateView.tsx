/**
 * StateView — one component for every non-content screen state.
 *
 * Loading, empty, error and offline are the four states a data screen can be
 * in, and they should look the same everywhere. Screens pass a `kind` plus an
 * optional retry handler; the copy defaults to catalogue keys so it is
 * localised, and any screen can override the title/body with feature-specific
 * wording (e.g. "No lessons yet").
 */

import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { Icon, type IconName } from '@/design/components/Icon';
import { Spinner } from '@/design/components/Feedback';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import type { MessageKey } from '@/lib/i18n/messages';

export type StateKind = 'loading' | 'empty' | 'error' | 'offline';

const DEFAULTS: Record<StateKind, { icon: IconName; title: MessageKey; body: MessageKey }> = {
  loading: { icon: 'hourglass-outline', title: 'state.loading', body: 'state.emptyBody' },
  empty: { icon: 'file-tray-outline', title: 'state.emptyTitle', body: 'state.emptyBody' },
  error: { icon: 'alert-circle-outline', title: 'state.errorTitle', body: 'state.errorBody' },
  offline: { icon: 'cloud-offline-outline', title: 'state.offlineTitle', body: 'state.offlineBody' },
};

export interface StateViewProps {
  kind: StateKind;
  /** Override the default title. */
  title?: string;
  /** Override the default body copy. */
  body?: string;
  /** Show a retry button (errors, offline). */
  onRetry?: () => void;
  retryLabel?: string;
  /** Extra action rendered under the retry button. */
  action?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function StateView({
  kind,
  title,
  body,
  onRetry,
  retryLabel,
  action,
  style,
  testID,
}: StateViewProps) {
  const theme = useTheme().theme;
  const { t } = useI18n();
  const defaults = DEFAULTS[kind];

  if (kind === 'loading') {
    return (
      <View style={[styles.wrap, style]} testID={testID}>
        <Spinner label={title ?? t('state.loading')} />
      </View>
    );
  }

  const showRetry = Boolean(onRetry) && (kind === 'error' || kind === 'offline');
  const iconColor = kind === 'error' ? theme.danger : kind === 'offline' ? theme.warning : theme.textFaint;

  return (
    <View style={[styles.wrap, style]} testID={testID}>
      <View style={[styles.iconCircle, { backgroundColor: theme.surfaceSunken }]}>
        <Icon name={defaults.icon} size={26} color={iconColor} />
      </View>
      <AppText variant="subheading" align="center">
        {title ?? t(defaults.title)}
      </AppText>
      <AppText variant="small" tone="muted" align="center" style={styles.body}>
        {body ?? t(defaults.body)}
      </AppText>
      {showRetry ? (
        <Button
          label={retryLabel ?? t('common.retry')}
          icon="refresh"
          variant="secondary"
          onPress={onRetry as () => void}
          fullWidth={false}
          style={styles.retry}
        />
      ) : null}
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xxxl, gap: spacing.sm },
  iconCircle: { width: 56, height: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
  body: { maxWidth: 300 },
  retry: { marginTop: spacing.md },
});