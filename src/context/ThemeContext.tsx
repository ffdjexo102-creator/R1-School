'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Theme as AstryxTheme } from '@astryxdesign/core/theme';
import {
  APP_THEME_LIST,
  DEFAULT_APP_THEME_ID,
  DEFAULT_THEME_MODE,
  isAppThemeId,
  isThemeMode,
  resolveThemeScheme,
  THEME_ID_STORAGE_KEY,
  THEME_MODE_STORAGE_KEY,
  type AppThemeDefinition,
  type AppThemeId,
  type ResolvedScheme,
  type ThemeMode,
} from '@/lib/theme/themes';
import { getAstryxTheme } from '@/lib/theme/astryx-themes';

interface ThemeContextType {
  /** Concrete resolved color scheme currently applied (`'light' | 'dark'`). */
  theme: ResolvedScheme;
  /** Selected appearance mode (`'light' | 'dark' | 'system'`). */
  mode: ThemeMode;
  /** Selected global application theme identity (`'saffron' | 'sky-day' | 'sky-night' | 'monochrome' | 'green' | 'red'`). */
  themeId: AppThemeId;
  toggleTheme: () => void;
  setTheme: (next: ThemeMode) => void;
  setMode: (next: ThemeMode) => void;
  setThemeId: (next: AppThemeId) => void;
  availableThemes: readonly AppThemeDefinition[];
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function readStoredMode(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_MODE_STORAGE_KEY);
    return isThemeMode(raw) ? raw : DEFAULT_THEME_MODE;
  } catch {
    return DEFAULT_THEME_MODE;
  }
}

function readStoredThemeId(): AppThemeId {
  try {
    const raw = window.localStorage.getItem(THEME_ID_STORAGE_KEY);
    return isAppThemeId(raw) ? raw : DEFAULT_APP_THEME_ID;
  } catch {
    return DEFAULT_APP_THEME_ID;
  }
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function applyDocumentTheme(themeId: AppThemeId, scheme: ResolvedScheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.r1Palette = themeId;
  root.dataset.astryxTheme = `r1-${themeId}`;
  root.dataset.theme = scheme;
  if (scheme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.style.colorScheme = scheme;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(DEFAULT_THEME_MODE);
  const [themeId, setThemeIdState] = useState<AppThemeId>(DEFAULT_APP_THEME_ID);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(false);

  useEffect(() => {
    const storedMode = readStoredMode();
    const storedId = readStoredThemeId();
    const prefersDark = getSystemPrefersDark();
    setModeState(storedMode);
    setThemeIdState(storedId);
    setSystemPrefersDark(prefersDark);
    applyDocumentTheme(storedId, resolveThemeScheme(storedMode, prefersDark));

    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (evt: MediaQueryListEvent) => {
      setSystemPrefersDark(Boolean(evt.matches));
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  const resolvedTheme = resolveThemeScheme(mode, systemPrefersDark);

  useEffect(() => {
    applyDocumentTheme(themeId, resolvedTheme);
  }, [themeId, resolvedTheme]);

  const setMode = useCallback(
    (next: ThemeMode) => {
      const normalized = isThemeMode(next) ? next : DEFAULT_THEME_MODE;
      setModeState(normalized);
      try {
        window.localStorage.setItem(THEME_MODE_STORAGE_KEY, normalized);
      } catch {
        /* ignore storage error */
      }
      applyDocumentTheme(themeId, resolveThemeScheme(normalized, systemPrefersDark));
    },
    [themeId, systemPrefersDark],
  );

  const setThemeId = useCallback(
    (next: AppThemeId) => {
      const normalized = isAppThemeId(next) ? next : DEFAULT_APP_THEME_ID;
      setThemeIdState(normalized);
      try {
        window.localStorage.setItem(THEME_ID_STORAGE_KEY, normalized);
      } catch {
        /* ignore storage error */
      }
      applyDocumentTheme(normalized, resolvedTheme);
    },
    [resolvedTheme],
  );

  const toggleTheme = useCallback(() => {
    setMode(resolvedTheme === 'light' ? 'dark' : 'light');
  }, [resolvedTheme, setMode]);

  const astryxTheme = getAstryxTheme(themeId);

  return (
    <ThemeContext.Provider
      value={{
        theme: resolvedTheme,
        mode,
        themeId,
        toggleTheme,
        setTheme: setMode,
        setMode,
        setThemeId,
        availableThemes: APP_THEME_LIST,
      }}
    >
      <AstryxTheme theme={astryxTheme} mode={resolvedTheme}>
        {children}
      </AstryxTheme>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
