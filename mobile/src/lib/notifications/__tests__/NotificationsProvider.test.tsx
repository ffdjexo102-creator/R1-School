import React from 'react';
import { Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { InAppNotificationBanner } from '@/design/components/InAppNotificationBanner';
import { ThemeProvider } from '@/design/theme';
import { I18nProvider } from '@/lib/i18n/provider';
import type { AppNotification } from '@/lib/supabase/notifications';

import { resetNotificationRuntimeForTests, setNotificationPreferences } from '../local';
import { NotificationsProvider, useNotifications } from '../NotificationsProvider';

let mockRealtimeCallback: ((inserted?: AppNotification) => void) | null = null;
const mockUnsubscribe = jest.fn(async () => undefined);
const mockGetMyNotifications = jest.fn<(userId: string, limit?: number) => Promise<AppNotification[]>>();
const mockMarkNotificationRead = jest.fn<(id: string) => Promise<void>>();
const mockMarkAllNotificationsRead = jest.fn<(userId: string) => Promise<void>>();
const mockNavigatePush = jest.fn<(route: string) => void>();

// eslint-disable-next-line @typescript-eslint/no-require-imports
const NotificationsMock = require('expo-notifications') as {
  getPermissionsAsync: jest.Mock<() => Promise<{ granted: boolean; status: string; canAskAgain: boolean }>>;
  requestPermissionsAsync: jest.Mock<() => Promise<{ granted: boolean; status: string; canAskAgain: boolean }>>;
  scheduleNotificationAsync: jest.Mock<(req: unknown) => Promise<string>>;
  setBadgeCountAsync: jest.Mock<(count: number) => Promise<boolean>>;
};

jest.mock('@/lib/auth/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 'user-notif-1', email: 'student@r1.edu', username: 'ada', roles: ['student'] },
  }),
}));

jest.mock('@/lib/net/network', () => ({
  useNetwork: () => ({ isOnline: true, isUnknown: false }),
}));

jest.mock('@/lib/routing/navigation', () => ({
  navigatePush: (route: string) => mockNavigatePush(route),
}));

jest.mock('../push-registration', () => ({
  registerPushDeviceForUser: jest.fn(async () => ({ ok: true, token: 'ExponentPushToken[test]' })),
  subscribeToPushTokenRefresh: jest.fn(() => () => undefined),
  syncNotificationPreferencesToBackend: jest.fn(async () => undefined),
}));

jest.mock('@/lib/supabase/notifications', () => ({
  getMyNotifications: (userId: string, limit?: number) => mockGetMyNotifications(userId, limit),
  markNotificationRead: (id: string) => mockMarkNotificationRead(id),
  markAllNotificationsRead: (userId: string) => mockMarkAllNotificationsRead(userId),
  subscribeToMyNotifications: (
    _userId: string,
    onChange: (inserted?: AppNotification) => void,
  ) => {
    mockRealtimeCallback = onChange;
    return { unsubscribe: mockUnsubscribe };
  },
}));

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function Harness() {
  const ctx = useNotifications();
  return (
    <View>
      <Text testID="count">{String(ctx.items.length)}</Text>
      <Text testID="unread">{String(ctx.unreadCount)}</Text>
      <Text testID="error">{ctx.error ?? ''}</Text>
      <Text testID="perm-status">{ctx.permission.status}</Text>
      <Pressable testID="mark-one" onPress={() => void ctx.markRead('n-1')} />
      <Pressable testID="mark-all" onPress={() => void ctx.markAllRead()} />
      <Pressable testID="refresh" onPress={() => void ctx.refresh()} />
    </View>
  );
}

beforeEach(async () => {
  jest.clearAllMocks();
  resetNotificationRuntimeForTests();
  mockRealtimeCallback = null;
  await AsyncStorage.clear();
  mockMarkNotificationRead.mockResolvedValue(undefined);
  mockMarkAllNotificationsRead.mockResolvedValue(undefined);
  NotificationsMock.getPermissionsAsync.mockResolvedValue({
    granted: true,
    status: 'granted',
    canAskAgain: true,
  });
});

