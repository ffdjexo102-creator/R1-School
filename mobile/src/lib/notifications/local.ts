/**
 * Native Android/iOS local notification integration via `expo-notifications`.
 *
 * Strictly guarded so web and Jest test environments degrade cleanly without
 * crashing if native modules are unavailable. Remote terminated-app push
 * notifications still require an external Firebase/FCM `google-services.json`
 * + FCM v1 credentials / EAS Push setup; while active, live Supabase Realtime
 * events trigger Android channel-routed local notifications and in-app banners.
 */

import { useEffect } from 'react';
import { Platform } from 'react-native';

import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import { PREF_KEYS, readPref, writePref } from '@/lib/storage/prefs';
import { markNotificationRead } from '@/lib/supabase/notifications';

export const R1_ANDROID_CHANNELS = {
  updates: 'r1-updates',
  messages: 'r1-messages',
  community: 'r1-community',
  academic: 'r1-academic',
} as const;

export const R1_ANDROID_CHANNEL_ID = R1_ANDROID_CHANNELS.updates;

export type NotificationCategory = 'messages' | 'community' | 'academic' | 'system';

export type NotificationPermissionStatus = 'granted' | 'denied' | 'undetermined' | 'unavailable';

export interface NotificationPermissionState {
  granted: boolean;
  status: NotificationPermissionStatus;
  canAskAgain: boolean;
}

export interface NotificationPreferences {
  enabled: boolean;
  muted: boolean;
  inAppBanners: boolean;
  categories: Record<NotificationCategory, boolean>;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  enabled: false,
  muted: false,
  inAppBanners: true,
  categories: {
    messages: true,
    community: true,
    academic: true,
    system: true,
  },
};

export interface NotificationPreferencesPatch {
  enabled?: boolean;
  muted?: boolean;
  inAppBanners?: boolean;
  categories?: Partial<Record<NotificationCategory, boolean>>;
}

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
const presentedNotificationIds = new Set<string>();
const handledResponseIds = new Set<string>();
const MAX_TRACKED_IDS = 200;

function trackBoundedId(set: Set<string>, id: string): void {
  if (set.size >= MAX_TRACKED_IDS) {
    const oldest = set.values().next().value;
    if (typeof oldest === 'string') set.delete(oldest);
  }
  set.add(id);
}

/** Reset module-level configuration/deduplication state (used in Jest tests). */
export function resetNotificationRuntimeForTests(): void {
  channelConfigured = false;
  presentedNotificationIds.clear();
  handledResponseIds.clear();
}

/** Record an external/remote notification ID as presented so Realtime does not double-schedule it. */
export function markNotificationIdPresented(id: string | null | undefined): void {
  if (typeof id !== 'string') return;
  const trimmed = id.trim();
  if (trimmed) trackBoundedId(presentedNotificationIds, trimmed);
}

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
        shouldSetBadge: true,
      }),
    });
    if (Platform.OS === 'android') {
      const high = mod.AndroidImportance.HIGH ?? mod.AndroidImportance.DEFAULT ?? 4;
      const def = mod.AndroidImportance.DEFAULT ?? 3;
      await Promise.all([
        mod.setNotificationChannelAsync(R1_ANDROID_CHANNELS.messages, {
          name: 'Messages & Chat',
          importance: high,
          vibrationPattern: [0, 220, 140, 220],
        }),
        mod.setNotificationChannelAsync(R1_ANDROID_CHANNELS.community, {
          name: 'Community & Replies',
          importance: def,
          vibrationPattern: [0, 180, 120, 180],
        }),
        mod.setNotificationChannelAsync(R1_ANDROID_CHANNELS.academic, {
          name: 'Courses & Assessments',
          importance: def,
          vibrationPattern: [0, 200, 150, 200],
        }),
        mod.setNotificationChannelAsync(R1_ANDROID_CHANNELS.updates, {
          name: 'R1 University Updates',
          importance: def,
          vibrationPattern: [0, 200, 150, 200],
        }),
      ]);
    }
  } catch {
    /* ignore in unsupported runtimes */
  }
}

