/**
 * NotificationBellButton — shared header bell with live unread badge sourced
 * from the single `NotificationsProvider` stream (with a lightweight fallback
 * query when rendered standalone outside the app stack).
 */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/design/theme';
import { hitTarget, radius } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { useOptionalNotifications } from '@/lib/notifications/NotificationsProvider';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import { getUnreadNotificationsCount } from '@/lib/supabase/notifications';
import { AppText } from './AppText';
import { Icon } from './Icon';

export function NotificationBellButton() {
  const { theme } = useTheme();
  const { t } = useI18n();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const shared = useOptionalNotifications();

  const fallbackUnread = useAsyncData(
    () => getUnreadNotificationsCount(userId as string),
    [userId],
    { enabled: Boolean(userId) && shared === null },
  );

  if (!userId) return null;

  const count = shared ? shared.unreadCount : (fallbackUnread.data ?? 0);

  return (
    <Pressable
      testID="notification-bell-button"
      onPress={() => navigatePush(ROUTES.notifications)}
      accessibilityRole="button"
      accessibilityLabel={t('nav.notifications')}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          opacity: pressed ? 0.72 : 1,
        },
      ]}>
      <Icon name="notifications-outline" size={20} color={theme.text} />
      {count > 0 ? (
        <View
          testID="notification-bell-badge"
          style={[styles.badge, { backgroundColor: theme.accent }]}>
          <AppText variant="caption" style={[styles.badgeText, { color: theme.onAccent }]}>
            {count > 99 ? '99+' : String(count)}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: hitTarget.min,
    height: hitTarget.min,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    lineHeight: 12,
  },
});