describe('NotificationsProvider & InAppNotificationBanner', () => {
  it('loads notifications, syncs unread badge count, delivers Realtime alerts, and supports markRead/markAllRead', async () => {
    await setNotificationPreferences({ enabled: true, muted: false, inAppBanners: true });
    mockGetMyNotifications.mockResolvedValue([
      {
        id: 'n-1',
        title: 'Comment reply',
        body: 'Someone replied to your post',
        type: 'reply',
        data: { post_id: 'post-1' },
        is_read: false,
        created_at: '2026-01-01T10:00:00Z',
      },
      {
        id: 'n-2',
        title: 'Course update',
        body: 'Grade released',
        type: 'assessment',
        data: { course_id: 'c-1' },
        is_read: true,
        created_at: '2026-01-01T09:00:00Z',
      },
    ]);

    const view = await render(
      <SafeAreaProvider initialMetrics={SAFE_METRICS}>
        <ThemeProvider>
          <I18nProvider>
            <NotificationsProvider>
              <Harness />
              <InAppNotificationBanner />
            </NotificationsProvider>
          </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    await waitFor(() => {
      expect(view.getByTestId('count').props.children).toBe('2');
      expect(view.getByTestId('unread').props.children).toBe('1');
      expect(NotificationsMock.setBadgeCountAsync).toHaveBeenCalledWith(1);
    });

    await act(async () => {
      mockRealtimeCallback?.({
        id: 'n-3',
        title: 'Direct message',
        body: 'Are you ready for lab?',
        type: 'chat',
        data: { room_id: 'room-88' },
        is_read: false,
        created_at: '2026-01-01T10:05:00Z',
      });
    });

    await waitFor(() => {
      expect(view.getByTestId('count').props.children).toBe('3');
      expect(view.getByTestId('unread').props.children).toBe('2');
      expect(NotificationsMock.setBadgeCountAsync).toHaveBeenCalledWith(2);
      expect(NotificationsMock.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
      expect(view.getByTestId('in-app-notification-banner')).toBeTruthy();
    });

    await fireEvent.press(view.getByTestId('mark-one'));
    await waitFor(() => {
      expect(mockMarkNotificationRead).toHaveBeenCalledWith('n-1');
      expect(view.getByTestId('unread').props.children).toBe('1');
    });

    await fireEvent.press(view.getByTestId('mark-all'));
    await waitFor(() => {
      expect(mockMarkAllNotificationsRead).toHaveBeenCalledWith('user-notif-1');
      expect(view.getByTestId('unread').props.children).toBe('0');
      expect(NotificationsMock.setBadgeCountAsync).toHaveBeenLastCalledWith(0);
    });
  });

  it('shows in-app activity banner cleanly when OS notification permission is denied', async () => {
    await setNotificationPreferences({ enabled: false, muted: false, inAppBanners: true });
    NotificationsMock.getPermissionsAsync.mockResolvedValue({
      granted: false,
      status: 'denied',
      canAskAgain: false,
    });
    mockGetMyNotifications.mockResolvedValue([]);

    const view = await render(
      <SafeAreaProvider initialMetrics={SAFE_METRICS}>
        <ThemeProvider>
          <I18nProvider>
            <NotificationsProvider>
              <Harness />
              <InAppNotificationBanner />
            </NotificationsProvider>
          </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    await waitFor(() => {
      expect(view.getByTestId('perm-status').props.children).toBe('denied');
    });

    await act(async () => {
      mockRealtimeCallback?.({
        id: 'n-banner-1',
        title: 'Teacher response',
        body: 'Your assignment feedback is ready.',
        type: 'teacher_response',
        data: { post_id: 'post-55' },
        is_read: false,
        created_at: '2026-01-01T11:00:00Z',
      });
    });

    await waitFor(() => {
      expect(NotificationsMock.scheduleNotificationAsync).not.toHaveBeenCalled();
      expect(view.getByTestId('in-app-notification-banner')).toBeTruthy();
    });

    await fireEvent.press(view.getByTestId('in-app-notification-dismiss'));
    await waitFor(() => {
      expect(view.queryByTestId('in-app-notification-banner')).toBeNull();
    });
  });

  it('handles Supabase load failures cleanly and recovers on retry', async () => {
    mockGetMyNotifications.mockRejectedValueOnce(new Error('Network down'));

    const view = await render(
      <SafeAreaProvider initialMetrics={SAFE_METRICS}>
        <ThemeProvider>
          <I18nProvider>
            <NotificationsProvider>
              <Harness />
            </NotificationsProvider>
          </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    await waitFor(() => {
      expect(view.getByTestId('error').props.children).not.toBe('');
    });

    mockGetMyNotifications.mockResolvedValueOnce([
      {
        id: 'n-recovered',
        title: 'Recovered',
        body: 'Back online',
        type: 'info',
        data: {},
        is_read: false,
        created_at: '2026-01-01T12:00:00Z',
      },
    ]);

    await fireEvent.press(view.getByTestId('refresh'));
    await waitFor(() => {
      expect(view.getByTestId('error').props.children).toBe('');
      expect(view.getByTestId('count').props.children).toBe('1');
    });
  });
});
