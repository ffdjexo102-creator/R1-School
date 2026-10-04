// @vitest-environment jsdom
//
// Minimized Agent contract:
//   1. Anchored to the top-right viewport edge (x = 100%, y = 0), inset by its
//      own dimensions + margin so it is always visible — never off-screen.
//   2. Dragging and resizing clamp to the viewport; the pill can never strand.
//   3. Restoring is a plain accessible button (click, Enter/Space, Escape).
//   4. Motion is motion-safe only; reduced-motion gets no animation.
//   5. Studio keeps ONE AgentPanel, always mounted hidden — minimizing never
//      unmounts the conversation (asserted against the Studio source, the
//      same way workspace-export pins the editor structure).

import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { clampPillPos, defaultPillPos, MinimizedAgent } from './MinimizedAgent';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('minimized pill anchoring', () => {
  it('defaults to the top-right edge, inset so it stays visible', () => {
    const pos = defaultPillPos({ w: 1280, h: 800 });
    // x = 100% minus its own width minus margin; y = 0 plus margin.
    expect(pos.x).toBe(1280 - 220 - 12);
    expect(pos.y).toBe(12);
    // Inside the viewport on both axes.
    expect(pos.x).toBeGreaterThan(0);
    expect(pos.x + 220).toBeLessThanOrEqual(1280);
  });

  it('clamps every edge so the pill can never go off-screen', () => {
    const vp = { w: 1280, h: 800 };
    expect(clampPillPos({ x: -500, y: -500 }, vp)).toEqual({ x: 12, y: 12 });
    const far = clampPillPos({ x: 5000, y: 5000 }, vp);
    expect(far.x + 220).toBeLessThanOrEqual(1280);
    expect(far.y + 44).toBeLessThanOrEqual(800);
    expect(far.x).toBeGreaterThan(0);
  });

  it('re-clamps into a smaller viewport instead of stranding', () => {
    const pos = clampPillPos({ x: 1000, y: 700 }, { w: 375, h: 667 });
    expect(pos.x + 220).toBeLessThanOrEqual(375);
    expect(pos.y + 44).toBeLessThanOrEqual(667);
  });

  it('clamps keyboard nudges to the viewport', () => {
    render(<MinimizedAgent onRestore={() => {}} />);
    const button = screen.getByTestId('minimized-agent-restore');
    fireEvent.keyDown(button, { key: 'ArrowLeft' });
    fireEvent.keyDown(button, { key: 'ArrowUp' });
    const pill = screen.getByTestId('minimized-agent');
    const left = Number.parseFloat((pill as HTMLElement).style.left || '0');
    const top = Number.parseFloat((pill as HTMLElement).style.top || '0');
    expect(left).toBeGreaterThanOrEqual(12);
    expect(top).toBeGreaterThanOrEqual(12);
  });
});

describe('minimized pill behaviour', () => {
  it('is fixed-positioned, so minimizing never shifts the editor layout', () => {
    render(<MinimizedAgent onRestore={() => {}} />);
    expect(screen.getByTestId('minimized-agent').className).toMatch(/fixed/);
  });

  it('restores on click without destroying anything itself', () => {
    const onRestore = vi.fn();
    render(<MinimizedAgent onRestore={onRestore} />);
    fireEvent.click(screen.getByTestId('minimized-agent-restore'));
    expect(onRestore).toHaveBeenCalledTimes(1);
  });

  it('restores on Escape for keyboard users', () => {
    const onRestore = vi.fn();
    render(<MinimizedAgent onRestore={onRestore} />);
    fireEvent.keyDown(screen.getByTestId('minimized-agent-restore'), { key: 'Escape' });
    expect(onRestore).toHaveBeenCalledTimes(1);
  });

  it('exposes an accessible name and a visible focus state', () => {
    render(<MinimizedAgent onRestore={() => {}} />);
    const button = screen.getByTestId('minimized-agent-restore');
    expect(button.getAttribute('aria-label')).toBeTruthy();
    expect(button.className).toMatch(/focus-visible:ring-2/);
  });

  it('animates motion-safe only and never under reduced motion', () => {
    render(<MinimizedAgent onRestore={() => {}} />);
    const pill = screen.getByTestId('minimized-agent');
    expect(pill.className).toMatch(/motion-safe:transition/);
    expect(pill.className).not.toMatch(/(^|\s)transition-/);
    expect(pill.className).not.toMatch(/(^|\s)animate-/);
  });

  it('stays compact on narrow viewports', () => {
    render(<MinimizedAgent onRestore={() => {}} />);
    const button = screen.getByTestId('minimized-agent-restore');
    expect(button.className).toMatch(/max-w-\[min\(78vw/);
  });
});

describe('Studio keeps the agent session alive', () => {
  const src = readFileSync(join(__dirname, 'Studio.tsx'), 'utf8');

  it('mounts exactly one AgentPanel', () => {
    expect(src.match(/<AgentPanel \/>/g)?.length ?? 0).toBe(1);
  });

  it('hides the panel instead of unmounting it', () => {
    expect(src).toContain('agent-keepalive');
    // The panel wrapper toggles `hidden`, never a conditional unmount.
    expect(src).toMatch(/dockTab === 'agent' \? 'h-full min-h-0' : 'hidden'/);
  });

  it('minimizes to the viewport-anchored pill, preserving the session', () => {
    expect(src).toContain('<MinimizedAgent onRestore=');
    expect(src).toContain('dockTab === \'agent\'');
  });

  it('hiding the panel (minimize) preserves the conversation', async () => {
    // The exact mechanism Studio relies on: `hidden` keeps the component
    // mounted, so the transcript survives a minimize/restore round-trip.
    const { AgentPanel } = await import('./AgentPanel');
    const { PresentationStoreProvider } = await import('./store');
    const { StudioContext } = await import('./Studio');
    const { applyCommand } = await import('@/lib/presentations/ops');
    const { createPresentation } = await import('@/lib/presentations/schema');

    let doc = createPresentation('Keepalive deck');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          status: 'discuss',
          reply: 'Slide 1 has one heading.',
          proposal: null,
          needsInput: null,
        }),
      })),
    );

    function Harness({ minimized }: { minimized: boolean }) {
      return (
        <PresentationStoreProvider initial={doc}>
          <StudioContext.Provider
            value={{
              presentationId: 'p-keepalive',
              formatVersion: 1,
              cropId: null,
              setCropId: () => {},
              uploadFor: async () => null,
            }}
          >
            <div data-testid="agent-keepalive" className={minimized ? 'hidden' : 'h-full min-h-0'}>
              <AgentPanel />
            </div>
          </StudioContext.Provider>
        </PresentationStoreProvider>
      );
    }

    const { rerender } = render(<Harness minimized={false} />);
    const composer = screen.getByLabelText('Agent instruction') as HTMLTextAreaElement;
    fireEvent.change(composer, { target: { value: 'what is on this slide?' } });
    fireEvent.keyDown(composer, { key: 'Enter' });
    await screen.findByText(/one heading/);

    // Minimize: hidden, not unmounted. Restore: visible again.
    rerender(<Harness minimized />);
    expect(screen.getByTestId('agent-keepalive').className).toMatch(/hidden/);
    rerender(<Harness minimized={false} />);

    // The conversation survived — nothing was destroyed or reset.
    expect(screen.getByText(/one heading/)).toBeTruthy();
    expect(screen.getByTestId('agent-transcript')).toBeTruthy();
  });
});
