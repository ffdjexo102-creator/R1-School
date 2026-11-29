/**
 * Notifications inbox — backed by `NotificationsProvider` (`public.notifications`
 * under RLS + Realtime) with category filters, permission status prompt,
 * mark-read / mark-all-read, and safe deep-link navigation.
 */

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Badge,
  Button,
  Card,
  ChipRow,
  Divider,
  Icon,
  Screen,
  SkeletonList,
  StateView,
  type IconName,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import {
  categorizeMobileNotification,
  sanitizeNotificationText,
  type NotificationCategory,
} from '@/lib/notifications/local';
import { useNotifications } from '@/lib/notifications/NotificationsProvider';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';

type InboxFilter = 'all' | 'unread' | NotificationCategory;

function iconForCategory(category: NotificationCategory): IconName {
  switch (category) {
    case 'messages':
      return 'chatbubble-outline';
    case 'community':
      return 'people-outline';
    case 'academic':
      return 'school-outline';
    case 'system':
    default:
      return 'notifications-outline';
  }
}

export default function NotificationsScreen() {
  const { t, relativeTime, direction } = useI18n();
  const { theme } = useTheme();
  const {
    items,
    unreadCount,
    loading,
    refreshing,
    error,
    preferences,
    permission,
    refresh,
    markAllRead,
    openNotification,
  } = useNotifications();

  const [filter, setFilter] = useState<InboxFilter>('all');

  const visibleItems = useMemo(() => {
    if (filter === 'all') return items;
    if (filter === 'unread') return items.filter((n) => !n.is_read);
    return items.filter(
      (n) => categorizeMobileNotification(n.type, n.data) === filter,
    );
  }, [filter, items]);

  const categoryLabel = (category: NotificationCategory): string => {
    switch (category) {
      case 'messages':
        return t('notifications.filterMessages');
      case 'community':
        return t('notifications.filterCommunity');
      case 'academic':
        return t('notifications.filterAcademic');
      case 'system':
      default:
        return t('notifications.filterSystem');
    }
  };

  return (
    <Screen scroll refreshing={refreshing} onRefresh={() => void refresh()}>
      <View style={[styles.topRow, { flexDirection: direction.row }]}>
        <AppText variant="small" tone="muted" style={styles.subtitle}>
          {t('notifications.subtitle')}
        </AppText>
        {unreadCount > 0 ? (
          <Button
            testID="notifications-mark-all-read"
            label={t('notifications.markAllRead')}
            variant="ghost"
            fullWidth={false}
            onPress={() => void markAllRead()}
          />
        ) : null}
      </View>

      {permission.status === 'denied' || !preferences.enabled ? (
        <Card style={styles.noticeCard} testID="notifications-permission-notice">
          <View style={[styles.noticeRow, { flexDirection: direction.row }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.warningSoft }]}>
              <Icon name="notifications-off-outline" size={18} color={theme.warning} />
            </View>
            <View style={styles.noticeBody}>
              <AppText variant="small" tone="muted">
                {t('notifications.permissionBannerDenied')}
              </AppText>
              <Button
                label={t('notifications.openSettings')}
                variant="secondary"
                size="md"
                fullWidth={false}
                onPress={() => navigatePush(ROUTES.settings)}
              />
            </View>
          </View>
        </Card>
      ) : null}

      <View style={styles.filterWrap}>
        <ChipRow
          options={[
            { value: 'all', label: `${t('notifications.filterAll')} (${items.length})` },
            { value: 'unread', label: `${t('notifications.filterUnread')} (${unreadCount})` },
            { value: 'messages', label: t('notifications.filterMessages') },
            { value: 'community', label: t('notifications.filterCommunity') },
            { value: 'academic', label: t('notifications.filterAcademic') },
            { value: 'system', label: t('notifications.filterSystem') },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </View>

      {loading && items.length === 0 ? (
        <SkeletonList rows={4} />
      ) : error && items.length === 0 ? (
        <StateView kind="error" body={error} onRetry={() => void refresh()} />
      ) : visibleItems.length === 0 && items.length === 0 ? (
        <StateView
          kind="empty"
          title={t('notifications.emptyTitle')}
          body={t('notifications.emptyBody')}
        />
      ) : visibleItems.length === 0 ? (
        <StateView
          kind="empty"
          title={t('notifications.filterEmpty')}
          body={t('notifications.emptyBody')}
        />
      ) : (
        <Card padded={false}>
          {visibleItems.map((item, index) => {
            const category = categorizeMobileNotification(item.type, item.data);
            const title = sanitizeNotificationText(item.title, 120) || t('notifications.title');
            const body = sanitizeNotificationText(item.body, 220);

            return (
              <View key={item.id}>
                {index > 0 ? <Divider inset={spacing.lg} /> : null}
                <Pressable
                  testID={`notification-row-${item.id}`}
                  onPress={() => void openNotification(item)}
                  accessibilityRole="button"
                  accessibilityLabel={title}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      flexDirection: direction.row,
                      backgroundColor: pressed
                        ? theme.surfaceSunken
                        : item.is_read
                          ? theme.surface
                          : theme.accentSoft,
                    },
                  ]}>
                  <View style={[styles.iconBox, { backgroundColor: theme.surfaceSunken }]}>
                    <Icon
                      name={iconForCategory(category)}
                      size={18}
                      color={item.is_read ? theme.textMuted : theme.accentText}
                    />
                  </View>
                  <View style={styles.body}>
                    <View style={[styles.headRow, { flexDirection: direction.row }]}>
                      <View style={[styles.titleRow, { flexDirection: direction.row }]}>
                        {!item.is_read ? (
                          <View style={[styles.unreadDot, { backgroundColor: theme.accent }]} />
                        ) : null}
                        <AppText variant="smallStrong" numberOfLines={1} style={styles.title}>
                          {title}
                        </AppText>
                      </View>
                      <AppText variant="caption" tone="faint">
                        {relativeTime(item.created_at)}
                      </AppText>
                    </View>
                    {body ? (
                      <AppText variant="small" tone="muted" numberOfLines={3}>
                        {body}
                      </AppText>
                    ) : null}
                    <Badge
                      label={categoryLabel(category)}
                      tone={item.is_read ? 'neutral' : 'accent'}
                    />
                  </View>
                </Pressable>
              </View>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  noticeCard: {
    marginBottom: spacing.md,
  },
  noticeRow: {
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  noticeBody: {
    flex: 1,
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  filterWrap: { marginBottom: spacing.md },
  subtitle: { flex: 1 },
  row: { alignItems: 'flex-start', gap: spacing.md, padding: spacing.lg },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: spacing.xs },
  headRow: { alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm },
  titleRow: { flex: 1, alignItems: 'center', gap: spacing.xs },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
  title: { flex: 1 },
});
