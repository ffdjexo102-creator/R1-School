// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { createGoldenV3NativeDeck } from '@/lib/presentations/v4/__fixtures__/golden-v3';
import {
  createGoldenV4FhdDeck,
  createGoldenV4HdBundle,
} from '@/lib/presentations/v4/__fixtures__/golden-v4';
import {
  FakePlaybackClock,
  PackageAssetLoader,
} from '@/lib/presentations/v4';
import { AnimatedSlideStage } from './AnimatedSlideStage';

afterEach(() => {
  cleanup();
});

describe('AnimatedSlideStage (Studio 4.0 React Stage Integration)', () => {
  it('renders Golden v4 HD deck with compiled theme tokens, progressive fragment stepping, and HyperFrames scene sync', () => {
    const { presentation, registry } = createGoldenV4HdBundle();
    const loader = new PackageAssetLoader(registry);
    const clock = new FakePlaybackClock(0);

    const { unmount } = render(
      <AnimatedSlideStage
        presentation={presentation}
        assetLoader={loader}
        clock={clock}
        showControls
      />,
    );

    const shell = screen.getByTestId('r1-animated-stage-shell');
    expect(shell.getAttribute('data-stage-resolution')).toBe('1280x720');

    const stage = screen.getByTestId('r1-animated-slide-stage');
    expect(stage.getAttribute('data-slide-id')).toBe('slide-v4-hero');
    expect(stage.style.getPropertyValue('--r1-color-primary')).toBe('#38BDF8');

    // Step 0 -> Step 1: Golden v4 slide 0 combines frag-1 (onClick) + frag-2 (afterPrevious) into 1 build step
    const titleEl = stage.querySelector('[data-r1-el-id="el-v4-title"]')!;
    const imgEl = stage.querySelector('[data-r1-el-id="el-v4-img"]')!;
    expect(titleEl.getAttribute('data-r1-fragment-visible')).toBe('false');
    expect(imgEl.getAttribute('data-r1-fragment-visible')).toBe('false');

    fireEvent.click(screen.getByTestId('r1-ctrl-next-fragment'));
    expect(titleEl.getAttribute('data-r1-fragment-visible')).toBe('true');
    expect((titleEl as HTMLElement).style.opacity).toBe('1');
    expect(imgEl.getAttribute('data-r1-fragment-visible')).toBe('true');
    expect((imgEl as HTMLElement).style.visibility).toBe('visible');

    // Verify offline image asset resolved to local URL (never https://)
    const renderedImg = imgEl.querySelector('img');
    expect(renderedImg).not.toBeNull();
    expect(renderedImg?.getAttribute('src') ?? '').toMatch(/^(?:blob:|data:image\/png)/);

    // Step backward reverses back to step 0
    fireEvent.click(screen.getByTestId('r1-ctrl-prev-fragment'));
    expect(titleEl.getAttribute('data-r1-fragment-visible')).toBe('false');
    expect(imgEl.getAttribute('data-r1-fragment-visible')).toBe('false');

    // Navigate to slide 2 (HyperFrames 1920x1080 scene scaled cleanly inside 1280x720)
    fireEvent.click(screen.getByTestId('r1-ctrl-next-slide'));
    expect(screen.getByTestId('r1-animated-slide-stage').getAttribute('data-slide-id')).toBe(
      'slide-v4-hf',
    );
    const hfLayer = screen.getByTestId('r1-hyperframes-scene-layer');
    expect(hfLayer.querySelector('[data-composition-id="comp-main-2"]')).not.toBeNull();

    // Play / Pause / Stop controls update status cleanly
    fireEvent.click(screen.getByTestId('r1-ctrl-play'));
    expect(screen.getByTestId('r1-ctrl-status').textContent).toContain('playing');
    fireEvent.click(screen.getByTestId('r1-ctrl-pause'));
    expect(screen.getByTestId('r1-ctrl-status').textContent).toContain('paused');

    // Change speed via modern custom Select and clean unmount
    const rateTrigger = screen.getByTestId('r1-ctrl-rate').querySelector('[role="combobox"]') as HTMLElement;
    fireEvent.click(rateTrigger);
    fireEvent.click(screen.getByRole('option', { name: '1.5x' }));
    expect(screen.getByTestId('r1-ctrl-status').textContent).toContain('Slide 2/2');

    fireEvent.click(screen.getByTestId('r1-ctrl-stop'));
    expect(screen.getByTestId('r1-ctrl-status').textContent).toContain('Slide 1/2');
    expect(screen.getByTestId('r1-ctrl-status').textContent).toContain('stopped');

    unmount();
    loader.dispose();
  });

  it('steps sequentially through multiple independent onClick fragment steps cleanly', () => {
    const { presentation } = createGoldenV4HdBundle();
    const multiStepDeck = {
      ...presentation,
      slides: [
        {
          ...presentation.slides[0],
          animation: {
            ...presentation.slides[0].animation!,
            fragments: [
              { id: 's1', index: 0, label: 'First', timeMs: 0, trigger: 'onClick' as const, targetElementIds: ['el-v4-title'] },
              { id: 's2', index: 1, label: 'Second', timeMs: 500, trigger: 'onClick' as const, targetElementIds: ['el-v4-img', 'el-v4-svg'] },
            ],
          },
        },
      ],
    };

    render(<AnimatedSlideStage presentation={multiStepDeck} showControls />);
    const stage = screen.getByTestId('r1-animated-slide-stage');
    const titleEl = stage.querySelector('[data-r1-el-id="el-v4-title"]')!;
    const imgEl = stage.querySelector('[data-r1-el-id="el-v4-img"]')!;

    fireEvent.click(screen.getByTestId('r1-ctrl-next-fragment'));
    expect(titleEl.getAttribute('data-r1-fragment-visible')).toBe('true');
    expect(imgEl.getAttribute('data-r1-fragment-visible')).toBe('false');

    fireEvent.click(screen.getByTestId('r1-ctrl-next-fragment'));
    expect(imgEl.getAttribute('data-r1-fragment-visible')).toBe('true');
    expect(screen.getByTestId('r1-ctrl-status').textContent).toContain('Step 2/2');
  });

  it('renders Full-HD 1920x1080 stage dimensions accurately', () => {
    const fhdDoc = createGoldenV4FhdDeck();
    render(<AnimatedSlideStage presentation={fhdDoc} showControls={false} />);
    const shell = screen.getByTestId('r1-animated-stage-shell');
    expect(shell.getAttribute('data-stage-resolution')).toBe('1920x1080');
  });

  it('adapts and renders existing legacy v3 decks cleanly with reduced motion support', () => {
    const v3Deck = createGoldenV3NativeDeck();
    render(<AnimatedSlideStage presentation={v3Deck} reducedMotionOverride showControls />);

    const shell = screen.getByTestId('r1-animated-stage-shell');
    expect(shell.getAttribute('data-reduced-motion')).toBe('true');
    expect(screen.getByTestId('r1-animated-slide-stage').getAttribute('data-slide-id')).toBe(
      'slide-v3-cover',
    );
    expect(screen.getByTestId('r1-ctrl-status').textContent).toContain('Step 0/1');

    fireEvent.click(screen.getByTestId('r1-ctrl-next-fragment'));
    expect(screen.getByTestId('r1-ctrl-status').textContent).toContain('Step 1/1');
  });
});
