/**
 * Centralized NotificationProvider — single authenticated Supabase Realtime
 * listener for `public.notifications`, unread badge synchronization, OS
 * permission + preference state, and foreground in-app notification banners.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';

import { useAuth } from '@/lib/auth/AuthProvider';
import { useI18n } from '@/lib/i18n/provider';
import { useNetwork } from '@/lib/net/network';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToMyNotifications,
  type AppNotification,
} from '@/lib/supabase/notifications';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  categorizeMobileNotification,
  channelIdForNotification,
  getNotificationPermissionState,
  getNotificationPreferences,
  markNotificationIdPresented,
  presentLocalNotification,
  requestNotificationPermissionState,
  routeForNotificationData,
  setNotificationPreferences,
  syncNotificationBadgeCount,
  type NotificationPermissionState,
  type NotificationPreferences,
  type NotificationPreferencesPatch,
} from './local';
import {
  registerPushDeviceForUser,
  subscribeToPushTokenRefresh,
  syncNotificationPreferencesToBackend,
} from './push-registration';

const DEFAULT_PERMISSION_STATE: NotificationPermissionState = {
  granted: false,
  status: 'undetermined',
  canAskAgain: true,
};

const BANNER_AUTO_DISMISS_MS = 5000;

export interface NotificationsContextValue {
  items: AppNotification[];
  unreadCount: number;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  preferences: NotificationPreferences;
  permission: NotificationPermissionState;
  activeBanner: AppNotification | null;
  refresh: (options?: { silent?: boolean }) => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  openNotification: (item: AppNotification) => Promise<void>;
  dismissBanner: () => void;
  updatePreferences: (patch: NotificationPreferencesPatch) => Promise<NotificationPreferences>;
  requestPermission: () => Promise<NotificationPermissionState>;
  refreshPermission: () => Promise<NotificationPermissionState>;
}

const NotificationsContext = createContext<NotificationsContextValue | undefined>(undefined);

function mergeInsertedNotification(
  existing: AppNotification[],
  inserted: AppNotification,
): AppNotification[] {
  const withoutDup = existing.filter((row) => row.id !== inserted.id);
  return [inserted, ...withoutDup].slice(0, 60);
}

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { isOnline } = useNetwork();
  const { t } = useI18n();
  const userId = user?.id ?? null;

  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFERENCES,
  );
  const [permission, setPermission] = useState<NotificationPermissionState>(
    DEFAULT_PERMISSION_STATE,
  );
  const [activeBanner, setActiveBanner] = useState<AppNotification | null>(null);

  const prefsRef = useRef<NotificationPreferences>(preferences);
  prefsRef.current = preferences;
  const userIdRef = useRef<string | null>(userId);
  userIdRef.current = userId;
  const itemsCountRef = useRef(0);
  itemsCountRef.current = items.length;
  const tRef = useRef(t);
  tRef.current = t;
  const loadSeqRef = useRef(0);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasOfflineRef = useRef(false);

  const clearBannerTimer = useCallback(() => {
    if (bannerTimerRef.current) {
      clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
  }, []);

  const dismissBanner = useCallback(() => {
    clearBannerTimer();
    setActiveBanner(null);
  }, [clearBannerTimer]);

  const showBanner = useCallback(
    (item: AppNotification) => {
      clearBannerTimer();
      setActiveBanner(item);
      bannerTimerRef.current = setTimeout(() => {
        bannerTimerRef.current = null;
        setActiveBanner(null);
      }, BANNER_AUTO_DISMISS_MS);
    },
    [clearBannerTimer],
  );

  useEffect(() => clearBannerTimer, [clearBannerTimer]);

  const refreshPermission = useCallback(async (): Promise<NotificationPermissionState> => {
    const next = await getNotificationPermissionState();
    setPermission(next);
    return next;
  }, []);

  const loadNotifications = useCallback(
    async (options?: { silent?: boolean }) => {
      const activeUserId = userIdRef.current;
      if (!activeUserId) {
        setItems([]);
        setError(null);
        setLoading(false);
        setRefreshing(false);
        void syncNotificationBadgeCount(0);
        return;
      }

      const seq = ++loadSeqRef.current;
      const hadItems = itemsCountRef.current > 0;
      if (!options?.silent) {
        if (hadItems) setRefreshing(true);
        else setLoading(true);
      }

      try {
        const fetched = await getMyNotifications(activeUserId, 50);
        if (loadSeqRef.current !== seq || userIdRef.current !== activeUserId) return;
        setItems(fetched);
        setError(null);
        const count = fetched.filter((n) => !n.is_read).length;
        void syncNotificationBadgeCount(count);
      } catch {
        if (loadSeqRef.current !== seq || userIdRef.current !== activeUserId) return;
        setError(tRef.current('notifications.loadFailed'));
      } finally {
        if (loadSeqRef.current === seq) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getNotificationPreferences(), getNotificationPermissionState()]).then(
      ([storedPrefs, permState]) => {
        if (cancelled) return;
        setPreferences(storedPrefs);
        prefsRef.current = storedPrefs;
        setPermission(permState);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!userId) {
      setItems([]);
      setError(null);
      setLoading(false);
      setRefreshing(false);
      dismissBanner();
      void syncNotificationBadgeCount(0);
      return;
    }

    setLoading(true);
    void loadNotifications({ silent: false });

    const channel = subscribeToMyNotifications(userId, (inserted) => {
      if (inserted) {
        setItems((prev) => {
          const next = mergeInsertedNotification(prev, inserted);
          void syncNotificationBadgeCount(next.filter((n) => !n.is_read).length);
          return next;
        });

        const currentPrefs = prefsRef.current;
        const category = categorizeMobileNotification(inserted.type, inserted.data);
        const categoryAllowed = currentPrefs.categories[category];

        if (!currentPrefs.muted && categoryAllowed) {
          void presentLocalNotification({
            id: inserted.id,
            title: inserted.title,
            body: inserted.body,
            type: inserted.type,
            channelId: channelIdForNotification(inserted.type, inserted.data),
            data: { ...inserted.data, notification_id: inserted.id },
          });
          if (currentPrefs.inAppBanners) {
            showBanner(inserted);
          }
        }
      } else {
        void loadNotifications({ silent: true });
      }
    });

    return () => {
      void channel?.unsubscribe?.();
    };
  }, [userId, dismissBanner, loadNotifications, showBanner]);

  useEffect(() => {
    if (!userId || !permission.granted || !preferences.enabled) return;
    void registerPushDeviceForUser(userId);
    const stopTokenRefresh = subscribeToPushTokenRefresh(userId);
    return () => {
      stopTokenRefresh();
    };
  }, [userId, permission.granted, preferences.enabled]);

  useEffect(() => {
    if (!userId || Platform.OS === 'web') return;
    let mod: typeof import('expo-notifications') | null = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      mod = require('expo-notifications') as typeof import('expo-notifications');
    } catch {
      return;
    }
    if (!mod || typeof mod.addNotificationReceivedListener !== 'function') return;
    const sub = mod.addNotificationReceivedListener((event) => {
      const data = event?.request?.content?.data as Record<string, unknown> | undefined;
      const incomingId =
        typeof data?.notification_id === 'string' ? data.notification_id : undefined;
      if (incomingId) markNotificationIdPresented(incomingId);
      void loadNotifications({ silent: true });
    });
    return () => {
      sub.remove();
    };
  }, [userId, loadNotifications]);

  useEffect(() => {
    const subscription = AppState?.addEventListener?.('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        void refreshPermission().then((nextPerm) => {
          if (userIdRef.current && nextPerm.granted && prefsRef.current.enabled) {
            void registerPushDeviceForUser(userIdRef.current);
          }
        });
        if (userIdRef.current) {
          void loadNotifications({ silent: true });
        }
      }
    });
    return () => {
      subscription?.remove?.();
    };
  }, [loadNotifications, refreshPermission]);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      return;
    }
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      if (userIdRef.current) {
        void loadNotifications({ silent: true });
      }
    }
  }, [isOnline, loadNotifications]);

  const markRead = useCallback(async (id: string) => {
    if (!id) return;
    setItems((prev) => {
      const next = prev.map((row) => (row.id === id ? { ...row, is_read: true } : row));
      void syncNotificationBadgeCount(next.filter((n) => !n.is_read).length);
      return next;
    });
    await markNotificationRead(id).catch(() => undefined);
  }, []);

  const markAllRead = useCallback(async () => {
    const activeUserId = userIdRef.current;
    if (!activeUserId) return;
    setItems((prev) => prev.map((row) => ({ ...row, is_read: true })));
    void syncNotificationBadgeCount(0);
    await markAllNotificationsRead(activeUserId).catch(() => undefined);
  }, []);

  const openNotification = useCallback(
    async (item: AppNotification) => {
      dismissBanner();
      if (!item.is_read && item.id) {
        await markRead(item.id);
      }
      const target = routeForNotificationData(item.data);
      if (target !== ROUTES.notifications) {
        navigatePush(target);
      }
    },
    [dismissBanner, markRead],
  );

  const updatePreferences = useCallback(
    async (patch: NotificationPreferencesPatch): Promise<NotificationPreferences> => {
      const merged = await setNotificationPreferences(patch);
      prefsRef.current = merged;
      setPreferences(merged);
      if (userIdRef.current) {
        void syncNotificationPreferencesToBackend(userIdRef.current, merged);
        if (merged.enabled && permission.granted) {
          void registerPushDeviceForUser(userIdRef.current);
        }
      }
      return merged;
    },
    [permission.granted],
  );

  const requestPermission = useCallback(async (): Promise<NotificationPermissionState> => {
    const state = await requestNotificationPermissionState();
    setPermission(state);
    if (state.granted && userIdRef.current) {
      void registerPushDeviceForUser(userIdRef.current, { force: true });
    }
    return state;
  }, []);

  const unreadCount = useMemo(
    () => items.filter((n) => !n.is_read).length,
    [items],
  );

  const value = useMemo<NotificationsContextValue>(
    () => ({
      items,
      unreadCount,
      loading,
      refreshing,
      error,
      preferences,
      permission,
      activeBanner,
      refresh: loadNotifications,
      markRead,
      markAllRead,
      openNotification,
      dismissBanner,
      updatePreferences,
      requestPermission,
      refreshPermission,
    }),
    [
      items,
      unreadCount,
      loading,
      refreshing,
      error,
      preferences,
      permission,
      activeBanner,
      loadNotifications,
      markRead,
      markAllRead,
      openNotification,
      dismissBanner,
      updatePreferences,
      requestPermission,
      refreshPermission,
    ],
  );

  return (
    <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a <NotificationsProvider>');
  }
  return ctx;
}

export function useOptionalNotifications(): NotificationsContextValue | null {
  return useContext(NotificationsContext) ?? null;
}
