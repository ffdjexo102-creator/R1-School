// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';
import { Studio } from './Studio';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

vi.mock('./useAutosave', () => ({
  useAutosave: () => ({ status: 'saved', saveNow: vi.fn(), lastSaved: null }),
}));

vi.mock('@/lib/hooks/useMediaQuery', () => ({
  useIsPhoneLayout: () => false,
}));

beforeEach(() => {
  if (typeof window !== 'undefined') {
    window.localStorage?.clear?.();
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        feature: 'presentation',
        configured: true,
        options: [],
        selection: null,
        featureSelected: false,
      }),
    })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  if (typeof window !== 'undefined') {
    window.localStorage?.clear?.();
  }
});

describe('Studio docked AI Agent sidebar & chats slider', () => {
  it('docks the AI Agent on the right side without blocking canvas/properties, collapses to rail, switches chats, and toggles media tray', () => {
    let doc = createPresentation('Docked Agent Test Deck');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });

    render(<Studio presentationId="pres-docked-1" initial={doc} />);

    const hasHiddenClass = (el: HTMLElement) => el.className.split(/\s+/).includes('hidden');

    // Desktop starts with canvas, properties dock, and docked agent sidebar mounted & visible
    expect(screen.getByTestId('workspace-canvas')).toBeTruthy();
    expect(hasHiddenClass(screen.getByTestId('workspace-dock'))).toBe(false);
    const sidebar = screen.getByTestId('agent-sidebar');
    expect(hasHiddenClass(sidebar)).toBe(false);
    expect(screen.getByTestId('agent-resize-handle')).toBeTruthy();
    expect(screen.queryByTestId('agent-rail-open')).toBeNull();
    expect(screen.queryByTestId('agent-overlay')).toBeNull();

    // Collapsing hides keepalive/sidebar cleanly and shows docked opener rail without floating modal overlap
    fireEvent.click(screen.getByLabelText('Collapse AI Agent'));
    expect(hasHiddenClass(screen.getByTestId('agent-sidebar'))).toBe(true);
    expect(hasHiddenClass(screen.getByTestId('agent-keepalive'))).toBe(true);
    const railOpener = screen.getByTestId('agent-rail-open');
    expect(railOpener).toBeTruthy();

    // Clicking the docked opener rail restores the sidebar and keepalive session
    fireEvent.click(railOpener);
    expect(hasHiddenClass(screen.getByTestId('agent-sidebar'))).toBe(false);
    expect(hasHiddenClass(screen.getByTestId('agent-keepalive'))).toBe(false);

    // Antigravity-style chats slider opens and creates/adds sessions
    const chatsSlider = screen.getByTestId('agent-chats-slider');
    expect(chatsSlider.getAttribute('aria-hidden')).toBe('true');
    fireEvent.click(screen.getByTestId('agent-chats-toggle'));
    expect(chatsSlider.getAttribute('aria-hidden')).toBe('false');
    const listBefore = screen.getByTestId('agent-chats-list').querySelectorAll('li').length;
    expect(listBefore).toBe(1);
    fireEvent.click(screen.getByTestId('agent-new-chat'));
    const listAfter = screen.getByTestId('agent-chats-list').querySelectorAll('li').length;
    expect(listAfter).toBe(2);

    // Dedicated user image tray toggles cleanly inside the agent panel
    expect(screen.queryByTestId('agent-media-tray')).toBeNull();
    fireEvent.click(screen.getByTestId('agent-media-toggle'));
    expect(screen.getByTestId('agent-media-tray')).toBeTruthy();
  });
});
