import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { themeFor, type Theme, type ThemeName } from './tokens';

const ThemeContext = createContext<Theme>(themeFor('light'));

export interface ThemeProviderProps {
  /** Force a theme (used by tests/QA); otherwise follow the OS setting. */
  forceTheme?: ThemeName;
  children: React.ReactNode;
}

export function ThemeProvider({ forceTheme, children }: ThemeProviderProps) {
  const system = useColorScheme();
  const theme = useMemo<Theme>(() => {
    if (forceTheme) return themeFor(forceTheme);
    return themeFor(system === 'dark' ? 'dark' : 'light');
  }, [forceTheme, system]);

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}