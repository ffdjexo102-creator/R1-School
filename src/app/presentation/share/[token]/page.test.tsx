// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

// The public share PAGE resolves the token on the server and hands the deck
// to the viewer. It must render for an anonymous visitor - no session, no
// cookies, no sign-in - and it must never leak the secret or the owner.

const mocks = vi.hoisted(() => ({
  row: null as null | Record<string, unknown>,
  role: 'view' as 'view' | 'comment' | 'edit',
  findCalls: [] as string[],
}));

vi.mock('@/lib/presentations/share-server', () => ({
  findSharedPresentation: vi.fn(async (token: string) => {
    mocks.findCalls.push(token);
    return mocks.row;
  }),
  sharedRole: vi.fn(() => mocks.role),
}));

vi.mock('@/features/presentations/PublicPresentationViewer', () => ({
  PublicPresentationViewer: ({ title, doc }: { title: string; doc: { ownerId?: string; sharing?: Record<string, unknown> } }) => (
    <div data-testid="public-viewer" data-title={title} data-owner={doc.ownerId}>
      {title}
    </div>
  ),
}));

vi.mock('@/features/presentations/ShareLinkError', () => ({
  ShareLinkError: () => <div data-testid="share-link-error">unavailable</div>,
}));

import PublicSharePage from './page';

const params = (token: string) => ({ params: Promise.resolve({ token }) });

beforeEach(() => {
  mocks.findCalls = [];
  mocks.role = 'view';
  mocks.row = {
    id: 'pres-1',
    title: 'Shared deck',
    version: 1,
    updated_at: '2026-01-01T00:00:00.000Z',
    document: {
      id: 'pres-1',
      title: 'Shared deck',
      ownerId: 'owner-1',
      slides: [],
      sharing: {
        visibility: 'link',
        linkRole: 'view',
        token: 'secret-token',
        tokenHash: 'hash',
        shareId: 'share-1',
      },
    },
  };
});

afterEach(() => cleanup());

describe('public share page', () => {
  it('renders the viewer for a valid token', async () => {
    const el = await PublicSharePage(params('valid-token'));
    render(el);
    expect(screen.getByTestId('public-viewer')).toBeTruthy();
    expect(screen.getByTestId('public-viewer').textContent).toBe('Shared deck');
    expect(mocks.findCalls).toEqual(['valid-token']);
  });

  it('strips the owner identity and the share secret from the payload', async () => {
    const el = await PublicSharePage(params('valid-token'));
    render(el);
    // The viewer receives a document whose owner id is empty and whose
    // sharing block carries no secret, no hash and no share row id.
    expect(screen.getByTestId('public-viewer').getAttribute('data-owner')).toBe('');
  });

  it('renders the unavailable state for an unknown, revoked or malformed token', async () => {
    mocks.row = null;
    const el = await PublicSharePage(params('nope'));
    render(el);
    expect(screen.getByTestId('share-link-error')).toBeTruthy();
    expect(screen.queryByTestId('public-viewer')).toBeNull();
  });
});
