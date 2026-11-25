/**
 * Notifications inbox — backed by `public.notifications` under RLS + Realtime.
 */

import React, { useCallback, useEffect, useState } from 'react';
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
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { presentLocalNotification, routeForNotificationData } from '@/lib/notifications/local';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToMyNotifications,
  type AppNotification,
} from '@/lib/supabase/notifications';

export default function NotificationsScreen() {
  const { t, relativeTime, direction } = useI18n();
  const theme = useTheme().theme;
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const state = useAsyncData<AppNotification[]>(
    () => getMyNotifications(userId as string),
    [userId],
    { enabled: Boolean(userId) },
  );

  const reload = state.reload;

  useEffect(() => {
    if (!userId) return undefined;
    const channel = subscribeToMyNotifications(userId, (inserted) => {
      if (inserted) {
        void presentLocalNotification({
          title: inserted.title,
          body: inserted.body,
          data: inserted.data,
        });
      }
      reload();
    });
    return () => {
      void channel.unsubscribe();
    };
  }, [userId, reload]);

  const openNotification = useCallback(
    async (item: AppNotification) => {
      if (!item.is_read) {
        if (state.data) {
          state.setData(
            state.data.map((row) => (row.id === item.id ? { ...row, is_read: true } : row)),
          );
        }
        await markNotificationRead(item.id).catch(() => undefined);
      }
      const target = routeForNotificationData(item.data);
      if (target !== ROUTES.notifications) {
        navigatePush(target);
      }
    },
    [state],
  );

  const markAll = useCallback(async () => {
    if (!userId || !state.data) return;
    state.setData(state.data.map((row) => ({ ...row, is_read: true })));
    await markAllNotificationsRead(userId).catch(() => undefined);
  }, [state, userId]);

  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const items = state.data ?? [];
  const unreadCount = items.filter((n) => !n.is_read).length;
  const visibleItems = filter === 'unread' ? items.filter((n) => !n.is_read) : items;

  return (
    <Screen scroll refreshing={state.refreshing} onRefresh={state.reload}>
      <View style={[styles.topRow, { flexDirection: direction.row }]}>
        <AppText variant="small" tone="muted" style={styles.subtitle}>
          {t('notifications.subtitle')}
        </AppText>
        {unreadCount > 0 ? (
          <Button
            label={t('notifications.markAllRead')}
            variant="ghost"
            fullWidth={false}
            onPress={() => void markAll()}
          />
        ) : null}
      </View>

      <View style={styles.filterWrap}>
        <ChipRow
          options={[
            { value: 'all', label: `${t('common.all')} (${items.length})` },
            { value: 'unread', label: `${unreadCount} unread` },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </View>

      {state.loading ? (
        <SkeletonList rows={4} />
      ) : state.error ? (
        <StateView kind="error" body={t(state.error.messageKey)} onRetry={state.reload} />
      ) : visibleItems.length === 0 ? (
        <StateView
          kind="empty"
          title={t('notifications.emptyTitle')}
          body={t('notifications.emptyBody')}
        />
      ) : (
        <Card padded={false}>
          {visibleItems.map((item, index) => (
            <View key={item.id}>
              {index > 0 ? <Divider inset={spacing.lg} /> : null}
              <Pressable
                onPress={() => void openNotification(item)}
                accessibilityRole="button"
                accessibilityLabel={item.title}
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
                    name={item.is_read ? 'notifications-outline' : 'notifications'}
                    size={18}
                    color={item.is_read ? theme.textMuted : theme.accentText}
                  />
                </View>
                <View style={styles.body}>
                  <View style={[styles.headRow, { flexDirection: direction.row }]}>
                    <AppText variant="smallStrong" numberOfLines={1} style={styles.title}>
                      {item.title}
                    </AppText>
                    <AppText variant="caption" tone="faint">
                      {relativeTime(item.created_at)}
                    </AppText>
                  </View>
                  <AppText variant="small" tone="muted" numberOfLines={3}>
                    {item.body}
                  </AppText>
                  <Badge label={item.type} tone={item.is_read ? 'neutral' : 'accent'} />
                </View>
              </Pressable>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.sm },
  filterWrap: { marginBottom: spacing.md },
  subtitle: { flex: 1 },
  row: { alignItems: 'flex-start', gap: spacing.md, padding: spacing.lg },
  iconBox: { width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: spacing.xs },
  headRow: { alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm },
  title: { flex: 1 },
});
