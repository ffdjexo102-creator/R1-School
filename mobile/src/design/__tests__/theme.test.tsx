/**
 * Global application theme system tests for Android:
 *  - All six named themes (saffron, sky-day, sky-night, monochrome, green, red)
 *    with Light and Dark token sets
 *  - Key symmetry, readable WCAG AA contrast, and AsyncStorage persistence
 */

import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { I18nProvider } from '@/lib/i18n/provider';
import { PREF_KEYS } from '@/lib/storage/prefs';
import SettingsScreen from '@/app/(app)/settings';

jest.mock('@/lib/auth/AuthProvider', () => ({
  useAuth: () => ({
    user: {
      id: 'user-theme-test',
      email: 'student@r1.edu',
      username: 'ada',
      roles: ['student'],
    },
  }),
}));

jest.mock('@/lib/net/network', () => ({
  useNetwork: () => ({ isOnline: true, isUnknown: false }),
}));

jest.mock('@/lib/routing/navigation', () => ({
  navigatePush: jest.fn(),
}));

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
import {
  APP_THEMES,
  APP_THEME_IDS,
  DEFAULT_APP_THEME_ID,
  resolveThemeTokens,
  type AppThemeId,
} from '../tokens';
import { ThemeProvider, useTheme, type ThemePreference } from '../theme';

function luminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function Harness() {
  const { theme, themeId, preference, scheme, setThemeId, setPreference } = useTheme();
  return (
    <View>
      <Text testID="theme-id">{themeId}</Text>
      <Text testID="pref">{preference}</Text>
      <Text testID="scheme">{scheme}</Text>
      <Text testID="bg">{theme.background}</Text>
      <Text testID="primary">{theme.primary}</Text>
      {APP_THEME_IDS.map((id: AppThemeId) => (
        <Pressable key={id} testID={`set-${id}`} onPress={() => setThemeId(id)} />
      ))}
      {(['system', 'light', 'dark'] as ThemePreference[]).map((m) => (
        <Pressable key={m} testID={`mode-${m}`} onPress={() => setPreference(m)} />
      ))}
    </View>
  );
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('Android six-theme token system', () => {
  it('defines matching non-empty keys and WCAG AA contrast for all six Light + Dark palettes', () => {
    expect([...APP_THEME_IDS]).toEqual([
      'saffron',
      'sky-day',
      'sky-night',
      'monochrome',
      'green',
      'red',
    ]);
    expect(DEFAULT_APP_THEME_ID).toBe('green');

    const referenceKeys = Object.keys(APP_THEMES.green.light).sort();
    for (const id of APP_THEME_IDS) {
      for (const scheme of ['light', 'dark'] as const) {
        const t = APP_THEMES[id][scheme];
        expect(Object.keys(t).sort()).toEqual(referenceKeys);
        expect(t.themeId).toBe(id);
        expect(t.scheme).toBe(scheme);
        expect(contrast(t.text, t.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.text, t.surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.primaryForeground, t.primary)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(scheme === 'dark' ? '#111111' : '#FFFFFF', t.danger)).toBeGreaterThanOrEqual(4.5);
      }
    }

    expect(resolveThemeTokens('invalid-id', 'dark').themeId).toBe('green');
  });

  it('switches themes and appearance modes live and persists across app restarts', async () => {
    const first = await render(
      <ThemeProvider>
        <Harness />
      </ThemeProvider>,
    );

    for (const id of APP_THEME_IDS) {
      await fireEvent.press(first.getByTestId(`set-${id}`));
      expect(first.getByTestId('theme-id').props.children).toBe(id);
    }

    await fireEvent.press(first.getByTestId('set-sky-night'));
    await fireEvent.press(first.getByTestId('mode-dark'));
    expect(first.getByTestId('scheme').props.children).toBe('dark');
    expect(first.getByTestId('bg').props.children).toBe(APP_THEMES['sky-night'].dark.background);

    await waitFor(async () => {
      expect(await AsyncStorage.getItem(PREF_KEYS.themePalette)).toBe('sky-night');
      expect(await AsyncStorage.getItem(PREF_KEYS.theme)).toBe('dark');
    });

    await first.unmount();

    const restarted = await render(
      <ThemeProvider>
        <Harness />
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(restarted.getByTestId('theme-id').props.children).toBe('sky-night');
      expect(restarted.getByTestId('pref').props.children).toBe('dark');
      expect(restarted.getByTestId('scheme').props.children).toBe('dark');
      expect(restarted.getByTestId('primary').props.children).toBe(APP_THEMES['sky-night'].dark.primary);
    });

    await restarted.unmount();
  });

  it('renders all six theme previews and Light/Dark/System controls in SettingsScreen and updates theme live', async () => {
    const view = await render(
      <SafeAreaProvider initialMetrics={SAFE_METRICS}>
        <ThemeProvider>
          <I18nProvider>
            <Harness />
            <SettingsScreen />
          </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    expect(await view.findByTestId('settings-palette-saffron')).toBeTruthy();
    for (const id of APP_THEME_IDS) {
      expect(view.getByTestId(`settings-palette-${id}`)).toBeTruthy();
    }
    expect(view.getByTestId('settings-mode-system')).toBeTruthy();
    expect(view.getByTestId('settings-mode-light')).toBeTruthy();
    expect(view.getByTestId('settings-mode-dark')).toBeTruthy();

    await fireEvent.press(view.getByTestId('settings-palette-red'));
    await fireEvent.press(view.getByTestId('settings-mode-dark'));

    await waitFor(() => {
      expect(view.getByTestId('theme-id').props.children).toBe('red');
      expect(view.getByTestId('scheme').props.children).toBe('dark');
      expect(view.getByTestId('primary').props.children).toBe(APP_THEMES.red.dark.primary);
      expect(view.getByTestId('settings-palette-red').props.accessibilityState).toEqual({
        selected: true,
      });
    });

    await fireEvent.press(view.getByTestId('settings-palette-saffron'));
    await fireEvent.press(view.getByTestId('settings-mode-light'));

    await waitFor(async () => {
      expect(view.getByTestId('theme-id').props.children).toBe('saffron');
      expect(view.getByTestId('scheme').props.children).toBe('light');
      expect(await AsyncStorage.getItem(PREF_KEYS.themePalette)).toBe('saffron');
      expect(await AsyncStorage.getItem(PREF_KEYS.theme)).toBe('light');
    });
  });
});
