/**
 * AppHeader — the in-screen page header used by tab screens.
 *
 * Tab screens have no native navigation header (the tab bar is the chrome), so
 * each renders this instead: an optional kicker, a serif title, a supporting
 * line and up to two trailing actions. Detail routes pushed on the stack keep
 * the native header, which already gives them a back button and gestures.
 */

import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Kicker } from '@/design/components/Surfaces';
import { useI18n } from '@/lib/i18n/provider';
import { OfflineBanner } from '@/lib/net/network';
import { spacing } from '@/design/tokens';

export interface AppHeaderProps {
  title: string;
  subtitle?: string;
  kicker?: string;
  /** Trailing action(s), e.g. an icon button. */
  action?: React.ReactNode;
  /** Show the offline strip directly under the title. Default `true`. */
  showOfflineBanner?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function AppHeader({
  title,
  subtitle,
  kicker,
  action,
  showOfflineBanner = true,
  style,
  testID,
}: AppHeaderProps) {
  const { direction } = useI18n();
  return (
    <View style={style} testID={testID}>
      <View style={[styles.row, { flexDirection: direction.row }]}>
        <View style={styles.body}>
          {kicker ? <Kicker>{kicker}</Kicker> : null}
          <AppText variant="display" numberOfLines={2}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="small" tone="muted" style={styles.subtitle}>
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {action ? <View style={styles.action}>{action}</View> : null}
      </View>
      {showOfflineBanner ? <OfflineBanner /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  body: { flex: 1, gap: spacing.xxs },
  subtitle: { marginTop: spacing.xxs },
  action: { paddingTop: spacing.xs },
});