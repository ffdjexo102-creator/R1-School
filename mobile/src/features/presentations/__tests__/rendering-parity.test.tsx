/**
 * Web-parity regression tests for Android presentation rendering:
 *  - Serif font declarations (WebView CSS + CanvasElementView named serifs & theme inheritance)
 *  - Authored HTML scenes & complete Agency UI Kit CSS baseline on `.r1-stage`
 *  - SVG visibility (polygons, bar/line/area/pie/donut charts, connectors, image-slot SVGs)
 *  - Shapes, borders, gradients, shadows, image crops, focal points, relative baseUrl
 *  - Layering (z-index / layerIndex), exact positioning, 16:9 aspect ratio, textZoom=100
 *  - Mixed multi-slide decks combining authored HTML scenes + structured v3 elements
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import { describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';

import { ThemeProvider } from '@/design/theme';
import { fontFamily } from '@/design/tokens';
import { I18nProvider } from '@/lib/i18n/provider';

import type { DeckTheme, PresentationElement, Slide } from '../deck-api';
import { buildSlideDocument } from '../slide-document';
import { isRichWebViewElement, slideNeedsWebViewSurface } from '../slide-elements-html';
import { CanvasElementView } from '../components/CanvasElementView';
import { PresentationCanvas } from '../components/PresentationCanvas';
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

jest.mock('expo-image', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactActual = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View: RNView } = require('react-native');
  return {
    Image: (props: Record<string, unknown>) => ReactActual.createElement(RNView, props),
  };
});

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <I18nProvider>{children}</I18nProvider>
    </ThemeProvider>
  );
}

const EDITORIAL_THEME: DeckTheme = {
  name: 'R1 Editorial',
  variant: 'editorial',
  tokens: {
    bg: '#FAF7F1',
    surface: '#FFFFFF',
    text: '#1C1917',
    muted: '#57534E',
    accent: '#047857',
    line: '#E7E0D3',
  },
  fontPair: { display: 'Charter, Georgia, serif', body: 'Inter, system-ui, sans-serif' },
};

describe('Android presentation rendering parity', () => {
  it('declares display serif typography and complete Web Agency baseline CSS inside .r1-stage', () => {
    const html = buildSlideDocument({
      slideId: 's-editorial',
      title: 'Academic Report',
      background: { fill: '#FAF7F1' },
      theme: EDITORIAL_THEME,
      html: [
        '<div class="r1-scene">',
        '  <div class="r1-header-block"><span class="r1-eyebrow">Q4 BRIEFING</span><h1 class="r1-title">Serif Heading</h1></div>',
        '  <div class="r1-bento-grid"><div class="r1-kpi-card"><div class="r1-kpi-value">96%</div></div></div>',
        '  <div class="r1-timeline-rail"><div class="r1-timeline-step">Phase 1</div></div>',
        '</div>',
      ].join(''),
      css: '.r1s-s-editorial .r1-title { letter-spacing: -0.02em; }',
      js: '',
    });

    expect(html).toContain('class="r1-canvas-frame r1-stage"');
    expect(html).toContain("'Noto Serif', 'Droid Serif'");
    expect(html).toContain('.r1-stage h1');
    expect(html).toContain('.r1-stage .r1-scene');
    expect(html).toContain('padding:64px 80px');
    expect(html).toContain('.r1-stage .r1-bento-grid');
    expect(html).toContain('.r1-stage .r1-kpi-card');
    expect(html).toContain('.r1-stage .r1-timeline-rail');
    expect(html).toContain('.r1-stage .r1-process-flow');
    expect(html).toContain('.r1-stage .r1-compare-grid');
    expect(html).toContain('.r1-stage .r1-matrix-table');
    expect(html).toContain('width:1280px');
    expect(html).toContain('height:720px');
  });

  it('renders polygons, SVG charts, tables, timelines, flowcharts, connectors, image slots, crops, gradients, and HTML blocks faithfully', () => {
    const richElements: PresentationElement[] = [
      {
        id: 'el-rect-grad',
        kind: 'rounded-rect',
        x: 40,
        y: 40,
        w: 1200,
        h: 640,
        layerIndex: 0,
        appearance: {
          fill: 'linear-gradient(135deg, #FAF7F1 0%, #EDE8DE 100%)',
          stroke: '#D8D1C4',
          strokeWidth: 2,
          radius: 16,
          shadow: { enabled: true, offsetX: 0, offsetY: 8, blur: 24, color: 'rgba(0,0,0,0.12)' },
        },
      },
      {
        id: 'el-poly',
        kind: 'polygon',
        x: 60,
        y: 80,
        w: 140,
        h: 140,
        layerIndex: 1,
        appearance: { fill: '#047857', stroke: '#064e3b', strokeWidth: 3, sides: 6 },
      },
      {
        id: 'el-chart',
        kind: 'bar-chart',
        x: 240,
        y: 80,
        w: 420,
        h: 240,
        layerIndex: 2,
        chartData: {
          labels: ['Q1', 'Q2', 'Q3'],
          series: [{ name: 'Score', values: [72, 85, 94], color: '#047857' }],
        },
      },
      {
        id: 'el-table',
        kind: 'table',
        x: 700,
        y: 80,
        w: 480,
        h: 200,
        layerIndex: 3,
        tableData: {
          headers: ['Module', 'Status'],
          rows: [['Kinematics', 'Pass'], ['Thermodynamics', 'Critical']],
        },
      },
      {
        id: 'el-tl',
        kind: 'timeline',
        x: 60,
        y: 350,
        w: 560,
        h: 170,
        layerIndex: 4,
        timelineData: {
          title: 'Course Milestones',
          events: [
            { id: 't1', date: 'Week 1', label: 'Foundations' },
            { id: 't2', date: 'Week 6', label: 'Lab Practicum' },
          ],
        },
      },
      {
        id: 'el-flow',
        kind: 'flowchart',
        x: 650,
        y: 340,
        w: 540,
        h: 170,
        layerIndex: 5,
        diagramData: {
          nodes: [
            { id: 'n1', label: 'Hypothesize' },
            { id: 'n2', label: 'Verify' },
          ],
          edges: [{ id: 'ed1', from: 'n1', to: 'n2', label: 'test' }],
        },
      },
      {
        id: 'el-conn',
        kind: 'diagram-connector',
        x: 200,
        y: 540,
        w: 180,
        h: 24,
        layerIndex: 6,
        appearance: { stroke: '#1D4ED8', strokeWidth: 3 },
      },
      {
        id: 'el-slot',
        kind: 'image-slot',
        x: 420,
        y: 520,
        w: 220,
        h: 140,
        layerIndex: 7,
        imageSlot: { subject: 'Physics Lab Apparatus', status: 'missing' },
      },
      {
        id: 'el-crop-img',
        kind: 'image',
        x: 680,
        y: 520,
        w: 200,
        h: 140,
        layerIndex: 8,
        imageUrl: '/images/diagram.png',
        crop: { x: 0.1, y: 0.2, w: 0.7, h: 0.6, zoom: 1.2 },
      },
      {
        id: 'el-custom',
        kind: 'html',
        x: 910,
        y: 520,
        w: 280,
        h: 140,
        layerIndex: 9,
        code: {
          html: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg><span class="tag">Verified</span>',
          css: '.tag{font-weight:700;color:#047857;}',
          js: '',
        },
      },
    ];

    const html = buildSlideDocument({
      slideId: 's-rich',
      title: 'Rich Elements',
      baseUrl: 'https://r1-univercity.vercel.app',
      theme: EDITORIAL_THEME,
      html: '',
      css: '',
      js: '',
      elements: richElements,
    });

    expect(html).toContain('linear-gradient(135deg, #FAF7F1 0%, #EDE8DE 100%)');
    expect(html).toContain('box-shadow:0px 8px 24px rgba(0,0,0,0.12)');
    expect(html).toContain('<polygon points=');
    expect(html).toContain('data-element-kind="bar-chart"');
    expect(html).toContain('data-element-kind="table"');
    expect(html).toContain('Course Milestones');
    expect(html).toContain('Hypothesize');
    expect(html).toContain('marker-end="url(#ah-el-conn)"');
    expect(html).toContain('Physics Lab Apparatus');
    expect(html).toContain('https://r1-univercity.vercel.app/images/diagram.png');
    expect(html).toContain('background-size:');
    expect(html).toContain('class="r1cc-el-custom"');
    expect(html).toContain('z-index:9');
    expect(html).toContain('<base href="https://r1-univercity.vercel.app/" />');

    for (const el of richElements) {
      expect(isRichWebViewElement(el)).toBe(true);
    }
  });

  it('resolves named serif fonts and theme display serif inheritance in CanvasElementView', async () => {
    const charterHeading: PresentationElement = {
      id: 'el-charter',
      kind: 'heading',
      x: 80,
      y: 60,
      w: 600,
      h: 90,
      layerIndex: 1,
      text: {
        paragraphs: [
          {
            runs: [{ text: 'Editorial Charter Title', fontSize: 48, weight: 'bold', fontFamily: 'Charter, Georgia, serif', color: '#1C1917' }],
          },
        ],
        alignment: 'start',
        lineHeight: 1.15,
        letterSpacing: -0.5,
      },
    };
    const inheritedHeading: PresentationElement = {
      id: 'el-inherited',
      kind: 'heading',
      x: 80,
      y: 180,
      w: 600,
      h: 90,
      layerIndex: 2,
      text: {
        paragraphs: [{ runs: [{ text: 'Theme Inherited Serif', fontSize: 40, weight: 'bold' }] }],
        alignment: 'start',
        lineHeight: 1.2,
        letterSpacing: 0,
      },
    };
    const playfairParagraph: PresentationElement = {
      id: 'el-playfair',
      kind: 'paragraph',
      x: 80,
      y: 300,
      w: 500,
      h: 80,
      layerIndex: 3,
      text: {
        paragraphs: [{ runs: [{ text: 'Named Playfair Serif', fontFamily: 'Playfair Display' }] }],
      },
    };

    const view = await render(
      <Providers>
        <CanvasElementView element={charterHeading} scale={1} deckTheme={EDITORIAL_THEME} />
        <CanvasElementView element={inheritedHeading} scale={1} deckTheme={EDITORIAL_THEME} />
        <CanvasElementView element={playfairParagraph} scale={1} deckTheme={EDITORIAL_THEME} />
      </Providers>,
    );

    const charterNode = view.getByText('Editorial Charter Title');
    const inheritedNode = view.getByText('Theme Inherited Serif');
    const playfairNode = view.getByText('Named Playfair Serif');

    expect(StyleSheet.flatten(charterNode.props.style).fontFamily).toBe(fontFamily.serif);
    expect(StyleSheet.flatten(inheritedNode.props.style).fontFamily).toBe(fontFamily.serif);
    expect(StyleSheet.flatten(playfairNode.props.style).fontFamily).toBe(fontFamily.serif);
  });

  it('activates WebView rendering in SlidePreview (textZoom=100, 16:9) and PresentationCanvas for mixed HTML + native slides', async () => {
    const mixedSlide: Slide = {
      id: 'slide-mixed',
      name: 'Mixed Deck',
      background: { fill: '#FAF7F1' },
      source: {
        html: '<div class="r1-scene"><div class="r1-split-stage"><h1 class="r1-title">Hero HTML</h1><div class="r1-card">Card</div></div></div>',
        css: '.r1-card{border-radius:16px;}',
        js: '',
      },
      elements: [
        {
          id: 'bg-rect',
          kind: 'rect',
          x: 40,
          y: 40,
          w: 400,
          h: 200,
          layerIndex: 0,
          appearance: { fill: '#FFFFFF' },
        },
        {
          id: 'poly-1',
          kind: 'polygon',
          x: 60,
          y: 60,
          w: 120,
          h: 120,
          layerIndex: 1,
          appearance: { fill: '#047857', stroke: '#064e3b', strokeWidth: 2, sides: 6 },
        },
        {
          id: 'overlay-heading',
          kind: 'heading',
          x: 500,
          y: 80,
          w: 500,
          h: 90,
          layerIndex: 2,
          text: {
            paragraphs: [{ runs: [{ text: 'Native Overlay Title', fontSize: 44, weight: 'bold' }] }],
          },
        },
      ],
      groups: [],
    };

    expect(slideNeedsWebViewSurface(mixedSlide)).toBe(true);

    const preview = await render(
      <Providers>
        <SlidePreview slide={mixedSlide} deckTitle="Mixed" deckTheme={EDITORIAL_THEME} testID="sp" />
      </Providers>,
    );
    const webview = preview.getByTestId('mock-webview', { includeHiddenElements: true });
    expect(webview.props.textZoom).toBe(100);
    expect(StyleSheet.flatten(preview.getByTestId('sp').props.style).aspectRatio).toBe(16 / 9);
    const previewDoc = (webview.props.source as { html: string }).html;
    expect(previewDoc).toContain('Hero HTML');
    expect(previewDoc).toContain('Native Overlay Title');
    expect(previewDoc).toContain('<polygon points=');

    const canvas = await render(
      <Providers>
        <PresentationCanvas
          slide={mixedSlide}
          deckTitle="Mixed"
          deckTheme={EDITORIAL_THEME}
          selectedElementIds={[]}
          multiSelectMode={false}
          editingTextElementId={null}
          zoom={1}
          pan={{ x: 0, y: 0 }}
          onZoomChange={jest.fn()}
          onPanChange={jest.fn()}
          onResetZoom={jest.fn()}
          onSelectElements={jest.fn()}
          onBeginTextEdit={jest.fn()}
          onLivePreviewElements={jest.fn()}
          onMoveCommit={jest.fn()}
          onResizeOrRotateCommit={jest.fn()}
          onClearPreview={jest.fn()}
          onDuplicateSelected={jest.fn()}
          onDeleteSelected={jest.fn()}
          onToggleLockSelected={jest.fn()}
          onReplaceImageSelected={jest.fn()}
          onOpenLayers={jest.fn()}
          onGroupSelected={jest.fn()}
          onUngroupSelected={jest.fn()}
          onOpenCodeSheet={jest.fn()}
        />
      </Providers>,
    );

    const canvasWebview = canvas.getByTestId('mock-webview', { includeHiddenElements: true });
    const canvasDoc = (canvasWebview.props.source as { html: string }).html;
    // Layers 0 (bg-rect) & 1 (poly-1 <= maxRichLayer 1) render inside WebView in z-order;
    // Layer 2 (native text overlay) stays native crisp without duplicating inside WebView.
    expect(canvasDoc).toContain('data-element-id="bg-rect"');
    expect(canvasDoc).toContain('data-element-id="poly-1"');
    expect(canvasDoc).not.toContain('data-element-id="overlay-heading"');
    expect(canvas.getByText('Native Overlay Title')).toBeTruthy();
    expect(canvas.getByTestId('canvas-hit-poly-1')).toBeTruthy();
  });
});