function normalizePreferences(
  raw: unknown,
  legacyEnabled: boolean,
): NotificationPreferences {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      enabled: legacyEnabled,
      categories: { ...DEFAULT_NOTIFICATION_PREFERENCES.categories },
    };
  }
  const obj = raw as Record<string, unknown>;
  const cats =
    obj.categories && typeof obj.categories === 'object'
      ? (obj.categories as Record<string, unknown>)
      : {};
  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : legacyEnabled,
    muted: typeof obj.muted === 'boolean' ? obj.muted : DEFAULT_NOTIFICATION_PREFERENCES.muted,
    inAppBanners:
      typeof obj.inAppBanners === 'boolean'
        ? obj.inAppBanners
        : DEFAULT_NOTIFICATION_PREFERENCES.inAppBanners,
    categories: {
      messages:
        typeof cats.messages === 'boolean'
          ? cats.messages
          : DEFAULT_NOTIFICATION_PREFERENCES.categories.messages,
      community:
        typeof cats.community === 'boolean'
          ? cats.community
          : DEFAULT_NOTIFICATION_PREFERENCES.categories.community,
      academic:
        typeof cats.academic === 'boolean'
          ? cats.academic
          : DEFAULT_NOTIFICATION_PREFERENCES.categories.academic,
      system:
        typeof cats.system === 'boolean'
          ? cats.system
          : DEFAULT_NOTIFICATION_PREFERENCES.categories.system,
    },
  };
}

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const [rawJson, legacyRaw] = await Promise.all([
    readPref(PREF_KEYS.notificationPrefs),
    readPref(PREF_KEYS.notificationsEnabled),
  ]);
  const legacyEnabled = legacyRaw === 'true';
  if (!rawJson) {
    return normalizePreferences(null, legacyEnabled);
  }
  try {
    return normalizePreferences(JSON.parse(rawJson), legacyEnabled);
  } catch {
    return normalizePreferences(null, legacyEnabled);
  }
}

export async function setNotificationPreferences(
  patch: NotificationPreferencesPatch,
): Promise<NotificationPreferences> {
  const current = await getNotificationPreferences();
  const next: NotificationPreferences = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
    muted: typeof patch.muted === 'boolean' ? patch.muted : current.muted,
    inAppBanners:
      typeof patch.inAppBanners === 'boolean' ? patch.inAppBanners : current.inAppBanners,
    categories: {
      messages:
        typeof patch.categories?.messages === 'boolean'
          ? patch.categories.messages
          : current.categories.messages,
      community:
        typeof patch.categories?.community === 'boolean'
          ? patch.categories.community
          : current.categories.community,
      academic:
        typeof patch.categories?.academic === 'boolean'
          ? patch.categories.academic
          : current.categories.academic,
      system:
        typeof patch.categories?.system === 'boolean'
          ? patch.categories.system
          : current.categories.system,
    },
  };
  await Promise.all([
    writePref(PREF_KEYS.notificationPrefs, JSON.stringify(next)),
    writePref(PREF_KEYS.notificationsEnabled, next.enabled ? 'true' : 'false'),
  ]);
  return next;
}

export async function getNotificationsPreference(): Promise<boolean> {
  const prefs = await getNotificationPreferences();
  return prefs.enabled;
}

export async function setNotificationsPreference(enabled: boolean): Promise<void> {
  await setNotificationPreferences({ enabled });
}

function normalizePermissionResponse(res: unknown): NotificationPermissionState {
  if (!res || typeof res !== 'object') {
    return { granted: false, status: 'unavailable', canAskAgain: false };
  }
  const obj = res as { granted?: unknown; status?: unknown; canAskAgain?: unknown };
  const granted = Boolean(obj.granted);
  const status: NotificationPermissionStatus = granted
    ? 'granted'
    : obj.status === 'denied'
      ? 'denied'
      : 'undetermined';
  const canAskAgain =
    typeof obj.canAskAgain === 'boolean' ? obj.canAskAgain : status !== 'denied';
  return { granted, status, canAskAgain };
}

