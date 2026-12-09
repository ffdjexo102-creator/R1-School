// @vitest-environment jsdom

import { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';
import { customCodeScope, slideSourceScope } from '@/lib/presentations/custom-code';
import { getTheme } from '@/lib/presentations/themes';
import { exportPresentationToR1ptBrowser } from '@/lib/presentations/v4/r1pt-browser-export';
import { OfflineR1ptPlayer } from './OfflineR1ptPlayer';

const REPO_ROOT = path.resolve(__dirname, '../../..');

beforeAll(() => {
  if (!globalThis.crypto?.subtle) {
    Object.defineProperty(globalThis, 'crypto', {
      value: webcrypto,
      configurable: true,
    });
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Sandboxed Scene & Offline .r1pt Rendering Fidelity Regression', () => {
  it('applies R1 Editorial background (#FAF7F1), scope classes (.r1s- / .r1cc-), stage baseline CSS, normal color-scheme, and universal controls', async () => {
    const editorial = getTheme('R1 Editorial');
    let doc = createPresentation('NuTone Classic Mechanics');
    doc = { ...doc, theme: { name: editorial.name, variant: editorial.variant, tokens: { ...editorial.tokens }, fontPair: { ...editorial.fontPair } } };

    // Slide 1: r1-html scene authored with .r1-scene + slide-scoped selector
    doc = applyCommand(doc, { type: 'create_slide', label: 's1', payload: { name: 'NuTone Overview' } });
    const s1 = doc.slides[0].id;
    doc = applyCommand(doc, {
      type: 'set_slide_background',
      label: 'bg1',
      payload: { slideId: s1, fill: editorial.slideBackground },
    });
    doc = applyCommand(doc, {
      type: 'set_slide_source',
      label: 'src1',
      payload: {
        slideId: s1,
        source: {
          html: '<div class="r1-scene"><p class="r1-eyebrow">Legacy Engineering</p><h1 class="hero-title">NuTone Classic Mechanics</h1></div>',
          css: `.hero-title { font-size: 54px; letter-spacing: -0.02em; color: var(--r1-text); }`,
          js: '',
        },
      },
    });

    // Slide 2: structured chart + table + stat-card + custom html block
    doc = applyCommand(doc, { type: 'create_slide', label: 's2', payload: { name: 'System Specs' } });
    const s2 = doc.slides[1].id;
    doc = applyCommand(doc, {
      type: 'set_slide_background',
      label: 'bg2',
      payload: { slideId: s2, fill: editorial.slideBackground },
    });
    doc = applyCommand(doc, {
      type: 'set_slide_notes',
      label: 'notes2',
      payload: { slideId: s2, notes: 'Walk through chart metrics carefully.' },
    });
    doc = applyCommand(doc, {
      type: 'add_element',
      label: 'chart',
      payload: {
        slideId: s2,
        kind: 'bar-chart',
        x: 64,
        y: 80,
        w: 520,
        h: 320,
        props: {
          chartData: {
            labels: ['1955', '1965', '1975'],
            series: [{ name: 'Units', values: [42, 88, 124] }],
          },
        },
      },
    });
    doc = applyCommand(doc, {
      type: 'add_element',
      label: 'code-el',
      payload: {
        slideId: s2,
        kind: 'html',
        x: 640,
        y: 80,
        w: 460,
        h: 220,
        props: {
          code: {
            html: '<div class="spec-badge">Custom Block</div>',
            css: '.spec-badge { font-weight: 700; color: var(--r1-accent); }',
            js: '',
          },
        },
      },
    });
    const customElId = doc.slides[1].elements[1].id;

    // Slide 3: Arabic RTL slide
    doc = applyCommand(doc, { type: 'create_slide', label: 's3', payload: { name: 'الملخص العربي' } });
    const s3 = doc.slides[2].id;
    doc = applyCommand(doc, {
      type: 'add_element',
      label: 'ar-title',
      payload: {
        slideId: s3,
        kind: 'heading',
        x: 80,
        y: 90,
        w: 900,
        h: 120,
        props: {
          text: {
            alignment: 'start',
            lineHeight: 1.4,
            letterSpacing: 0,
            overflow: 'visible',
            autoFit: false,
            paragraphs: [{ id: 'p1', runs: [{ text: 'الميكانيكا الكلاسيكية', fontSize: 44, weight: 'bold', italic: false, underline: false }] }],
          },
        },
      },
    });

    const exp = await exportPresentationToR1ptBrowser({
      presentation: doc,
      readFontBytes: (entry) => fs.readFileSync(path.join(REPO_ROOT, 'public', entry.publicPath)),
      readLicenseText: (licPath) => fs.readFileSync(path.join(REPO_ROOT, 'public', licPath), 'utf8'),
    });
    expect(exp.ok, exp.ok ? '' : exp.error).toBe(true);
    if (!exp.ok) return;

    const { unmount } = render(
      <OfflineR1ptPlayer
        initialBytes={exp.buffer}
        initialFileName="nutone-classic.r1pt"
        mode="universal"
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('r1pt-slide-stage')).toBeTruthy();
    });

    const stage = screen.getByTestId('r1pt-slide-stage');
    expect(stage.getAttribute('data-rtl')).toBe('false');
    expect(stage.getAttribute('dir')).toBe('ltr');
    expect(stage.style.background).toMatch(/rgb\(250,\s*247,\s*241\)|#faf7f1/i);
    expect(stage.style.colorScheme).toBe('normal');

    // Slide 1 sandboxed iframe receives r1-stage + slide scope class + STAGE_BASELINE_CSS + #FAF7F1
    const iframe = screen.getByTestId('r1pt-scene-iframe') as HTMLIFrameElement;
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe.style.colorScheme).toBe('normal');
    const srcdoc = iframe.getAttribute('srcdoc') ?? '';
    expect(srcdoc).toContain(`class="r1-stage ${slideSourceScope(s1)}"`);
    expect(srcdoc).toContain('.r1-stage .r1-scene');
    expect(srcdoc).toContain('color-scheme: normal');
    expect(srcdoc).toContain('#FAF7F1');
    expect(srcdoc).toContain('--r1-text:');
    expect(srcdoc).toContain(`.${slideSourceScope(s1)} .hero-title`);
    expect(srcdoc).toContain("connect-src 'none'");

    // Open slide drawer & speaker notes and move to slide 2
    fireEvent.click(screen.getByTestId('r1pt-slides-drawer-btn'));
    expect(screen.getByTestId('r1pt-slides-drawer').textContent).toContain('System Specs');
    fireEvent.click(screen.getByTestId('r1pt-next-slide'));
    expect(screen.getByTestId('r1pt-slide-stage').getAttribute('data-rtl')).toBe('false');
    expect(screen.getByTestId('r1pt-slide-stage').getAttribute('dir')).toBe('ltr');
    fireEvent.click(screen.getByTestId('r1pt-notes-btn'));
    expect(screen.getByTestId('r1pt-notes-panel').textContent).toContain('Walk through chart metrics carefully.');

    // Verify Slide 2 custom html element receives r1cc-<elId> scope inside its SandboxedSceneFrame
    const slide2Iframe = screen.getByTestId('r1pt-scene-iframe') as HTMLIFrameElement;
    const s2Srcdoc = slide2Iframe.getAttribute('srcdoc') ?? '';
    expect(s2Srcdoc).toContain(`class="r1-stage ${customCodeScope(customElId)}"`);
    expect(s2Srcdoc).toContain(`.${customCodeScope(customElId)} .spec-badge`);

    // Move to Slide 3 Arabic RTL
    fireEvent.click(screen.getByTestId('r1pt-next-slide'));
    expect(screen.getByTestId('r1pt-slide-stage').getAttribute('data-rtl')).toBe('true');
    expect(screen.getByTestId('r1pt-slide-stage').getAttribute('dir')).toBe('rtl');

    // Clean unmount disposes URLs/controllers cleanly without throwing
    unmount();
  });
});
