/**
 * AndroidOfflineR1ptPlayer & Offline WebView Security / Parity Tests
 */

import React from 'react';
import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '@/design/theme';
import { I18nProvider } from '@/lib/i18n/provider';
import {
  buildAndroidOfflineR1ptHtml,
  sha256HexMobile,
  type MobileExtractedR1ptPackage,
} from '../r1pt-mobile-package';
import {
  AndroidOfflineR1ptPlayer,
  isOfflineMobileNavigationAllowed,
} from '../components/AndroidOfflineR1ptPlayer';

const mockInject = jest.fn<(js: string) => void>();

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(async () => ({ canceled: true })),
}));
jest.mock('expo-file-system', () => ({
  File: class {},
  Directory: { pickDirectoryAsync: jest.fn(async () => null) },
}));

jest.mock('react-native-webview', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactActual = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View: RNView } = require('react-native');
  const WebView = ReactActual.forwardRef((props: Record<string, unknown>, ref: React.Ref<unknown>) => {
    ReactActual.useImperativeHandle(ref, () => ({ injectJavaScript: mockInject }));
    return ReactActual.createElement(RNView, props);
  });
  return { WebView };
});

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <I18nProvider>{children}</I18nProvider>
    </ThemeProvider>
  );
}

function makeZipPackageBuffer(arabic = true): Uint8Array {
  const enc = new TextEncoder();
  const irObj = {
    schemaVersion: 4,
    id: 'deck-webview-1',
    title: arabic ? 'جامعة R1 — عرض محلي' : 'English Presentation',
    stage: { width: 1920, height: 1080 },
    slides: [
      {
        id: 'slide-1',
        transition: 'push',
        animation: { fragments: [{ index: 0, targetElementIds: ['el-2'] }] },
        scene: {
          engine: 'r1-html',
          source: {
            html: '<div>Scene<script>fetch("https://evil.invalid")</script></div>',
            css: '@import url("https://evil.invalid/x.css"); .a { color: red; }',
          },
        },
        elements: [
          {
            id: 'el-1',
            kind: 'heading',
            x: 100,
            y: 120,
            w: 900,
            h: 120,
            text: {
              alignment: 'start',
              lineHeight: 1.4,
              paragraphs: [
                {
                  runs: [{ text: 'العربية والإنجليزية 1080p', fontFamily: 'IBM Plex Sans Arabic', fontSize: 48 }],
                },
              ],
            },
          },
          {
            id: 'el-2',
            kind: 'paragraph',
            x: 100,
            y: 280,
            w: 700,
            h: 80,
            text: {
              alignment: 'start',
              lineHeight: 1.4,
              paragraphs: [{ runs: [{ text: 'Hidden fragment body', fontSize: 28 }] }],
            },
          },
        ],
      },
      {
        id: 'slide-2',
        transition: 'fade',
        elements: [],
      },
    ],
    assets: { assets: {} },
  };
  const irBytes = enc.encode(JSON.stringify(irObj));
  const manifestObj = {
    formatVersion: '1.0.0',
    presentation: { id: 'deck-webview-1', title: irObj.title, slideCount: 2, stage: { width: 1920, height: 1080 } },
    files: [
      {
        path: 'presentation.json',
        byteLength: irBytes.byteLength,
        sha256: sha256HexMobile(irBytes),
        mimeType: 'application/json',
        role: 'ir',
      },
    ],
  };
  const manBytes = enc.encode(JSON.stringify(manifestObj));

  // Build stored ZIP
  const entries = [
    { name: 'presentation.json', data: irBytes },
    { name: 'manifest.json', data: manBytes },
  ];
  const out: number[] = [];
  const cd: number[] = [];
  const u16 = (a: number[], v: number) => a.push(v & 0xff, (v >>> 8) & 0xff);
  const u32 = (a: number[], v: number) => a.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
  for (const e of entries) {
    const nb = enc.encode(e.name);
    const off = out.length;
    u32(out, 0x04034b50); u16(out, 20); u16(out, 0); u16(out, 0); u16(out, 0); u16(out, 0);
    u32(out, 0); u32(out, e.data.byteLength); u32(out, e.data.byteLength); u16(out, nb.byteLength); u16(out, 0);
    nb.forEach((b) => out.push(b));
    e.data.forEach((b) => out.push(b));
    u32(cd, 0x02014b50); u16(cd, 20); u16(cd, 20); u16(cd, 0); u16(cd, 0); u16(cd, 0); u16(cd, 0);
    u32(cd, 0); u32(cd, e.data.byteLength); u32(cd, e.data.byteLength); u16(cd, nb.byteLength); u16(cd, 0);
    u16(cd, 0); u16(cd, 0); u16(cd, 0); u32(cd, 0); u32(cd, off);
    nb.forEach((b) => cd.push(b));
  }
  const cdOff = out.length;
  cd.forEach((b) => out.push(b));
  u32(out, 0x06054b50); u16(out, 0); u16(out, 0); u16(out, 2); u16(out, 2);
  u32(out, cd.length); u32(out, cdOff); u16(out, 0);
  return new Uint8Array(out);
}

