/**
 * Native Android/iOS local notification integration via `expo-notifications`.
 *
 * Strictly guarded so web and Jest test environments degrade cleanly without
 * crashing if native modules are unavailable. Remote push tokens are NOT
 * registered until a backend push-token endpoint exists; instead, live Supabase
 * Realtime events (notifications, direct/group chat inserts) trigger native
 * local alerts when the user opts in, with deep-link routing on tap.
 */

import { useEffect } from 'react';
import { Platform } from 'react-native';

import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import { PREF_KEYS, readPref, writePref } from '@/lib/storage/prefs';

export const R1_ANDROID_CHANNEL_ID = 'r1-updates';

type NotificationsModule = typeof import('expo-notifications');

function loadNotifications(): NotificationsModule | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as NotificationsModule;
  } catch {
    return null;
  }
}

let channelConfigured = false;

export async function initNotificationsChannel(): Promise<void> {
  const mod = loadNotifications();
  if (!mod || channelConfigured) return;
  channelConfigured = true;
  try {
    mod.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      await mod.setNotificationChannelAsync(R1_ANDROID_CHANNEL_ID, {
        name: 'R1 University Updates',
        importance: mod.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 200, 150, 200],
      });
    }
  } catch {
    /* ignore in unsupported runtimes */
  }
}

export async function getNotificationsPreference(): Promise<boolean> {
  const raw = await readPref(PREF_KEYS.notificationsEnabled);
  return raw === 'true';
}

export async function setNotificationsPreference(enabled: boolean): Promise<void> {
  await writePref(PREF_KEYS.notificationsEnabled, enabled ? 'true' : 'false');
}

export async function getNotificationPermissionGranted(): Promise<boolean> {
  const mod = loadNotifications();
  if (!mod) return false;
  try {
    const res = await mod.getPermissionsAsync();
    return Boolean(res.granted);
  } catch {
    return false;
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  const mod = loadNotifications();
  if (!mod) return false;
  try {
    const existing = await mod.getPermissionsAsync();
    if (existing.granted) return true;
    const requested = await mod.requestPermissionsAsync();
    return Boolean(requested.granted);
  } catch {
    return false;
  }
}

export async function presentLocalNotification(input: {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}): Promise<void> {
  const mod = loadNotifications();
  if (!mod) return;
  try {
    const enabled = await getNotificationsPreference();
    if (!enabled) return;
    const granted = await getNotificationPermissionGranted();
    if (!granted) return;

    await initNotificationsChannel();
    await mod.scheduleNotificationAsync({
      content: {
        title: input.title,
        body: input.body,
        data: input.data ?? {},
      },
      trigger: null,
    });
  } catch {
    /* local notification delivery is best-effort */
  }
}

/** Pure: map a notification data payload onto an internal Expo Router path. */
export function routeForNotificationData(
  data: Record<string, unknown> | undefined | null,
): string {
  if (!data) return ROUTES.notifications;
  if (typeof data.room_id === 'string' && data.room_id.trim()) {
    return `/chat/${data.room_id.trim()}`;
  }
  if (typeof data.post_id === 'string' && data.post_id.trim()) {
    return `/community/${data.post_id.trim()}`;
  }
  if (typeof data.lesson_id === 'string' && data.lesson_id.trim()) {
    return `/lessons/${data.lesson_id.trim()}`;
  }
  if (typeof data.course_id === 'string' && data.course_id.trim()) {
    return ROUTES.courses;
  }
  if (typeof data.presentation_id === 'string' && data.presentation_id.trim()) {
    return `/presentation/${data.presentation_id.trim()}`;
  }
  return ROUTES.notifications;
}

/**
 * Subscribe to notification tap responses (cold launch + foreground/background)
 * and route to the target screen once the user is authenticated.
 */
export function useNotificationDeepLinks(isAuthenticated: boolean): void {
  useEffect(() => {
    if (!isAuthenticated) return;
    const mod = loadNotifications();
    if (!mod) return;

    let cancelled = false;
    void initNotificationsChannel();

    mod
      .getLastNotificationResponseAsync?.()
      .then((response) => {
        if (cancelled || !response) return;
        const data = response.notification?.request?.content?.data as
          | Record<string, unknown>
          | undefined;
        if (data && Object.keys(data).length > 0) {
          navigatePush(routeForNotificationData(data));
        }
      })
      .catch(() => undefined);

    const sub = mod.addNotificationResponseReceivedListener((response) => {
      const data = response.notification?.request?.content?.data as
        | Record<string, unknown>
        | undefined;
      navigatePush(routeForNotificationData(data));
    });

    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [isAuthenticated]);
}
