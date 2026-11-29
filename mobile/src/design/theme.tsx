/**
 * Theme provider — 6 application themes (Saffron, Sky Day, Sky Night,
 * Monochrome, Green, Red) × independent Light / Dark / System appearance modes.
 *
 * Persisted cleanly to AsyncStorage via `PREF_KEYS.theme` (appearance mode)
 * and `PREF_KEYS.themePalette` (theme identity) across restarts.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import * as SystemUI from 'expo-system-ui';

import { PREF_KEYS, readPref, writePref } from '@/lib/storage/prefs';
import {
  APP_THEME_LIST,
  DEFAULT_APP_THEME_ID,
  darkTheme,
  isAppThemeId,
  lightTheme,
  resolveThemeTokens,
  type AppThemeId,
  type MobileThemePalettePair,
  type Theme,
} from '@/design/tokens';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ColorScheme = 'light' | 'dark';

/** Pure: which concrete scheme a preference resolves to for a given system scheme. */
export function resolveTheme(
  preference: ThemePreference,
  systemScheme: ColorScheme | null | undefined,
): ColorScheme {
  if (preference === 'light' || preference === 'dark') return preference;
  return systemScheme === 'dark' ? 'dark' : 'light';
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

interface ThemeContextValue {
  /** The resolved theme tokens — read colours from here. */
  theme: Theme;
  /** Selected global application theme identity. */
  themeId: AppThemeId;
  /** What appearance mode the user chose (`system | light | dark`). */
  preference: ThemePreference;
  /** The concrete color scheme actually in effect (`light | dark`). */
  scheme: ColorScheme;
  setThemeId: (next: AppThemeId) => void;
  setPreference: (next: ThemePreference) => void;
  /** Flip light/dark opposite of what is currently shown. */
  toggle: () => void;
  availableThemes: readonly MobileThemePalettePair[];
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [themeId, setThemeIdState] = useState<AppThemeId>(DEFAULT_APP_THEME_ID);

  useEffect(() => {
    let cancelled = false;
    Promise.all([readPref(PREF_KEYS.theme), readPref(PREF_KEYS.themePalette)]).then(
      ([storedMode, storedPalette]) => {
        if (cancelled) return;
        if (isThemePreference(storedMode)) setPreferenceState(storedMode);
        if (isAppThemeId(storedPalette)) setThemeIdState(storedPalette);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const scheme = resolveTheme(preference, systemScheme);
  const theme = resolveThemeTokens(themeId, scheme);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.background).catch(() => {
      /* not supported on every platform — purely cosmetic */
    });
  }, [theme.background]);

  const setPreference = useCallback((next: ThemePreference) => {
    const normalized = isThemePreference(next) ? next : 'system';
    setPreferenceState(normalized);
    void writePref(PREF_KEYS.theme, normalized);
  }, []);

  const setThemeId = useCallback((next: AppThemeId) => {
    const normalized = isAppThemeId(next) ? next : DEFAULT_APP_THEME_ID;
    setThemeIdState(normalized);
    void writePref(PREF_KEYS.themePalette, normalized);
  }, []);

  const toggle = useCallback(() => {
    setPreference(scheme === 'dark' ? 'light' : 'dark');
  }, [scheme, setPreference]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      themeId,
      preference,
      scheme,
      setThemeId,
      setPreference,
      toggle,
      availableThemes: APP_THEME_LIST,
    }),
    [theme, themeId, preference, scheme, setThemeId, setPreference, toggle],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within a <ThemeProvider>');
  return ctx;
}

/** Convenience for the common case of only needing colours. */
export function useThemeColors(): Theme {
  return useTheme().theme;
}

export { lightTheme, darkTheme };
