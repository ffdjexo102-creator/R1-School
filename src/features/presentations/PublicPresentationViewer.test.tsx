// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PublicPresentationViewer } from './PublicPresentationViewer';
import { createPresentation } from '@/lib/presentations/schema';
import type { Presentation, PresentationElement } from '@/lib/presentations/schema';

// The public viewer must behave like Present Mode: the same stage, the same
// animations, the same transitions, the same navigation. These tests pin the
// behaviour a link holder actually experiences.

function heading(id: string, text: string, animation?: PresentationElement['animation']): PresentationElement {
  return {
    id,
    kind: 'heading',
    x: 96,
    y: 80,
    w: 640,
    h: 96,
    rotation: 0,
    layerIndex: 0,
    locked: false,
    hidden: false,
    constraints: {},
    appearance: {},
    ...(animation ? { animation } : {}),
    text: {
      paragraphs: [{ id: '', runs: [{ text, weight: 'normal', italic: false, underline: false }] }],
      alignment: 'start',
      lineHeight: 1.2,
      letterSpacing: 0,
      overflow: 'visible',
      autoFit: false,
    },
    metadata: {},
  };
}

function deck(): Presentation {
  const base = createPresentation('Public deck');
  const slides = [
    {
      id: 'slide-1',
      name: 'One',
      background: { fill: '#ffffff' },
      transition: 'fade' as const,
      transitionDuration: 0.6,
      notes: '',
      hidden: false,
      groups: [],
      elements: [
        heading('el-1', 'Hello R1'),
        heading('el-2', 'Animated line', { entrance: { type: 'slide-up', duration: 0.8, delay: 0.2, easing: 'ease-out' } }),
      ],
    },
    {
      id: 'slide-2',
      name: 'Two',
      background: { fill: '#ffffff' },
      transition: 'wipe' as const,
      notes: '',
      hidden: false,
      groups: [],
      elements: [heading('el-3', 'Second slide')],
    },
  ];
  return { ...base, slides: slides as unknown as Presentation['slides'] };
}

function renderViewer() {
  return render(<PublicPresentationViewer doc={deck()} title="Public deck" />);
}

beforeEach(() => {
  // jsdom has no matchMedia: the viewer asks it about reduced motion.
  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('public presentation viewer', () => {
  it('renders the deck without any sign-in or editor chrome', () => {
    renderViewer();
    expect(screen.getByTestId('public-presentation-viewer')).toBeTruthy();
    expect(screen.getByTestId('public-title').textContent).toBe('Public deck');
    // No studio chrome, no AI panel, no account menu.
    expect(screen.queryByTestId('studio-toolbar')).toBeNull();
    expect(screen.queryByTestId('agent-keepalive')).toBeNull();
    expect(document.body.textContent?.toLowerCase()).not.toContain('sign in');
  });

  it('shows the current slide and the total', () => {
    renderViewer();
    expect(screen.getByTestId('public-counter').textContent).toContain('1');
    expect(screen.getByTestId('public-counter').textContent).toContain('2');
    expect(screen.getByTestId('public-announcement').textContent).toMatch(/^Slide 1 of 2/);
  });

  it('renders the real slide content', () => {
    renderViewer();
    expect(screen.getByTestId('public-stage').textContent).toContain('Hello R1');
  });

  it('keeps the element animation instead of rendering the final state', () => {
    const { container } = renderViewer();
    const animated = Array.from(container.querySelectorAll<HTMLElement>('div')).find((el) =>
      (el.getAttribute('style') ?? '').includes('r1-mo-slide-up'),
    );
    expect(animated).toBeTruthy();
    const style = animated?.getAttribute('style') ?? '';
    // Duration and delay survive: the animation runs as configured.
    expect(style).toContain('0.8s');
    expect(style).toContain('0.2s');
  });

  it('plays the configured slide transition', () => {
    const { container } = renderViewer();
    const stage = container.querySelector<HTMLElement>('[data-slide-stage]')?.parentElement?.parentElement;
    expect(stage?.getAttribute('style') ?? '').toContain('r1-present-fade');
  });

  it('advances with the next button and with the keyboard', () => {
    renderViewer();
    fireEvent.click(screen.getByTestId('public-next'));
    expect(screen.getByTestId('public-announcement').textContent).toMatch(/^Slide 2 of 2/);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByTestId('public-announcement').textContent).toMatch(/^Slide 1 of 2/);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByTestId('public-announcement').textContent).toMatch(/^Slide 2 of 2/);
  });

  it('goes back with the previous button', () => {
    renderViewer();
    fireEvent.click(screen.getByTestId('public-next'));
    fireEvent.click(screen.getByTestId('public-prev'));
    expect(screen.getByTestId('public-announcement').textContent).toMatch(/^Slide 1 of 2/);
  });

  it('exposes a fullscreen control', () => {
    renderViewer();
    expect(screen.getByTestId('public-fullscreen')).toBeTruthy();
  });

  it('does not advance past the last slide', () => {
    renderViewer();
    fireEvent.click(screen.getByTestId('public-next'));
    fireEvent.click(screen.getByTestId('public-next'));
    expect(screen.getByTestId('public-announcement').textContent).toMatch(/^Slide 2 of 2/);
  });

  it('survives rapid navigation without skipping a slide', () => {
    renderViewer();
    for (let i = 0; i < 5; i += 1) fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByTestId('public-announcement').textContent).toMatch(/^Slide 2 of 2/);
    for (let i = 0; i < 5; i += 1) fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByTestId('public-announcement').textContent).toMatch(/^Slide 1 of 2/);
  });
});
