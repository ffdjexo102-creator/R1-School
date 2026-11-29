/**
 * Jest setup — deterministic mocks for the native/Expo modules the unit suite
 * touches. Tests assert pure behaviour (chunking, URL building, error mapping,
 * route policy, catalogue completeness), so the mocks only need to satisfy the
 * import graph, not simulate a device.
 *
 * `jest` is imported from `@jest/globals` rather than relied on as a global so
 * the file typechecks without `@types/jest` being present.
 */

import { jest } from '@jest/globals';

// SecureStore backs the session storage adapter. The stub is a real in-memory
// keystore (not a null-returning no-op) so the adapter's chunk/join/cleanup
// behaviour can be exercised end-to-end.
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    __store: store,
    getItemAsync: jest.fn(async (key: string) => (store.has(key) ? (store.get(key) as string) : null)),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
  };
});

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => () => undefined),
  fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));

jest.mock('expo-localization', () => ({
  getLocales: jest.fn(() => [{ languageTag: 'en-US', languageCode: 'en' }]),
}));

jest.mock('expo-notifications', () => ({
  AndroidImportance: { MIN: 1, LOW: 2, DEFAULT: 3, HIGH: 4, MAX: 5 },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({
    granted: false,
    status: 'undetermined',
    canAskAgain: true,
  })),
  requestPermissionsAsync: jest.fn(async () => ({
    granted: false,
    status: 'denied',
    canAskAgain: false,
  })),
  scheduleNotificationAsync: jest.fn(async () => 'notif-1'),
  setBadgeCountAsync: jest.fn(async () => true),
  getExpoPushTokenAsync: jest.fn(async () => ({
    type: 'expo',
    data: 'ExponentPushToken[test-token-12345678]',
  })),
  addPushTokenListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponseAsync: jest.fn(async () => null),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(async () => true),
  getStringAsync: jest.fn(async () => ''),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

// The Supabase client is never constructed in these tests, but its module graph
// imports the URL polyfill; a no-op keeps the import side-effect-free.
jest.mock('react-native-url-polyfill/auto', () => ({}), { virtual: true });