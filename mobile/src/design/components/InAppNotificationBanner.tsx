/**
 * InAppNotificationBanner — foreground slide-in activity banner displayed when a
 * Realtime notification arrives (works even when Android OS notifications are
 * muted or permission is denied).
 */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import {
  categorizeMobileNotification,
  sanitizeNotificationText,
  type NotificationCategory,
} from '@/lib/notifications/local';
import { useOptionalNotifications } from '@/lib/notifications/NotificationsProvider';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

function iconForCategory(category: NotificationCategory): IconName {
  switch (category) {
    case 'messages':
      return 'chatbubble-ellipses-outline';
    case 'community':
      return 'people-outline';
    case 'academic':
      return 'school-outline';
    case 'system':
    default:
      return 'notifications-outline';
  }
}

export function InAppNotificationBanner() {
  const ctx = useOptionalNotifications();
  const { theme } = useTheme();
  const { direction, t } = useI18n();
  const insets = useSafeAreaInsets();

  const banner = ctx?.activeBanner ?? null;
  if (!ctx || !banner) return null;

  const category = categorizeMobileNotification(banner.type, banner.data);
  const safeTitle = sanitizeNotificationText(banner.title, 90) || t('notifications.title');
  const safeBody = sanitizeNotificationText(banner.body, 140);

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.overlay,
        { top: Math.max(insets.top, spacing.sm) + spacing.xs },
      ]}>
      <View
        testID="in-app-notification-banner"
        style={[
          styles.banner,
          {
            flexDirection: direction.row,
            backgroundColor: theme.surfaceRaised,
            borderColor: theme.accent,
            shadowColor: theme.text,
          },
        ]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={safeTitle}
          onPress={() => void ctx.openNotification(banner)}
          style={({ pressed }) => [
            styles.contentPress,
            { flexDirection: direction.row, opacity: pressed ? 0.8 : 1 },
          ]}>
          <View style={[styles.iconWrap, { backgroundColor: theme.accentSoft }]}>
            <Icon name={iconForCategory(category)} size={18} color={theme.accentText} />
          </View>
          <View style={styles.textWrap}>
            <AppText variant="smallStrong" numberOfLines={1}>
              {safeTitle}
            </AppText>
            {safeBody ? (
              <AppText variant="caption" tone="muted" numberOfLines={2}>
                {safeBody}
              </AppText>
            ) : null}
          </View>
        </Pressable>
        <Pressable
          testID="in-app-notification-dismiss"
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          onPress={ctx.dismissBanner}
          hitSlop={8}
          style={({ pressed }) => [styles.dismissBtn, { opacity: pressed ? 0.6 : 1 }]}>
          <Icon name="close" size={18} color={theme.textMuted} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    zIndex: 1000,
    elevation: 12,
  },
  banner: {
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    gap: spacing.sm,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 6,
  },
  contentPress: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
  dismissBtn: {
    padding: spacing.xs,
  },
});