export async function getNotificationPermissionState(): Promise<NotificationPermissionState> {
  const mod = loadNotifications();
  if (!mod) return { granted: false, status: 'unavailable', canAskAgain: false };
  try {
    const res = await mod.getPermissionsAsync();
    return normalizePermissionResponse(res);
  } catch {
    return { granted: false, status: 'unavailable', canAskAgain: false };
  }
}

export async function requestNotificationPermissionState(): Promise<NotificationPermissionState> {
  const mod = loadNotifications();
  if (!mod) return { granted: false, status: 'unavailable', canAskAgain: false };
  try {
    const existing = normalizePermissionResponse(await mod.getPermissionsAsync());
    if (existing.granted) return existing;
    const requested = await mod.requestPermissionsAsync();
    return normalizePermissionResponse(requested);
  } catch {
    return { granted: false, status: 'unavailable', canAskAgain: false };
  }
}

export async function getNotificationPermissionGranted(): Promise<boolean> {
  const state = await getNotificationPermissionState();
  return state.granted;
}

export async function requestNotificationPermission(): Promise<boolean> {
  const state = await requestNotificationPermissionState();
  return state.granted;
}

function hasNonEmptyString(
  data: Record<string, unknown> | undefined | null,
  key: string,
): boolean {
  return Boolean(data && typeof data[key] === 'string' && String(data[key]).trim().length > 0);
}

/** Pure: classify a notification into one of the four R1 mobile categories. */
export function categorizeMobileNotification(
  type?: string | null,
  data?: Record<string, unknown> | null,
): NotificationCategory {
  if (hasNonEmptyString(data, 'room_id')) return 'messages';
  const normalizedType = (type ?? '').trim().toLowerCase();
  if (/(chat|message|\bdm\b|direct_message)/.test(normalizedType)) {
    return 'messages';
  }
  if (
    hasNonEmptyString(data, 'post_id') ||
    hasNonEmptyString(data, 'comment_id') ||
    hasNonEmptyString(data, 'report_id') ||
    /(comment|reply|community|post|report|teacher_response)/.test(normalizedType)
  ) {
    return 'community';
  }
  if (
    hasNonEmptyString(data, 'assessment_id') ||
    hasNonEmptyString(data, 'course_id') ||
    hasNonEmptyString(data, 'lesson_id') ||
    hasNonEmptyString(data, 'presentation_id') ||
    /(assessment|course|lesson|grade|quiz|exam|presentation|progress)/.test(normalizedType)
  ) {
    return 'academic';
  }
  return 'system';
}

export function channelIdForNotification(
  type?: string | null,
  data?: Record<string, unknown> | null,
): string {
  switch (categorizeMobileNotification(type, data)) {
    case 'messages':
      return R1_ANDROID_CHANNELS.messages;
    case 'community':
      return R1_ANDROID_CHANNELS.community;
    case 'academic':
      return R1_ANDROID_CHANNELS.academic;
    case 'system':
    default:
      return R1_ANDROID_CHANNELS.updates;
  }
}

