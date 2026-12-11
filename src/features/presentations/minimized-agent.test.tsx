// @vitest-environment jsdom
//
// Minimized Agent contract:
//   1. The anchor lives in the STYLESHEET (studio-mobile.css), not in JS, so a
//      media query can move it — top-right on desktop, bottom-end on a phone
//      where the top-right slot belongs to the shared app header. The component
//      must therefore render with NO inline position until the user drags.
//   2. Dragging and resizing clamp to the viewport; the pill can never strand.
//      Both work from the CSS anchor too, so a fresh pill is still draggable.
//   3. Restoring is a plain accessible button (click, Enter/Space, Escape).
//   4. Motion is motion-safe only; reduced-motion gets no animation.
//   5. Studio keeps ONE AgentPanel, always mounted hidden — minimizing never
//      unmounts the conversation (asserted against the Studio source, the
//      same way workspace-export pins the editor structure).

import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { clampPillPos, defaultPillPos, MinimizedAgent } from './MinimizedAgent';

function installMemoryStorageIfMissing() {
  if (typeof window.localStorage?.getItem === 'function' && typeof window.localStorage?.clear === 'function') {
    return;
  }
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, 'localStorage', { value: mockStorage, configurable: true });
  Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, configurable: true });
}

beforeEach(() => {
  installMemoryStorageIfMissing();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage?.clear?.();
});

describe('minimized pill anchoring', () => {
  it('renders with no inline position, so the stylesheet owns the anchor', () => {
    render(<MinimizedAgent onRestore={() => {}} />);
    const pill = screen.getByTestId('minimized-agent') as HTMLElement;
    // A single inline left/top/right/bottom (or `inset`) would outrank the
    // stylesheet and freeze the pill at whatever width JS first measured — the
    // regression that pinned the pill over the phone app header.
    expect(pill.style.left).toBe('');
    expect(pill.style.top).toBe('');
    expect(pill.style.right).toBe('');
    expect(pill.style.bottom).toBe('');
    expect(pill.style.inset).toBe('');
  });

  it('persists nothing until the user actually drags', () => {
    render(<MinimizedAgent onRestore={() => {}} />);
    // Writing the default anchor back to storage is what let a stale position
    // outlive the layout that produced it.
    expect(window.localStorage.getItem('r1-agent-pill-pos-v1')).toBeNull();
  });

  it('still drags from the CSS anchor (no stored position)', () => {
    render(<MinimizedAgent onRestore={() => {}} />);
    const pill = screen.getByTestId('minimized-agent');
    const button = screen.getByTestId('minimized-agent-restore');
    fireEvent.pointerDown(button, { pointerId: 1, pointerType: 'touch', clientX: 200, clientY: 200 });
    fireEvent.pointerMove(button, { pointerId: 1, pointerType: 'touch', clientX: 210, clientY: 205 });
    const after = pill as HTMLElement;
    expect(after.style.left).not.toBe('');
    expect(Number.parseFloat(after.style.left)).toBeGreaterThanOrEqual(12);
  });

  it('restores a previously dragged position and releases the CSS anchor', () => {
    window.localStorage.setItem('r1-agent-pill-pos-v1', JSON.stringify({ x: 40, y: 60 }));
    render(<MinimizedAgent onRestore={() => {}} />);
    const pill = screen.getByTestId('minimized-agent') as HTMLElement;
    expect(Number.parseFloat(pill.style.left)).toBe(40);
    expect(Number.parseFloat(pill.style.top)).toBe(60);
    // The CSS anchor must not still apply and stretch the pill.
    expect(pill.style.right).toBe('auto');
    expect(pill.style.bottom).toBe('auto');
  });

  it('keeps the documented desktop anchor reference', () => {
    const pos = defaultPillPos({ w: 1280, h: 800 });
    // Anchored bottom-right, clear of AppShell top header and bottom zoom strip.
    expect(pos.x).toBe(1280 - 220 - 16);
    expect(pos.y).toBe(800 - 44 - 44);
    expect(pos.y).toBeGreaterThanOrEqual(64);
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

  it('a completed drag repositions without restoring the panel', () => {
    // Browsers fire click after pointerup. Before the fix, endDrag cleared the
    // drag before that click arrived, so every reposition also reopened the
    // dock. The whole gesture has to be simulated, not just pointermove.
    const onRestore = vi.fn();
    render(<MinimizedAgent onRestore={onRestore} />);
    const pill = screen.getByTestId('minimized-agent') as HTMLElement;
    const button = screen.getByTestId('minimized-agent-restore');
    fireEvent.pointerDown(button, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 200, clientY: 200 });
    fireEvent.pointerMove(button, { pointerId: 1, pointerType: 'mouse', clientX: 260, clientY: 240 });
    fireEvent.pointerUp(button, { pointerId: 1, pointerType: 'mouse', clientX: 260, clientY: 240 });
    fireEvent.click(button, { clientX: 260, clientY: 240 });
    expect(onRestore).not.toHaveBeenCalled();
    expect(pill.style.left).not.toBe('');
    // The suppression is per gesture: the next plain click still restores.
    fireEvent.click(button);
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

  it('hides the docked agent panel instead of unmounting it', () => {
    expect(src).toContain('agent-keepalive');
    expect(src).toContain('agent-sidebar');
    // The docked panel wrapper toggles `hidden`, never a conditional unmount.
    expect(src).toMatch(/agentOpen && !presenting \? 'flex' : 'hidden'/);
    expect(src).toMatch(/agentOverlayVisibleClass\(agentOpen, presenting\)/);
  });

  it('collapses to a docked right-edge opener rail, preserving the session', () => {
    expect(src).toContain('data-testid="agent-rail-open"');
    expect(src).toContain('agentOpen');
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
