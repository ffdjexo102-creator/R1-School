// @vitest-environment jsdom
//
// The page is where the phone redesign could have leaked into desktop. Two
// contracts are pinned here:
//
//   1. DESKTOP IS THE SAME PAGE. The masthead and both `R1Section`s are the
//      pre-existing markup, wrapped in `hidden md:block` — which is `display:
//      block` at every width at or above 768px — and the phone branch is
//      `md:hidden`. `space-y-10` still sees the same number of direct children,
//      so the 1440px layout is unchanged.
//   2. THE PHONE FLOW CANNOT RUN ON A DESKTOP SESSION. It is gated on the same
//      `max-width: 767.98px` query the stylesheet uses, so a desktop session
//      never mounts it — which means it never fetches the model catalogue and
//      never opens a generation path. And because the gate is JS while the
//      wrappers are CSS, the two can never disagree about which layout is live.
//
// One further guarantee is structural: the deck list is fetched ONCE, whatever
// the layout, because both branches read the same `rows`. And the phone branch
// is gated on BOTH the media query and `isPhone`, so a desktop session pays
// nothing for it — not even the extra DOM.

import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n/provider';
import { MOBILE_LAYOUT_QUERY } from '@/lib/hooks/useMediaQuery';
import PresentationsPage from '@/app/(app)/presentations/page';

const routerPush = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: routerPush }) }));

const SOURCE = readFileSync(join(process.cwd(), 'src/app/(app)/presentations/page.tsx'), 'utf8');

function stubViewport(phone: boolean) {
  (window as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({
    matches: q === MOBILE_LAYOUT_QUERY ? phone : false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  });
}

const calls: string[] = [];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    calls.push(`${method} ${url}`);
    if (url === '/api/presentations') {
      return { ok: true, status: 200, json: async () => ({ presentations: [{ id: 'd1', title: 'Ottoman deck', version: 3, updated_at: '2026-10-01', created_at: '2026-09-01' }] }) };
    }
    if (url.startsWith('/api/ai/selection')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          feature: 'presentation', configured: true,
          options: [{ key: 'gemini||m', modelId: 'm', providerId: 'gemini', providerLabel: 'Gemini', connectionId: null, source: 'gemini' }],
          selection: { modelId: 'm', optionKey: 'gemini||m', providerId: 'gemini', providerLabel: 'Gemini', source: 'default' },
          featureSelected: false,
        }),
      };
    }
    if (url === '/api/presentations' && method === 'POST') {
      return { ok: true, status: 201, json: async () => ({ presentation: { id: 'd2', title: 'x', version: 1, updated_at: '', created_at: '' } }) };
    }
    throw new Error(`unexpected ${method} ${url}`);
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const renderPage = () =>
  render(
    <I18nProvider initialLocale="en">
      <PresentationsPage />
    </I18nProvider>,
  );

describe('desktop layout', () => {
  beforeEach(() => stubViewport(false));

  it('renders the original create row and deck ledger, never the phone flow', async () => {
    renderPage();
    await screen.findByText('Ottoman deck');

    // Desktop: the inline create input, the ledger hint count (no repeated masthead).
    expect(screen.queryByText('Presentations')).toBeNull();
    expect(screen.getByLabelText('Presentation title')).toBeTruthy();
    expect(screen.getByText('Create')).toBeTruthy();
    expect(screen.getByText('Ottoman deck')).toBeTruthy();

    // Phone: absent entirely — no create CTA, no card list, no generator.
    expect(screen.queryByTestId('phone-shelf')).toBeNull();
    expect(screen.queryByTestId('mobile-generator')).toBeNull();
  });

  it('never mounts the phone flow, so it never fetches the model catalogue', async () => {
    renderPage();
    await screen.findByText('Ottoman deck');
    await waitFor(() => expect(calls).toContain('GET /api/presentations'));
    expect(calls.filter((c) => c.startsWith('GET /api/ai/selection'))).toHaveLength(0);
  });
});

describe('phone layout', () => {
  beforeEach(() => stubViewport(true));

  it('shows one primary action, one real shortcut and the existing decks', async () => {
    renderPage();
    const shelf = await screen.findByTestId('phone-shelf');

    expect(screen.getByTestId('phone-create')).toBeTruthy();
    expect(screen.getByTestId('phone-blank')).toBeTruthy();

    // Desktop's inline title field is still in the document — it has to be, or
    // a phone would flash the wrong layout for a frame — but it sits inside a
    // wrapper the stylesheet hides below 768px.
    const desktopInput = screen.getByLabelText('Presentation title');
    expect(desktopInput.closest('.hidden')?.className).toContain('md:block');

    // The deck title appears in both renderings — the desktop one is in the
    // document but `hidden md:block`. The phone card must be the visible one,
    // and it must point at the real Studio route.
    const card = within(shelf).getByText('Ottoman deck');
    expect(card.closest('a')?.getAttribute('href')).toBe('/presentations/d1');
  });

  it('fetches the deck list exactly once for both branches', async () => {
    renderPage();
    await screen.findByTestId('phone-shelf');
    await waitFor(() => expect(calls).toContain('GET /api/presentations'));
    expect(calls.filter((c) => c === 'GET /api/presentations')).toHaveLength(1);
  });

  it('opens the guided flow and closes back to the shelf', async () => {
    renderPage();
    await screen.findByTestId('phone-shelf');

    fireEvent.click(screen.getByTestId('phone-create'));
    await screen.findByTestId('mobile-generator');
    // The flow is its own history entry, so the phone's Back closes the flow
    // rather than leaving the page.
    expect(window.history.state.r1PresentationFlow).toBe(true);

    fireEvent.click(screen.getByText('Close'));
    await screen.findByTestId('phone-shelf');
  });

  it('closes the guided flow on browser Back', async () => {
    renderPage();
    await screen.findByTestId('phone-shelf');
    fireEvent.click(screen.getByTestId('phone-create'));
    await screen.findByTestId('mobile-generator');

    window.history.back();
    await waitFor(() => expect(screen.getByTestId('phone-shelf')).toBeTruthy());
  });

  it('the blank shortcut is a real create, not a stub', async () => {
    renderPage();
    await screen.findByTestId('phone-shelf');
    // `window.location.href` is not writable in jsdom, so assert the request
    // the shortcut actually makes rather than the navigation it then performs.
    Object.defineProperty(window, 'location', { value: { href: '' }, writable: true });
    fireEvent.click(screen.getByTestId('phone-blank'));
    await waitFor(() => expect(calls).toContain('POST /api/presentations'));
  });
});

describe('source-level guarantees', () => {
  it('keeps the phone branch out of the desktop DOM entirely', () => {
    expect(SOURCE.match(/<div className="hidden md:block">/g)).toHaveLength(2);
    expect(SOURCE.match(/<div className="md:hidden">/g)).toHaveLength(1);
    expect(SOURCE).toMatch(/\{isPhone && \(\s*<div className="md:hidden">/);
  });

  it('gates the phone flow on the phone media query, not on a second breakpoint', () => {
    expect(SOURCE).toContain('const isPhone = useIsPhoneLayout();');
    expect(SOURCE).toContain('const phoneFlow = isPhone && flowOpen;');
  });

  it('adds no second deck-list fetch', () => {
    expect(SOURCE.match(/listPresentations\(\)/g)).toHaveLength(1);
  });
});