/** Strip control chars, collapse whitespace, redact bearer/JWT tokens, and clamp length. */
export function sanitizeNotificationText(
  text: string | null | undefined,
  maxLen = 220,
): string {
  if (typeof text !== 'string') return '';
  const cleaned = text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim();
  if (maxLen <= 0 || cleaned.length <= maxLen) return cleaned;
  if (maxLen <= 3) return cleaned.slice(0, maxLen);
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}\u2026`;
}

export async function syncNotificationBadgeCount(unreadCount: number): Promise<void> {
  const mod = loadNotifications();
  if (!mod || typeof mod.setBadgeCountAsync !== 'function') return;
  try {
    const safeCount = Number.isFinite(unreadCount) ? Math.max(0, Math.floor(unreadCount)) : 0;
    await mod.setBadgeCountAsync(safeCount);
  } catch {
    /* badge updates are best-effort */
  }
}

export async function presentLocalNotification(input: {
  id?: string;
  title: string;
  body: string;
  type?: string;
  channelId?: string;
  data?: Record<string, unknown>;
}): Promise<boolean> {
  const mod = loadNotifications();
  if (!mod) return false;
  try {
    const dedupeId = typeof input.id === 'string' ? input.id.trim() : '';
    if (dedupeId && presentedNotificationIds.has(dedupeId)) {
      return false;
    }

    const prefs = await getNotificationPreferences();
    if (!prefs.enabled || prefs.muted) return false;
    const category = categorizeMobileNotification(input.type, input.data);
    if (!prefs.categories[category]) return false;

    const granted = await getNotificationPermissionGranted();
    if (!granted) return false;

    if (dedupeId) {
      trackBoundedId(presentedNotificationIds, dedupeId);
    }

    const channelId = input.channelId ?? channelIdForNotification(input.type, input.data);
    const safeTitle = sanitizeNotificationText(input.title, 120) || 'R1 University';
    const safeBody = sanitizeNotificationText(input.body, 220);

    await initNotificationsChannel();
    await mod.scheduleNotificationAsync({
      content: {
        title: safeTitle,
        body: safeBody,
        data: input.data ?? {},
        sound: 'default',
      },
      trigger: Platform.OS === 'android' ? { channelId } : null,
    });
    return true;
  } catch {
    return false;
  }
}

function safeIdSegment(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (
    trimmed.includes('..') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('?') ||
    trimmed.includes('#') ||
    trimmed.includes('://') ||
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

const SAFE_INTERNAL_ROUTE_PREFIXES = [
  '/chat',
  '/community',
  '/lessons',
  '/courses',
  '/assessments',
  '/presentation',
  '/presentations',
  '/notifications',
  '/progress',
  '/plans',
  '/settings',
  '/profile',
  '/r1tube',
  '/lab',
  '/staff',
] as const;

function sanitizeInternalRoute(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (
    trimmed.includes('://') ||
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return null;
  }
  const [pathOnly] = trimmed.split(/[?#]/, 1);
  const allowed = SAFE_INTERNAL_ROUTE_PREFIXES.some(
    (prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`),
  );
  return allowed ? trimmed : null;
}

/** Pure: map a notification data payload onto an internal Expo Router path safely. */
export function routeForNotificationData(
  data: Record<string, unknown> | undefined | null,
): string {
  if (!data) return ROUTES.notifications;

  const roomId = safeIdSegment(data.room_id);
  if (roomId) return `/chat/${roomId}`;

  const postId = safeIdSegment(data.post_id);
  if (postId) return `/community/${postId}`;

  const lessonId = safeIdSegment(data.lesson_id);
  if (lessonId) return `/lessons/${lessonId}`;

  const presentationId = safeIdSegment(data.presentation_id);
  if (presentationId) return `/presentation/${presentationId}`;

  const videoId = safeIdSegment(data.video_id);
  if (videoId) return `/r1tube/${videoId}`;

  if (safeIdSegment(data.assessment_id)) return ROUTES.assessments;
  if (safeIdSegment(data.course_id)) return ROUTES.courses;

  const internalRoute = sanitizeInternalRoute(data.route ?? data.path);
  if (internalRoute) return internalRoute;

  return ROUTES.notifications;
}

function handleTappedResponse(response: {
  notification?: {
    request?: {
      identifier?: string;
      content?: { data?: unknown };
    };
  };
} | null | undefined): void {
  if (!response) return;
  const identifier = response.notification?.request?.identifier;
  if (typeof identifier === 'string' && identifier) {
    if (handledResponseIds.has(identifier)) return;
    trackBoundedId(handledResponseIds, identifier);
  }
  const data = response.notification?.request?.content?.data as
    | Record<string, unknown>
    | undefined;
  if (!data || Object.keys(data).length === 0) return;

  const notificationId = safeIdSegment(data.notification_id);
  if (notificationId) {
    void markNotificationRead(notificationId).catch(() => undefined);
  }
  navigatePush(routeForNotificationData(data));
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
        handleTappedResponse(response);
      })
      .catch(() => undefined);

    const sub = mod.addNotificationResponseReceivedListener((response) => {
      handleTappedResponse(response);
    });

    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [isAuthenticated]);
}
