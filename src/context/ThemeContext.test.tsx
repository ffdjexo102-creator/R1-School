// @vitest-environment jsdom

import React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import {
  APP_THEME_IDS,
  THEME_ID_STORAGE_KEY,
  THEME_MODE_STORAGE_KEY,
} from '@/lib/theme/themes';
import { ThemeProvider, useTheme } from './ThemeContext';

let systemDark = false;
let mqListeners: Array<(e: MediaQueryListEvent) => void> = [];

function Harness() {
  const { theme, mode, themeId, setMode, setThemeId, toggleTheme } = useTheme();
  return (
    <div>
      <span data-testid="resolved">{theme}</span>
      <span data-testid="mode">{mode}</span>
      <span data-testid="theme-id">{themeId}</span>
      {APP_THEME_IDS.map((id) => (
        <button key={id} data-testid={`pick-${id}`} onClick={() => setThemeId(id)}>
          {id}
        </button>
      ))}
      <button data-testid="mode-light" onClick={() => setMode('light')}>
        light
      </button>
      <button data-testid="mode-dark" onClick={() => setMode('dark')}>
        dark
      </button>
      <button data-testid="mode-system" onClick={() => setMode('system')}>
        system
      </button>
      <button data-testid="toggle" onClick={toggleTheme}>
        toggle
      </button>
    </div>
  );
}

beforeAll(() => {
  if (!window.localStorage) {
    const store = new Map<string, string>();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => (store.has(k) ? store.get(k) : null),
        setItem: (k: string, v: string) => void store.set(k, String(v)),
        removeItem: (k: string) => void store.delete(k),
        clear: () => store.clear(),
        key: () => null,
        length: 0,
      },
    });
  }
});

beforeEach(() => {
  systemDark = false;
  mqListeners = [];
  window.localStorage.clear();
  document.documentElement.className = '';
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.r1Palette;
  delete document.documentElement.dataset.astryxTheme;
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: systemDark,
      media: '(prefers-color-scheme: dark)',
      addEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) => {
        mqListeners.push(cb);
      },
      removeEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) => {
        mqListeners = mqListeners.filter((fn) => fn !== cb);
      },
    })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ThemeProvider (Web)', () => {
  it('switches across all six application themes and both light/dark modes immediately', () => {
    render(
      <ThemeProvider>
        <Harness />
      </ThemeProvider>,
    );

    for (const id of APP_THEME_IDS) {
      fireEvent.click(screen.getByTestId(`pick-${id}`));
      expect(screen.getByTestId('theme-id').textContent).toBe(id);
      expect(document.documentElement.dataset.r1Palette).toBe(id);
      expect(document.documentElement.dataset.astryxTheme).toBe(`r1-${id}`);
    }

    fireEvent.click(screen.getByTestId('mode-dark'));
    expect(screen.getByTestId('resolved').textContent).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');

    fireEvent.click(screen.getByTestId('mode-light'));
    expect(screen.getByTestId('resolved').textContent).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('tracks system prefers-color-scheme changes when mode is system', () => {
    render(
      <ThemeProvider>
        <Harness />
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByTestId('mode-system'));
    expect(screen.getByTestId('mode').textContent).toBe('system');
    expect(screen.getByTestId('resolved').textContent).toBe('light');

    systemDark = true;
    act(() => {
      for (const cb of mqListeners) {
        cb({ matches: true } as MediaQueryListEvent);
      }
    });
    expect(screen.getByTestId('resolved').textContent).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('persists theme palette and mode across remounts', () => {
    const view = render(
      <ThemeProvider>
        <Harness />
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByTestId('pick-saffron'));
    fireEvent.click(screen.getByTestId('mode-dark'));

    expect(window.localStorage.getItem(THEME_ID_STORAGE_KEY)).toBe('saffron');
    expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('dark');

    view.unmount();

    render(
      <ThemeProvider>
        <Harness />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('theme-id').textContent).toBe('saffron');
    expect(screen.getByTestId('mode').textContent).toBe('dark');
    expect(screen.getByTestId('resolved').textContent).toBe('dark');
    expect(document.documentElement.dataset.r1Palette).toBe('saffron');
    expect(document.documentElement.dataset.astryxTheme).toBe('r1-saffron');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});
