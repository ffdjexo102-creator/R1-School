import AsyncStorage from '@react-native-async-storage/async-storage';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Platform } from 'react-native';

import { ROUTES } from '@/lib/routing/routes';
import { PREF_KEYS } from '@/lib/storage/prefs';

import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  R1_ANDROID_CHANNELS,
  categorizeMobileNotification,
  channelIdForNotification,
  getNotificationPermissionState,
  getNotificationPreferences,
  getNotificationsPreference,
  initNotificationsChannel,
  presentLocalNotification,
  requestNotificationPermissionState,
  resetNotificationRuntimeForTests,
  routeForNotificationData,
  sanitizeNotificationText,
  setNotificationPreferences,
  setNotificationsPreference,
  syncNotificationBadgeCount,
} from '../local';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const NotificationsMock = require('expo-notifications') as {
  AndroidImportance: { DEFAULT: number; HIGH: number };
  setNotificationHandler: jest.Mock;
  setNotificationChannelAsync: jest.Mock<(...args: unknown[]) => Promise<void>>;
  getPermissionsAsync: jest.Mock<() => Promise<{ granted: boolean; status: string; canAskAgain: boolean }>>;
  requestPermissionsAsync: jest.Mock<() => Promise<{ granted: boolean; status: string; canAskAgain: boolean }>>;
  scheduleNotificationAsync: jest.Mock<(req: unknown) => Promise<string>>;
  setBadgeCountAsync: jest.Mock<(count: number) => Promise<boolean>>;
};

const originalPlatformOs = Platform.OS;

function setPlatformOs(os: 'android' | 'ios' | 'web') {
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    value: os,
  });
}

beforeEach(async () => {
  jest.clearAllMocks();
  resetNotificationRuntimeForTests();
  await AsyncStorage.clear();
  setPlatformOs('android');
  NotificationsMock.getPermissionsAsync.mockResolvedValue({
    granted: false,
    status: 'undetermined',
    canAskAgain: true,
  });
  NotificationsMock.requestPermissionsAsync.mockResolvedValue({
    granted: false,
    status: 'denied',
    canAskAgain: false,
  });
});

afterEach(() => {
  setPlatformOs(originalPlatformOs as 'android' | 'ios' | 'web');
});

describe('initNotificationsChannel & Android channels', () => {
  it('registers all four Android notification channels and foreground handler', async () => {
    await initNotificationsChannel();

    expect(NotificationsMock.setNotificationHandler).toHaveBeenCalledTimes(1);
    expect(NotificationsMock.setNotificationChannelAsync).toHaveBeenCalledTimes(4);
    expect(NotificationsMock.setNotificationChannelAsync).toHaveBeenCalledWith(
      R1_ANDROID_CHANNELS.messages,
      expect.objectContaining({
        name: 'Messages & Chat',
        importance: NotificationsMock.AndroidImportance.HIGH,
      }),
    );
    expect(NotificationsMock.setNotificationChannelAsync).toHaveBeenCalledWith(
      R1_ANDROID_CHANNELS.community,
      expect.objectContaining({ name: 'Community & Replies' }),
    );
    expect(NotificationsMock.setNotificationChannelAsync).toHaveBeenCalledWith(
      R1_ANDROID_CHANNELS.academic,
      expect.objectContaining({ name: 'Courses & Assessments' }),
    );
    expect(NotificationsMock.setNotificationChannelAsync).toHaveBeenCalledWith(
      R1_ANDROID_CHANNELS.updates,
      expect.objectContaining({ name: 'R1 University Updates' }),
    );
  });
});

describe('permissions and notification preferences', () => {
  it('reports permission states accurately and handles Android denial gracefully', async () => {
    expect(await getNotificationPermissionState()).toEqual({
      granted: false,
      status: 'undetermined',
      canAskAgain: true,
    });

    const denied = await requestNotificationPermissionState();
    expect(denied).toEqual({
      granted: false,
      status: 'denied',
      canAskAgain: false,
    });

    NotificationsMock.getPermissionsAsync.mockResolvedValueOnce({
      granted: true,
      status: 'granted',
      canAskAgain: true,
    });
    expect(await getNotificationPermissionState()).toEqual({
      granted: true,
      status: 'granted',
      canAskAgain: true,
    });
  });

  it('persists full preference toggles and synchronizes the legacy enabled key', async () => {
    expect(await getNotificationPreferences()).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
    expect(await getNotificationsPreference()).toBe(false);

    await setNotificationsPreference(true);
    expect(await AsyncStorage.getItem(PREF_KEYS.notificationsEnabled)).toBe('true');

    const updated = await setNotificationPreferences({
      muted: true,
      categories: { messages: false },
    });
    expect(updated.enabled).toBe(true);
    expect(updated.muted).toBe(true);
    expect(updated.categories.messages).toBe(false);
    expect(updated.categories.community).toBe(true);

    const reloaded = await getNotificationPreferences();
    expect(reloaded).toEqual(updated);
  });
});

