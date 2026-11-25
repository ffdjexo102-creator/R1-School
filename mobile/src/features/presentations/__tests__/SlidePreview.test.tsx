/**
 * SlidePreview & ErrorBoundary crash-proofing tests.
 */

import React from 'react';
import { Text, View } from 'react-native';
import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render } from '@testing-library/react-native';

import { ErrorBoundary } from '@/design/components/ErrorBoundary';
import { ThemeProvider } from '@/design/theme';
import { I18nProvider } from '@/lib/i18n/provider';

import type { Slide } from '../deck-api';
import { SlidePreview } from '../components/SlidePreview';

jest.mock('react-native-webview', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactActual = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View: RNView } = require('react-native');
  return {
    WebView: (props: Record<string, unknown>) =>
      ReactActual.createElement(RNView, { testID: 'mock-webview', ...props }),
  };
});

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <I18nProvider>{children}</I18nProvider>
    </ThemeProvider>
  );
}

describe('SlidePreview', () => {
  it('renders a canonical server slide with an object background without throwing', async () => {
    const slide: Slide = {
      id: 's1',
      name: 'Hero',
      background: { fill: '#FAF7F1' },
      source: { html: '<h1>Hello World</h1>', css: 'h1{color:#1C1917}', js: '' },
    };

    const { getByTestId } = await render(
      <Providers>
        <SlidePreview slide={slide} deckTitle="Editorial Deck" deckTheme={{ name: 'R1 Editorial' }} testID="preview" />
      </Providers>,
    );

    const webview = getByTestId('mock-webview', { includeHiddenElements: true });
    const html = (webview.props.source as { html: string }).html;
    expect(html).toContain('<h1>Hello World</h1>');
    expect(html).toContain('#FAF7F1');
  });

  it('recovers smoothly when Android WebView triggers onRenderProcessGone', async () => {
    const slide: Slide = {
      id: 's2',
      background: { fill: '#ffffff' },
      source: { html: '<p>Slide</p>', css: '', js: '' },
    };

    const { getByTestId, queryByTestId, getByText } = await render(
      <Providers>
        <SlidePreview slide={slide} deckTitle="Deck" testID="preview" />
      </Providers>,
    );

    await act(async () => {
      (
        getByTestId('mock-webview', { includeHiddenElements: true }).props
          .onRenderProcessGone as () => void
      )();
    });

    expect(queryByTestId('mock-webview', { includeHiddenElements: true })).toBeNull();
    expect(getByText('Slide preview could not render.')).toBeTruthy();

    await fireEvent.press(getByText('Try again'));
    expect(getByTestId('mock-webview', { includeHiddenElements: true })).toBeTruthy();
  });

  it('renders structured v3 elements slides when HTML source is absent', async () => {
    const slide: Slide = {
      id: 's3',
      background: { fill: '#FAF7F1' },
      elements: [
        {
          id: 'e1',
          kind: 'heading',
          x: 60,
          y: 80,
          w: 700,
          h: 90,
          layerIndex: 1,
          text: { paragraphs: [{ align: 'left', runs: [{ text: 'Native Element Slide', bold: true }] }] },
        },
      ],
    };

    const { getByTestId } = await render(
      <Providers>
        <SlidePreview slide={slide} deckTitle="Native Deck" />
      </Providers>,
    );

    const html = (
      getByTestId('mock-webview', { includeHiddenElements: true }).props.source as { html: string }
    ).html;
    expect(html).toContain('Native Element Slide');
  });
});

describe('ErrorBoundary', () => {
  it('catches synchronous child crashes and resets cleanly', async () => {
    let shouldThrow = true;
    function Bomb() {
      if (shouldThrow) throw new Error('boom');
      return <View testID="recovered"><Text>Safe</Text></View>;
    }

    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { getByTestId, getByText } = await render(
      <Providers>
        <ErrorBoundary fallbackTitle="Deck failed to open" retryLabel="Retry">
          <Bomb />
        </ErrorBoundary>
      </Providers>,
    );

    expect(getByTestId('error-boundary-fallback')).toBeTruthy();
    expect(getByText('Deck failed to open')).toBeTruthy();

    shouldThrow = false;
    await fireEvent.press(getByText('Retry'));
    expect(getByTestId('recovered')).toBeTruthy();
    consoleSpy.mockRestore();
  });
});
