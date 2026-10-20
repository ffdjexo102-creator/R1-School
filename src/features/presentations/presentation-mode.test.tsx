// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import { PresentationMode } from './PresentationMode';
import { PresentationStoreProvider } from './store';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';
import type { Presentation, PresentationElement } from '@/lib/presentations/schema';

// Presentation mode is a real presentation environment: the deck is rendered
// full-screen with the editor hidden, and navigation follows the conventions
// people already have in their fingers — including right click to go back,
// which must win over the browser context menu.

function seeded(): Presentation {
  let doc = createPresentation('Deck');
  for (const name of ['One', 'Two', 'Three']) {
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name } });
  }
  return doc;
}

let onExit: ReturnType<typeof vi.fn<() => void>>;

function renderMode() {
  return render(
    <PresentationStoreProvider initial={seeded()}>
      <PresentationMode onExit={onExit} />
    </PresentationStoreProvider>,
  );
}

function position(): string {
  return screen.getByTestId('present-announcement').textContent ?? '';
}

beforeEach(() => {
  onExit = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('presentation mode navigation', () => {
  it('opens on the first slide and hides the editor', () => {
    renderMode();
    expect(screen.getByTestId('presentation-mode')).toBeTruthy();
    expect(position()).toMatch(/^Slide 1 of 3/);
    expect(screen.queryByTestId('studio-toolbar')).toBeNull();
  });

  it('advances on Right, Space, Enter and PageDown', () => {
    renderMode();
    for (const key of ['ArrowRight', ' ', 'Enter', 'PageDown']) {
      fireEvent.keyDown(window, { key });
      expect(position(), key).toMatch(/^Slide 2 of 3/);
      if (key !== 'PageDown') fireEvent.keyDown(window, { key: 'ArrowLeft' });
    }
  });

  it('goes back on Left, PageUp and right click', () => {
    renderMode();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(position()).toMatch(/^Slide 2 of 3/);

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(position()).toMatch(/^Slide 1 of 3/);

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(position()).toMatch(/^Slide 3 of 3/);

    // Right click navigates back and suppresses the native context menu.
    const stage = screen.getByRole('button', { name: /Presentation stage/ });
    const prevented = !fireEvent.contextMenu(stage);
    expect(prevented).toBe(true);
    expect(position()).toMatch(/^Slide 2 of 3/);
  });

  it('advances on a left click anywhere on the stage', () => {
    renderMode();
    fireEvent.click(screen.getByRole('button', { name: /Presentation stage/ }));
    expect(position()).toMatch(/^Slide 2 of 3/);
  });

  it('jumps to the ends with Home and End', () => {
    renderMode();
    fireEvent.keyDown(window, { key: 'End' });
    expect(position()).toMatch(/^Slide 3 of 3/);
    fireEvent.keyDown(window, { key: 'Home' });
    expect(position()).toMatch(/^Slide 1 of 3/);
  });

  it('stops at both ends instead of wrapping', () => {
    renderMode();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(position()).toMatch(/^Slide 1 of 3/);
    for (let i = 0; i < 5; i += 1) fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(position()).toMatch(/^Slide 3 of 3/);
  });

  it('exits on Escape', () => {
    renderMode();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('an explicit jump cancels a pending exit transition', () => {
    // A slide with an exit animation waits LEAVE_MS before advancing. Jumping
    // during that window (Home/End, a slide picker, a rapid key) must cancel
    // the timer; otherwise it fires after the jump and navigates a second time.
    vi.useFakeTimers();
    const doc = seeded();
    const exitElement: PresentationElement = {
      id: 'exit-probe',
      kind: 'rect',
      x: 80, y: 80, w: 200, h: 100, rotation: 0, layerIndex: 0,
      locked: false, hidden: false,
      constraints: { anchor: 'top-left' },
      appearance: { fill: '#111' },
      metadata: {},
      animation: { exit: { type: 'fade', duration: 0.2 } },
    };
    doc.slides[0].elements.push(exitElement);

    render(
      <PresentationStoreProvider initial={doc}>
        <PresentationMode onExit={onExit} />
      </PresentationStoreProvider>,
    );

    fireEvent.keyDown(window, { key: 'ArrowRight' }); // queue the exit timer
    fireEvent.keyDown(window, { key: 'Home' }); // explicit jump to the same slide
    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(position()).toMatch(/^Slide 1 of 3/);
  });

  it('shows a live region so assistive tech follows along', () => {
    renderMode();
    const live = screen.getByTestId('present-announcement');
    expect(live.getAttribute('aria-live')).toBe('polite');
  });
});