describe('categorizeMobileNotification, sanitizeNotificationText, and presentLocalNotification', () => {
  it('classifies notification types and maps them to Android channels', () => {
    expect(categorizeMobileNotification('chat', { room_id: 'r1' })).toBe('messages');
    expect(channelIdForNotification('chat', { room_id: 'r1' })).toBe(R1_ANDROID_CHANNELS.messages);

    expect(categorizeMobileNotification('reply', { post_id: 'p1' })).toBe('community');
    expect(channelIdForNotification('report_status', {})).toBe(R1_ANDROID_CHANNELS.community);

    expect(categorizeMobileNotification('assessment', { assessment_id: 'a1' })).toBe('academic');
    expect(channelIdForNotification(undefined, { course_id: 'c1' })).toBe(
      R1_ANDROID_CHANNELS.academic,
    );

    expect(categorizeMobileNotification('info', {})).toBe('system');
    expect(channelIdForNotification('info', {})).toBe(R1_ANDROID_CHANNELS.updates);
  });

  it('sanitizes control characters and redacts tokens', () => {
    const cleaned = sanitizeNotificationText(
      'Alert\u0007\nfrom Bearer secret-tok-123 and eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig',
      120,
    );
    expect(cleaned).not.toContain('secret-tok-123');
    expect(cleaned).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(cleaned).toContain('[redacted]');
  });

  it('delivers channel-routed local notifications, respects mute/category/permission, and deduplicates IDs', async () => {
    await setNotificationPreferences({ enabled: true, muted: false });
    NotificationsMock.getPermissionsAsync.mockResolvedValue({
      granted: true,
      status: 'granted',
      canAskAgain: true,
    });

    const delivered = await presentLocalNotification({
      id: 'n-100',
      title: 'Ada replied',
      body: 'Check my response with Bearer supersecret123',
      type: 'comment',
      data: { post_id: 'post-100' },
    });
    expect(delivered).toBe(true);
    expect(NotificationsMock.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(NotificationsMock.scheduleNotificationAsync).toHaveBeenCalledWith({
      content: expect.objectContaining({
        title: 'Ada replied',
        body: 'Check my response with Bearer [redacted]',
        data: { post_id: 'post-100' },
      }),
      trigger: { channelId: R1_ANDROID_CHANNELS.community },
    });

    // Duplicate ID suppressed
    expect(
      await presentLocalNotification({
        id: 'n-100',
        title: 'Ada replied',
        body: 'Duplicate',
        type: 'comment',
      }),
    ).toBe(false);
    expect(NotificationsMock.scheduleNotificationAsync).toHaveBeenCalledTimes(1);

    // Muted suppresses delivery
    await setNotificationPreferences({ muted: true });
    expect(
      await presentLocalNotification({
        id: 'n-101',
        title: 'New DM',
        body: 'Hello',
        type: 'chat',
        data: { room_id: 'room-1' },
      }),
    ).toBe(false);
    expect(NotificationsMock.scheduleNotificationAsync).toHaveBeenCalledTimes(1);

    // Disabled category suppresses delivery
    await setNotificationPreferences({ muted: false, categories: { messages: false } });
    expect(
      await presentLocalNotification({
        id: 'n-102',
        title: 'New DM',
        body: 'Hello again',
        type: 'chat',
        data: { room_id: 'room-1' },
      }),
    ).toBe(false);
    expect(NotificationsMock.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  });

  it('syncs native badge count cleanly and clamps negative values', async () => {
    await syncNotificationBadgeCount(4);
    expect(NotificationsMock.setBadgeCountAsync).toHaveBeenCalledWith(4);

    await syncNotificationBadgeCount(-3);
    expect(NotificationsMock.setBadgeCountAsync).toHaveBeenCalledWith(0);
  });
});

describe('routeForNotificationData', () => {
  it('routes room_id payloads to the chat thread', () => {
    expect(routeForNotificationData({ room_id: 'room-42' })).toBe('/chat/room-42');
    expect(routeForNotificationData({ room_id: '  room-7  ', post_id: 'post-9' })).toBe('/chat/room-7');
  });

  it('routes post_id payloads to the community post thread', () => {
    expect(routeForNotificationData({ post_id: 'post-99' })).toBe('/community/post-99');
  });

  it('routes lesson_id, course_id, assessment_id, video_id, presentation_id, and safe internal routes', () => {
    expect(routeForNotificationData({ lesson_id: 'les-1' })).toBe('/lessons/les-1');
    expect(routeForNotificationData({ course_id: 'crs-2' })).toBe(ROUTES.courses);
    expect(routeForNotificationData({ assessment_id: 'asm-1' })).toBe(ROUTES.assessments);
    expect(routeForNotificationData({ video_id: 'vid-5' })).toBe('/r1tube/vid-5');
    expect(routeForNotificationData({ presentation_id: 'pres-3' })).toBe('/presentation/pres-3');
    expect(routeForNotificationData({ route: '/progress' })).toBe('/progress');
  });

  it('rejects open redirects and path traversal payloads back to the inbox', () => {
    expect(routeForNotificationData({ route: 'https://evil.com/phish' })).toBe(ROUTES.notifications);
    expect(routeForNotificationData({ route: '//evil.com' })).toBe(ROUTES.notifications);
    expect(routeForNotificationData({ route: '/chat/../secrets' })).toBe(ROUTES.notifications);
    expect(routeForNotificationData({ room_id: '../admin' })).toBe(ROUTES.notifications);
    expect(routeForNotificationData({ post_id: 'post/../../x' })).toBe(ROUTES.notifications);
  });

  it('falls back to the notifications inbox when payload is empty or unknown', () => {
    expect(routeForNotificationData(undefined)).toBe(ROUTES.notifications);
    expect(routeForNotificationData(null)).toBe(ROUTES.notifications);
    expect(routeForNotificationData({})).toBe(ROUTES.notifications);
    expect(routeForNotificationData({ room_id: '   ', post_id: '' })).toBe(ROUTES.notifications);
  });
});
