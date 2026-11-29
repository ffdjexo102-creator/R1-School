/**
 * Local user preferences (non-secret).
 *
 * Secrets and the Supabase session live in `expo-secure-store` (see
 * `src/lib/supabase/auth-storage.ts`). Everything a user simply *chose* — theme
 * preference, interface language — lives here in AsyncStorage, which is fast,
 * unencrypted and safe for these values.
 *
 * Storage keys deliberately match the desktop product (`r1_school_theme`,
 * `r1-locale`) so a user's choice carries the same name across surfaces.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

export const PREF_KEYS = {
  theme: 'r1_school_theme',
  themePalette: 'r1_school_theme_palette',
  locale: 'r1-locale',
  onboardingTipsSeen: 'r1.mobile.tipsSeen',
  notificationsEnabled: 'r1.mobile.notificationsEnabled',
  notificationPrefs: 'r1.mobile.notificationPrefs',
  expoPushToken: 'r1.mobile.expoPushToken',
  expoPushTokenUserId: 'r1.mobile.expoPushTokenUserId',
  labFavorites: 'r1.mobile.labFavorites',
} as const;

export type PrefKey = (typeof PREF_KEYS)[keyof typeof PREF_KEYS];

export async function readPref(key: PrefKey): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    // A storage failure must never break startup; fall back to "unset".
    return null;
  }
}

export async function writePref(key: PrefKey, value: string | null): Promise<void> {
  try {
    if (value === null) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, value);
  } catch {
    /* preference is best-effort: the in-memory value still applies */
  }
}