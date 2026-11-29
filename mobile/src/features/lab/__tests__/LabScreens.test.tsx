import React from 'react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '@/design/theme';
import { I18nProvider } from '@/lib/i18n/provider';

import LabScreen from '../../../app/(app)/lab';
import LabSimulationScreen from '../../../app/(app)/lab/[simId]';

const mockNavigatePush = jest.fn<(route: string) => void>();
const mockInjectJavaScript = jest.fn<(script: string) => void>();
const mockStopLoading = jest.fn();
const mockOpenBrowserAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({}));
let mockSimId = 'ohms-law';

jest.mock('@/lib/routing/navigation', () => ({
  navigatePush: (route: string) => mockNavigatePush(route),
}));

jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactActual = require('react');
  return {
    useLocalSearchParams: () => ({ simId: mockSimId }),
    useFocusEffect: (effect: () => void | (() => void)) => {
      ReactActual.useEffect(effect, [effect]);
    },
    Stack: {
      Screen: () => null,
    },
  };
});

jest.mock('expo-web-browser', () => ({
  openBrowserAsync: (...args: unknown[]) => mockOpenBrowserAsync(...args),
  maybeCompleteAuthSession: jest.fn(),
}));

jest.mock('react-native-webview', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactActual = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View: RNView } = require('react-native');
  return {
    WebView: ReactActual.forwardRef(function MockWebView(
      props: Record<string, unknown>,
      ref: React.Ref<unknown>,
    ) {
      ReactActual.useImperativeHandle(ref, () => ({
        injectJavaScript: mockInjectJavaScript,
        stopLoading: mockStopLoading,
      }));
      return ReactActual.createElement(RNView, props);
    }),
  };
});

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

function renderWithProviders(node: React.ReactElement) {
  return render(
    <SafeAreaProvider initialMetrics={SAFE_METRICS}>
      <ThemeProvider>
        <I18nProvider>{node}</I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

beforeEach(async () => {
  await AsyncStorage.clear();
  mockSimId = 'ohms-law';
  mockNavigatePush.mockReset();
  mockInjectJavaScript.mockReset();
  mockStopLoading.mockReset();
  mockOpenBrowserAsync.mockClear();
});

describe('Mobile PhET Studio screens', () => {
  it('toggles favorites without navigating and clears search on LabScreen', async () => {
    const view = await renderWithProviders(<LabScreen />);

    await fireEvent.changeText(view.getByTestId('lab-search-input'), 'ohm');
    const favBtn = await view.findByTestId('lab-sim-fav-ohms-law');
    await fireEvent.press(favBtn);

    expect(mockNavigatePush).not.toHaveBeenCalled();

    const clearBtn = view.getByTestId('lab-search-clear');
    await fireEvent.press(clearBtn);
    expect(view.getByTestId('lab-search-input').props.value).toBe('');

    await fireEvent.press(view.getByTestId('lab-sim-card-projectile-motion'));
    expect(mockNavigatePush).toHaveBeenCalledWith('/lab/projectile-motion');
  });

  it('hardens WebView touch settings, bridges Play/Pause/Reset, falls back on HTTP 500, and recovers from renderer crashes', async () => {
    const view = await renderWithProviders(<LabSimulationScreen />);

    const webview = view.getByTestId('lab-webview');
    expect(webview.props.source).toEqual({
      uri: 'https://r1-univercity.vercel.app/phet/sims/ohms-law/ohms-law_en_phet.html',
    });
    expect(webview.props.setBuiltInZoomControls).toBe(false);
    expect(webview.props.scrollEnabled).toBe(false);
    expect(webview.props.originWhitelist).toContain('data:*');

    // Controls start disabled until the PhET runtime announces ready
    expect(view.getByTestId('lab-play-pause').props.accessibilityState.disabled).toBe(true);
    expect(view.getByTestId('lab-reset').props.accessibilityState.disabled).toBe(true);

    // Emit bridge ready from the WebView
    await fireEvent(webview, 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'phet-ready', playing: true }) },
    });

    await waitFor(() => {
      expect(view.getByTestId('lab-play-pause').props.accessibilityState.disabled).toBe(false);
    });

    await fireEvent.press(view.getByTestId('lab-play-pause'));
    expect(mockInjectJavaScript).toHaveBeenCalledWith(expect.stringContaining("__r1PhetBridge['toggle']()"));

    await fireEvent.press(view.getByTestId('lab-reset'));
    expect(mockInjectJavaScript).toHaveBeenCalledWith(expect.stringContaining("__r1PhetBridge['reset']()"));

    // Fullscreen toggle shows top-end Exit Fullscreen control
    await fireEvent.press(view.getByTestId('lab-fullscreen'));
    expect(view.getByTestId('lab-exit-fullscreen')).toBeTruthy();
    await fireEvent.press(view.getByTestId('lab-exit-fullscreen'));
    expect(view.queryByTestId('lab-exit-fullscreen')).toBeNull();

    // HTTP 404/500 falls back automatically to playable official PhET HTML5 URL
    await fireEvent(view.getByTestId('lab-webview'), 'httpError', {
      nativeEvent: { statusCode: 500 },
    });

    await waitFor(() => {
      expect(view.getByTestId('lab-webview').props.source).toEqual({
        uri: 'https://phet.colorado.edu/sims/html/ohms-law/latest/ohms-law_en.html',
      });
    });
    expect(view.getByTestId('lab-fallback-banner')).toBeTruthy();

    // Crash on fallback shows recovery Retry state
    await fireEvent(view.getByTestId('lab-webview'), 'renderProcessGone', {
      nativeEvent: { didCrash: true },
    });

    await waitFor(() => {
      expect(
        view.getByText('Could not load this simulation. Retry or open it in your browser.'),
      ).toBeTruthy();
    });
  });
});
