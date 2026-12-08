// @vitest-environment jsdom

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { compileThemeV4, themeV3ToSpecV4 } from '@/lib/presentations/v4';
import { ThemePreviewStrip } from './ThemePreviewStrip';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ThemePreviewStrip UI integration', () => {
  it('renders all 5 representative preview slides using SlideScene for light and dark themes', () => {
    const light = compileThemeV4(themeV3ToSpecV4({ name: 'R1 Editorial' }));
    const { rerender, container } = render(<ThemePreviewStrip compiled={light} />);

    const strip = screen.getByTestId('r1-theme-preview-strip');
    expect(strip.dataset.themeId).toBe('theme-r1-editorial');
    expect(strip.dataset.wcagPassed).toBe('true');
    expect(screen.getByTestId('r1-theme-contrast-status').textContent).toContain('WCAG 2.2 AA: PASS');

    expect(screen.getByTestId('theme-preview-card-title')).toBeTruthy();
    expect(screen.getByTestId('theme-preview-card-content')).toBeTruthy();
    expect(screen.getByTestId('theme-preview-card-image-heavy')).toBeTruthy();
    expect(screen.getByTestId('theme-preview-card-data-chart')).toBeTruthy();
    expect(screen.getByTestId('theme-preview-card-section-divider')).toBeTruthy();

    expect(screen.getAllByTestId('ide-preview-scene')).toHaveLength(5);
    expect(container.innerHTML).toContain('--r1-color-bg: #FAF7F1;');

    const dark = compileThemeV4(themeV3ToSpecV4({ name: 'R1 Midnight Executive' }));
    rerender(<ThemePreviewStrip compiled={dark} />);
    expect(screen.getByTestId('r1-theme-preview-strip').dataset.themeId).toBe(
      'theme-r1-midnight-executive',
    );
    expect(container.innerHTML).toContain('--r1-color-bg: #0B1120;');
  });
});
