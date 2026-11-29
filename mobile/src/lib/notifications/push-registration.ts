/**
 * Expo Push Token registration, rotation, logout cleanup, and backend
 * preference synchronization for R1 University Android/iOS.
 */

import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { PREF_KEYS, readPref, writePref } from '@/lib/storage/prefs';
import { getSupabaseClient } from '@/lib/supabase/client';
import type { NotificationPreferences } from './local';

const EXPO_TOKEN_RE = /^(ExponentPushToken|ExpoPushToken)\[[^\s\]]{6,200}\]$/;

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

export function isValidExpoPushToken(token: unknown): token is string {
  if (typeof token !== 'string') return false;
  const trimmed = token.trim();
  return trimmed.length <= 255 && EXPO_TOKEN_RE.test(trimmed);
}

/** Resolve EAS Project ID from Expo config/manifest or env without fabricating one. */
export function resolveEasProjectId(): string | null {
  const fromExtra = (Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined)
    ?.eas?.projectId;
  if (typeof fromExtra === 'string' && fromExtra.trim()) return fromExtra.trim();

  const fromEasConfig = (Constants as unknown as { easConfig?: { projectId?: unknown } })
    ?.easConfig?.projectId;
  if (typeof fromEasConfig === 'string' && fromEasConfig.trim()) return fromEasConfig.trim();

  const fromEnv = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.trim();

  return null;
}

export type ObtainTokenReason =
  | 'web'
  | 'permission_denied'
  | 'missing_project_id'
  | 'unavailable'
  | 'invalid_token'
  | 'error';

export async function obtainExpoPushToken(): Promise<{
  token: string | null;
  reason?: ObtainTokenReason;
}> {
  if (Platform.OS === 'web') return { token: null, reason: 'web' };
  const mod = loadNotifications();
  if (!mod || typeof mod.getExpoPushTokenAsync !== 'function') {
    return { token: null, reason: 'unavailable' };
  }

  try {
    const perms = await mod.getPermissionsAsync();
    if (!perms.granted) {
      return { token: null, reason: 'permission_denied' };
    }

    const projectId = resolveEasProjectId();
    if (!projectId) {
      return { token: null, reason: 'missing_project_id' };
    }

    const result = await mod.getExpoPushTokenAsync({ projectId });
    const rawToken = typeof result?.data === 'string' ? result.data.trim() : '';
    if (!isValidExpoPushToken(rawToken)) {
      return { token: null, reason: 'invalid_token' };
    }
    return { token: rawToken };
  } catch {
    return { token: null, reason: 'error' };
  }
}

function getDeviceName(): string | null {
  const raw =
    (Constants as unknown as { deviceName?: unknown }).deviceName ??
    (Platform.OS === 'android' ? 'Android Device' : 'iOS Device');
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 100);
  return trimmed || null;
}

export async function registerPushDeviceForUser(
  userId: string,
  options?: { force?: boolean; tokenOverride?: string },
): Promise<{ ok: boolean; token?: string; reason?: string }> {
  if (!userId) return { ok: false, reason: 'unauthenticated' };

  let token: string | null = options?.tokenOverride?.trim() ?? null;
  if (token) {
    if (!isValidExpoPushToken(token)) return { ok: false, reason: 'invalid_token' };
  } else {
    const acquired = await obtainExpoPushToken();
    if (!acquired.token) return { ok: false, reason: acquired.reason };
    token = acquired.token;
  }

  const [prevToken, prevUserId] = await Promise.all([
    readPref(PREF_KEYS.expoPushToken),
    readPref(PREF_KEYS.expoPushTokenUserId),
  ]);

  if (!options?.force && prevToken === token && prevUserId === userId) {
    return { ok: true, token };
  }

  const supabase = getSupabaseClient();
  const deviceType = Platform.OS === 'ios' || Platform.OS === 'web' ? Platform.OS : 'android';
  const deviceName = getDeviceName();

  try {
    const { error: rpcError } = await supabase.rpc('register_device_token', {
      p_token: token,
      p_device_type: deviceType,
      p_device_name: deviceName,
    });

    if (rpcError) {
      const code = (rpcError as { code?: string }).code;
      // Fallback for databases where migration RPC has not yet been applied
      if (code === 'PGRST202' || code === '42883') {
        if (prevUserId && prevUserId !== userId) {
          await supabase
            .from('devices')
            .delete()
            .eq('user_id', prevUserId)
            .eq('fcm_token', token);
        }
        const { error: upsertError } = await supabase.from('devices').upsert(
          {
            user_id: userId,
            fcm_token: token,
            device_type: deviceType,
            device_name: deviceName,
            last_active_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,fcm_token' },
        );
        if (upsertError) return { ok: false, reason: upsertError.message };
      } else {
        return { ok: false, reason: rpcError.message };
      }
    }

    await Promise.all([
      writePref(PREF_KEYS.expoPushToken, token),
      writePref(PREF_KEYS.expoPushTokenUserId, userId),
    ]);
    return { ok: true, token };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : 'registration_failed' };
  }
}

export async function unregisterPushDeviceForUser(userId?: string | null): Promise<void> {
  const token = await readPref(PREF_KEYS.expoPushToken);
  await Promise.all([
    writePref(PREF_KEYS.expoPushToken, null),
    writePref(PREF_KEYS.expoPushTokenUserId, null),
  ]);
  if (!token) return;

  const supabase = getSupabaseClient();
  try {
    const { error: rpcError } = await supabase.rpc('unregister_device_token', {
      p_token: token,
    });
    if (rpcError) {
      let del = supabase.from('devices').delete().eq('fcm_token', token);
      if (userId) del = del.eq('user_id', userId);
      await del;
    }
  } catch {
    /* best-effort cleanup during logout */
  }
}

export function subscribeToPushTokenRefresh(
  userId: string,
  onRegistered?: (token: string) => void,
): () => void {
  const mod = loadNotifications();
  if (!mod || typeof mod.addPushTokenListener !== 'function') {
    return () => undefined;
  }
  const sub = mod.addPushTokenListener((deviceToken) => {
    const raw = typeof deviceToken?.data === 'string' ? deviceToken.data.trim() : '';
    const args = isValidExpoPushToken(raw)
      ? { force: true, tokenOverride: raw }
      : { force: true };
    void registerPushDeviceForUser(userId, args).then((res) => {
      if (res.ok && res.token) onRegistered?.(res.token);
    });
  });
  return () => {
    sub.remove();
  };
}

/** Persist push notification enablement/mute/categories to `public.settings` for backend filtering. */
export async function syncNotificationPreferencesToBackend(
  userId: string,
  prefs: NotificationPreferences,
): Promise<void> {
  if (!userId) return;
  const supabase = getSupabaseClient();
  try {
    const { data: existing } = await supabase
      .from('settings')
      .select('preferences')
      .eq('user_id', userId)
      .maybeSingle();

    const prevPrefs =
      existing?.preferences && typeof existing.preferences === 'object'
        ? (existing.preferences as Record<string, unknown>)
        : {};

    await supabase.from('settings').upsert(
      {
        user_id: userId,
        notification_enabled: prefs.enabled && !prefs.muted,
        preferences: {
          ...prevPrefs,
          notifications: {
            muted: prefs.muted,
            inAppBanners: prefs.inAppBanners,
            categories: prefs.categories,
          },
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );
  } catch {
    /* local preferences remain active even if offline */
  }
}
