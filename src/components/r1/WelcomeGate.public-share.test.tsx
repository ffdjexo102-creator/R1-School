// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

// The client-side Welcome gate is the layer that sends a visitor WITHOUT a
// session to the sign-in page. It used to do that on EVERY path except
// /forbidden - including a public presentation share link, which is a
// capability URL and must stay anonymous.
//
// These tests pin the fixed behaviour in both directions: the public share
// route is allowed through, and the authenticated workspace is still gated.

let pathname = '/dashboard';
const replace = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
}));

// An anonymous visitor: no local session at all.
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }),
}));

vi.mock('@/lib/r1/me-client', () => ({
  fetchR1Me: async () => ({ status: 401, ok: false, json: async () => ({}) }),
}));

import { WelcomeGate } from './WelcomeGate';

beforeEach(() => {
  pathname = '/dashboard';
  replace.mockClear();
});

afterEach(() => cleanup());

describe('WelcomeGate - public presentation share routes', () => {
  it('allows an anonymous visitor through on the canonical share route', async () => {
    pathname = '/presentation/share/abc123';
    render(
      <WelcomeGate>
        <div data-testid="viewer">deck</div>
      </WelcomeGate>,
    );
    await vi.waitFor(() => expect(screen.getByTestId('viewer')).toBeTruthy());
    expect(replace).not.toHaveBeenCalledWith('/auth/login');
  });

  it('allows an anonymous visitor through on the legacy short link', async () => {
    pathname = '/s/abc123';
    render(
      <WelcomeGate>
        <div data-testid="viewer">deck</div>
      </WelcomeGate>,
    );
    await vi.waitFor(() => expect(screen.getByTestId('viewer')).toBeTruthy());
    expect(replace).not.toHaveBeenCalledWith('/auth/login');
  });

  it('still sends an anonymous visitor to the sign-in page on a private route', async () => {
    pathname = '/dashboard';
    render(
      <WelcomeGate>
        <div data-testid="private">dashboard</div>
      </WelcomeGate>,
    );
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/auth/login'));
    expect(screen.queryByTestId('private')).toBeNull();
  });
});
