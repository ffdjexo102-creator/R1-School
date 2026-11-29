import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Platform } from 'react-native';

import { PREF_KEYS } from '@/lib/storage/prefs';

import {
  DEFAULT_NOTIFICATION_PREFERENCES,
} from '../local';
import {
  isValidExpoPushToken,
  obtainExpoPushToken,
  registerPushDeviceForUser,
  resolveEasProjectId,
  subscribeToPushTokenRefresh,
  syncNotificationPreferencesToBackend,
  unregisterPushDeviceForUser,
} from '../push-registration';

const mockRpc = jest.fn<(...args: unknown[]) => Promise<{ error: unknown }>>();
const mockUpsert = jest.fn<(...args: unknown[]) => Promise<{ error: unknown }>>();
const mockDeleteEq1 = jest.fn<(...args: unknown[]) => { eq: jest.Mock }>();
const mockSettingsMaybeSingle = jest.fn<() => Promise<{ data: unknown }>>();

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    deviceName: 'Pixel 8 Pro',
    expoConfig: {
      extra: {
        eas: {
          projectId: 'eas-proj-12345',
        },
      },
    },
  },
}));

jest.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (table: string) => {
      if (table === 'devices') {
        return {
          upsert: (...args: unknown[]) => mockUpsert(...args),
          delete: () => ({
            eq: (...args: unknown[]) => mockDeleteEq1(...args),
          }),
        };
      }
      if (table === 'settings') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => mockSettingsMaybeSingle(),
            }),
          }),
          upsert: (...args: unknown[]) => mockUpsert(...args),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  }),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const NotificationsMock = require('expo-notifications') as {
  getPermissionsAsync: jest.Mock<() => Promise<{ granted: boolean }>>;
  getExpoPushTokenAsync: jest.Mock<(opts: { projectId: string }) => Promise<{ data: string }>>;
  addPushTokenListener: jest.Mock<(cb: (token: { type: string; data: string }) => void) => { remove: jest.Mock }>;
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  NotificationsMock.getPermissionsAsync.mockResolvedValue({ granted: true });
  NotificationsMock.getExpoPushTokenAsync.mockResolvedValue({
    data: 'ExponentPushToken[android-device-token-1]',
  });
  mockRpc.mockResolvedValue({ error: null });
  mockUpsert.mockResolvedValue({ error: null });
  mockSettingsMaybeSingle.mockResolvedValue({ data: { preferences: { theme: 'green' } } });
  const eq2 = jest.fn(async () => ({ error: null }));
  mockDeleteEq1.mockReturnValue({ eq: eq2 });
});

describe('Expo push token registration & lifecycle', () => {
  it('validates Expo push token format and resolves EAS projectId', () => {
    expect(isValidExpoPushToken('ExponentPushToken[valid-123]')).toBe(true);
    expect(isValidExpoPushToken('ExpoPushToken[valid-456]')).toBe(true);
    expect(isValidExpoPushToken('invalid-token')).toBe(false);
    expect(resolveEasProjectId()).toBe('eas-proj-12345');
  });

  it('refuses token acquisition when OS notification permission is denied', async () => {
    NotificationsMock.getPermissionsAsync.mockResolvedValueOnce({ granted: false });
    const res = await obtainExpoPushToken();
    expect(res).toEqual({ token: null, reason: 'permission_denied' });
    expect(NotificationsMock.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('registers ExpoPushToken via atomic RPC, deduplicates repeat calls, and handles account switch & logout', async () => {
    const first = await registerPushDeviceForUser('user-A');
    expect(first).toEqual({
      ok: true,
      token: 'ExponentPushToken[android-device-token-1]',
    });
    expect(mockRpc).toHaveBeenCalledWith('register_device_token', {
      p_token: 'ExponentPushToken[android-device-token-1]',
      p_device_type: 'android',
      p_device_name: 'Pixel 8 Pro',
    });

    // Repeat call for same user & token skips redundant RPC
    mockRpc.mockClear();
    const second = await registerPushDeviceForUser('user-A');
    expect(second.ok).toBe(true);
    expect(mockRpc).not.toHaveBeenCalled();

    // Switching to user-B forces re-association under user-B
    const switched = await registerPushDeviceForUser('user-B');
    expect(switched.ok).toBe(true);
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem(PREF_KEYS.expoPushTokenUserId)).toBe('user-B');

    // Logout removes association via unregister_device_token and clears local keys
    await unregisterPushDeviceForUser('user-B');
    expect(mockRpc).toHaveBeenCalledWith('unregister_device_token', {
      p_token: 'ExponentPushToken[android-device-token-1]',
    });
    expect(await AsyncStorage.getItem(PREF_KEYS.expoPushToken)).toBeNull();
  });

  it('falls back to table upsert if register_device_token RPC is not deployed yet', async () => {
    mockRpc.mockResolvedValueOnce({ error: { code: 'PGRST202', message: 'function not found' } });

    const res = await registerPushDeviceForUser('user-fallback');
    expect(res.ok).toBe(true);
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-fallback',
        fcm_token: 'ExponentPushToken[android-device-token-1]',
        device_type: 'android',
      }),
      { onConflict: 'user_id,fcm_token' },
    );
  });

  it('re-registers when push token rotates via addPushTokenListener', async () => {
    let listener: ((tok: { type: string; data: string }) => void) | undefined;
    NotificationsMock.addPushTokenListener.mockImplementationOnce((cb) => {
      listener = cb;
      return { remove: jest.fn() };
    });

    const onRegistered = jest.fn();
    const unsub = subscribeToPushTokenRefresh('user-rot', onRegistered);

    NotificationsMock.getExpoPushTokenAsync.mockResolvedValueOnce({
      data: 'ExponentPushToken[rotated-new-token-99]',
    });
    const emit = listener as ((tok: { type: string; data: string }) => void) | undefined;
    emit?.({ type: 'android', data: 'raw-fcm-token-ignored' });

    await new Promise((r) => setTimeout(r, 20));
    expect(mockRpc).toHaveBeenCalledWith(
      'register_device_token',
      expect.objectContaining({
        p_token: 'ExponentPushToken[rotated-new-token-99]',
      }),
    );
    expect(onRegistered).toHaveBeenCalledWith('ExponentPushToken[rotated-new-token-99]');
    unsub();
  });

  it('synchronizes notification mute & category settings to public.settings', async () => {
    await syncNotificationPreferencesToBackend('user-prefs', {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      enabled: true,
      muted: false,
      categories: {
        messages: true,
        community: false,
        academic: true,
        system: true,
      },
    });

    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-prefs',
        notification_enabled: true,
        preferences: expect.objectContaining({
          theme: 'green',
          notifications: expect.objectContaining({
            muted: false,
            categories: expect.objectContaining({ community: false }),
          }),
        }),
      }),
      { onConflict: 'user_id' },
    );
  });
});
