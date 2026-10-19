/**
 * Theme provider — light, dark, or follow the system.
 *
 * The desktop product ships both a light and a dark theme and defaults to the
 * device's `prefers-color-scheme` (see src/context/ThemeContext.tsx). The phone
 * mirrors that behaviour and adds an explicit "system" preference, which is the
 * native convention. Resolution is pure (`resolveTheme`) so it can be unit
 * tested without rendering anything.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import * as SystemUI from 'expo-system-ui';

import { PREF_KEYS, readPref, writePref } from '@/lib/storage/prefs';
import { lightTheme, darkTheme, themes, type Theme } from '@/design/tokens';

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
  /** The resolved theme object — read colours from here. */
  theme: Theme;
  /** What the user chose. */
  preference: ThemePreference;
  /** The scheme actually in effect. */
  scheme: ColorScheme;
  setPreference: (next: ThemePreference) => void;
  /** Flip to the opposite of what is currently shown. */
  toggle: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');

  // Hydrate the stored preference once, after the first paint. Until then the
  // system scheme applies, which is exactly what a fresh install should show.
  useEffect(() => {
    let cancelled = false;
    readPref(PREF_KEYS.theme).then((stored) => {
      if (!cancelled && isThemePreference(stored)) setPreferenceState(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const scheme = resolveTheme(preference, systemScheme);
  const theme = themes[scheme];

  // Paint the native root view to match, so there is no white flash behind
  // translucent navigation bars when the app is dark.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.background).catch(() => {
      /* not supported on every platform — purely cosmetic */
    });
  }, [theme.background]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    void writePref(PREF_KEYS.theme, next);
  }, []);

  const toggle = useCallback(() => {
    setPreference(scheme === 'dark' ? 'light' : 'dark');
  }, [scheme, setPreference]);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, preference, scheme, setPreference, toggle }),
    [theme, preference, scheme, setPreference, toggle],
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