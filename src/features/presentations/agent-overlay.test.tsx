// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

afterEach(() => {
  cleanup();
});

describe('Studio AI Agent floating overlay', () => {
  it('opens the AI Agent as a non-blocking overlay while canvas and properties remain visible underneath', () => {
    let doc = createPresentation('Overlay Test Deck');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });

    render(<Studio presentationId="pres-overlay-1" initial={doc} />);

    const hasHiddenClass = (el: HTMLElement) => el.className.split(/\s+/).includes('hidden');

    // Both canvas and properties dock start mounted & visible; overlay is minimized as pill
    expect(screen.getByTestId('workspace-canvas')).toBeTruthy();
    expect(screen.getByTestId('workspace-dock')).toBeTruthy();
    const overlayBefore = screen.getByTestId('agent-overlay');
    expect(hasHiddenClass(overlayBefore)).toBe(true);

    // Open overlay from MinimizedAgent pill
    fireEvent.click(screen.getByTestId('minimized-agent-restore'));
    expect(hasHiddenClass(overlayBefore)).toBe(false);
    expect(overlayBefore.getAttribute('aria-modal')).toBe('false');

    // Workspace canvas and right properties dock stay mounted & visible concurrently
    expect(screen.getByTestId('workspace-canvas')).toBeTruthy();
    expect(hasHiddenClass(screen.getByTestId('workspace-dock'))).toBe(false);

    // Minimize hides overlay without unmounting keepalive container
    fireEvent.click(screen.getByLabelText('Minimize AI Agent'));
    expect(hasHiddenClass(screen.getByTestId('agent-keepalive'))).toBe(true);
  });
});