describe('AndroidOfflineR1ptPlayer (Hardened WebView & Controls)', () => {
  it('enforces zero-network WebView settings, Arabic RTL, 1920x1080 scaling, and playback controls', async () => {
    mockInject.mockClear();
    const bytes = makeZipPackageBuffer(true);

    const { getByTestId, findByTestId } = await render(
      <Providers>
        <AndroidOfflineR1ptPlayer initialBytes={bytes} initialFileName="arabic-1080p.r1pt" />
      </Providers>,
    );

    const webview = await findByTestId('r1pt-android-webview');
    expect(getByTestId('r1pt-android-trust-badge').props.children).toContain('Unsigned Local');
    expect(getByTestId('r1pt-android-integrity-badge').props.children.join('')).toContain('1920×1080');

    // Hardened WebView navigation & origin restrictions
    expect(webview.props.originWhitelist).toEqual(['about:blank', 'data:*']);
    expect(webview.props.allowFileAccess).toBe(false);
    expect(webview.props.allowUniversalAccessFromFileURLs).toBe(false);
    expect(webview.props.mixedContentMode).toBe('never');
    expect(isOfflineMobileNavigationAllowed('about:blank')).toBe(true);
    expect(isOfflineMobileNavigationAllowed('https://evil.example')).toBe(false);
    expect(isOfflineMobileNavigationAllowed('file:///etc/passwd')).toBe(false);

    const html = (webview.props.source as { html: string }).html;
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('1920');
    // Verify <script> & @import inside scene were stripped cleanly
    expect(html).not.toContain('https://evil.invalid');

    // Drive native controls -> injectJavaScript calls window.__r1Player
    await act(async () => {
      await fireEvent.press(getByTestId('r1pt-android-next-frag'));
      await fireEvent.press(getByTestId('r1pt-android-play-pause'));
      await fireEvent.press(getByTestId('r1pt-android-rate-btn'));
      await fireEvent.press(getByTestId('r1pt-android-reduced-motion-btn'));
      await fireEvent.press(getByTestId('r1pt-android-next-slide'));
    });

    const calledScripts = mockInject.mock.calls.map((c) => c[0]).join('\n');
    expect(calledScripts).toContain('nextFragment');
    expect(calledScripts).toContain('play');
    expect(calledScripts).toContain('setRate(1.5)');
    expect(calledScripts).toContain('setReducedMotion(true)');
    expect(calledScripts).toContain('nextSlide');
  });

  it('rejects malformed archives in UI without mounting WebView', async () => {
    const { findByTestId, queryByTestId } = await render(
      <Providers>
        <AndroidOfflineR1ptPlayer initialBytes={new Uint8Array([0, 1, 2, 3])} initialFileName="bad.r1pt" />
      </Providers>,
    );

    const errBanner = await findByTestId('r1pt-android-error-banner');
    expect(errBanner).toBeTruthy();
    expect(queryByTestId('r1pt-android-webview')).toBeNull();
  });

  it('generates valid unicode-range @font-face CSS in buildAndroidOfflineR1ptHtml', () => {
    const pkg: MobileExtractedR1ptPackage = {
      ok: true,
      trustState: 'verified-trusted',
      authenticity: { status: 'verified-publisher', keyId: 'k1', label: 'R1' },
      manifestSha256: 'a'.repeat(64),
      filesVerified: 2,
      manifest: {
        formatVersion: '1.0.0',
        presentation: { id: 'p', title: 'اختبار', slideCount: 1, stage: { width: 1280, height: 720 } },
        files: [],
      },
      presentation: {
        id: 'p',
        title: 'اختبار',
        stage: { width: 1280, height: 720 },
        slides: [{ id: 's1', elements: [] }],
      },
      themeCss: '',
      fontDataUrls: [
        {
          family: 'IBM Plex Sans Arabic',
          weight: '400',
          style: 'normal',
          unicodeRange: 'U+0600-06FF',
          dataUrl: 'data:font/woff2;base64,AAA=',
        },
      ],
      assetDataUrls: new Map(),
      extractedFiles: new Map(),
    };
    const html = buildAndroidOfflineR1ptHtml(pkg, { initialReducedMotion: true });
    expect(html).toContain('unicode-range: U+0600-06FF');
    expect(html).toContain('data:font/woff2;base64,AAA=');
    expect(html).toContain('reducedMotion: true');
  });

  it('injects stage baseline CSS, scope classes (.r1s- / .r1cc-), #FAF7F1 theme background, and structured element renderers', () => {
    const pkg: MobileExtractedR1ptPackage = {
      ok: true,
      trustState: 'unsigned-local',
      authenticity: { status: 'unsigned', reason: 'Unsigned test fixture.' },
      manifestSha256: 'b'.repeat(64),
      filesVerified: 2,
      manifest: {
        formatVersion: '1.0.0',
        presentation: { id: 'p2', title: 'NuTone Editorial', slideCount: 1, stage: { width: 1280, height: 720 } },
        files: [],
      },
      presentation: {
        id: 'p2',
        title: 'NuTone Editorial',
        stage: { width: 1280, height: 720 },
        theme: {
          inlineSpec: {
            colors: { bg: '#FAF7F1', surface: '#FFFFFF', text: '#1C1917', muted: '#57534E', accent: '#047857', line: '#E7E0D3' },
            typography: { fontPair: { display: 'Charter, Georgia, serif', body: 'Inter, sans-serif' } },
          },
        },
        slides: [
          {
            id: 'slide-editorial-1',
            background: { fill: '#FAF7F1' },
            scene: {
              engine: 'r1-html',
              source: {
                html: '<div class="r1-scene"><h1 class="nt-title">NuTone Mechanics</h1></div>',
                css: '.r1s-slide-editorial-1 .nt-title { font-size: 56px; }',
              },
            },
            elements: [
              {
                id: 'el-tbl',
                kind: 'table',
                x: 60,
                y: 360,
                w: 500,
                h: 200,
                tableData: { headers: ['Era', 'Model'], rows: [['1955', 'N-42']] },
              },
              {
                id: 'el-chart',
                kind: 'bar-chart',
                x: 600,
                y: 360,
                w: 500,
                h: 220,
                chartData: { labels: ['Q1', 'Q2'], series: [{ name: 'Output', values: [30, 80] }] },
              },
              {
                id: 'el-custom',
                kind: 'html',
                x: 60,
                y: 600,
                w: 300,
                h: 60,
                code: { html: '<div class="chip">Verified</div>', css: '.r1cc-el-custom .chip { color: #047857; }' },
              },
            ],
          },
        ],
      },
      themeCss: '',
      fontDataUrls: [],
      assetDataUrls: new Map(),
      extractedFiles: new Map(),
    };
    const html = buildAndroidOfflineR1ptHtml(pkg);
    expect(html).toContain('#FAF7F1');
    expect(html).toContain('.r1-stage .r1-scene');
    expect(html).toContain('r1s-slide-editorial-1');
    expect(html).toContain('r1cc-el-custom');
    expect(html).toContain('renderChartSvgMobile');
    expect(html).toContain("el.kind === 'table'");
    expect(html).toContain("el.kind === 'timeline'");
    expect(html).toContain("el.kind === 'flowchart'");
  });

  it('builds offline interactive 3D bundle HTML with inline base64 assets, WebView bridge, and connect-src none CSP', () => {
    const assetBytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00]);
    const pkg: MobileExtractedR1ptPackage = {
      ok: true,
      trustState: 'unsigned-local',
      authenticity: { status: 'unsigned', reason: 'Unsigned local bundle.' },
      manifestSha256: 'c'.repeat(64),
      filesVerified: 3,
      manifest: {
        formatVersion: '1.0.0',
        entrypoints: { offlinePlayer: 'player/index.html' },
        presentation: { id: 'muscles-3d', title: 'Muscles 3D', slideCount: 1, stage: { width: 1920, height: 1080 } },
        files: [],
      },
      presentation: {
        id: 'muscles-3d',
        title: 'Muscles 3D',
        stage: { width: 1920, height: 1080 },
        assets: {
          assets: {
            asset_model_1: {
              assetId: 'asset_model_1',
              category: 'model',
              mimeType: 'model/gltf-binary',
              sha256: 'd'.repeat(64),
              packagePath: 'assets/models/test.glb',
            },
          },
        },
        extensions: {
          r1InteractiveBundle: {
            version: '1.0.0',
            entrypoint: 'player/index.html',
            kind: 'interactive-3d-deck',
            assets: {
              model: { assetId: 'asset_model_1', category: 'model' },
            },
          },
        },
        slides: [{ id: 'ch-0', elements: [] }],
      },
      themeCss: '',
      fontDataUrls: [],
      assetDataUrls: new Map([['asset_model_1', 'data:model/gltf-binary;base64,Z2xURgIAAAA=']]),
      extractedFiles: new Map<string, Uint8Array>([
        ['player/index.html', new TextEncoder().encode('<!DOCTYPE html><html><head><title>3D</title></head><body><canvas id="scene"></canvas></body></html>')],
        ['assets/models/test.glb', assetBytes],
      ]),
    };

    const html = buildAndroidOfflineR1ptHtml(pkg, { initialReducedMotion: false });
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain('window.__R1_INLINE_ASSETS_B64__');
    expect(html).toContain('Z2xURgIAAAA=');
    expect(html).toContain('window.__r1Player');
    expect(html).toContain('ReactNativeWebView');
    expect(html).not.toMatch(/https?:\/\//i);
  });
});
