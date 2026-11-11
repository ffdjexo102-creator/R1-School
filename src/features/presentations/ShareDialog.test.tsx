// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ShareDialog } from './ShareDialog';
import { I18nProvider } from '@/lib/i18n/provider';
import type { ShareState } from '@/lib/presentations/client';

// The Share dialog is the owner's window into the public link. It must tell
// the truth about the state, never rotate a live link behind the owner's
// back, and give clear feedback for every action.

const mocks = vi.hoisted(() => ({
  state: null as ShareState | null,
  put: [] as Record<string, unknown>[],
}));

vi.mock('@/lib/presentations/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/presentations/client')>();
  return {
    ...actual,
    getShareState: vi.fn(async () => {
      if (!mocks.state) throw new Error('Could not load sharing settings.');
      return mocks.state;
    }),
    setShareState: vi.fn(async (_id: string, input: Record<string, unknown>) => {
      mocks.put.push(input);
      const next: ShareState =
        input.visibility === 'private'
          ? {
              visibility: 'private',
              status: 'revoked',
              linkRole: mocks.state?.linkRole ?? 'view',
              token: null,
              url: null,
              updatedAt: new Date().toISOString(),
              revokedAt: new Date().toISOString(),
            }
          : {
              visibility: 'link',
              status: 'active',
              linkRole: (input.linkRole as ShareState['linkRole']) ?? mocks.state?.linkRole ?? 'view',
              token: 'tok_abcdefghijklmnop',
              url: 'https://example.test/presentation/share/tok_abcdefghijklmnop',
              updatedAt: new Date().toISOString(),
              revokedAt: '',
            };
      mocks.state = next;
      return next;
    }),
  };
});

function renderDialog(onClose = () => {}) {
  return render(
    <I18nProvider>
      <ShareDialog open presentationId="pres-1" title="My deck" onClose={onClose} />
    </I18nProvider>,
  );
}

beforeEach(() => {
  mocks.state = {
    visibility: 'private',
    status: 'private',
    linkRole: 'view',
    token: null,
    url: null,
    updatedAt: '',
    revokedAt: '',
  };
  mocks.put = [];
  Object.assign(navigator, {
    clipboard: { writeText: vi.fn(async () => {}) },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('share dialog', () => {
  it('shows the deck title and the private status', async () => {
    renderDialog();
    expect(screen.getByTestId('share-dialog-title').textContent).toBe('My deck');
    await waitFor(() => expect(screen.getByTestId('share-dialog-status')).toBeTruthy());
    expect(screen.getByTestId('share-dialog-status').textContent).toMatch(/only you/i);
  });

  it('creates a public link and displays it', async () => {
    renderDialog();
    await waitFor(() => expect(screen.getByTestId('share-dialog-status')).toBeTruthy());
    // "Anyone with the link" is the second option of the visibility switch.
    fireEvent.click(screen.getByRole('radio', { name: /anyone with the link can access/i }));
    await waitFor(() => expect(screen.getByTestId('share-dialog-link')).toBeTruthy());
    expect((screen.getByTestId('share-dialog-link') as HTMLInputElement).value).toContain(
      '/presentation/share/',
    );
    expect(mocks.put[0]).toEqual({ visibility: 'link' });
  });

  it('copies the link to the clipboard', async () => {
    renderDialog();
    await waitFor(() => expect(screen.getByTestId('share-dialog-status')).toBeTruthy());
    fireEvent.click(screen.getByRole('radio', { name: /anyone with the link can access/i }));
    await waitFor(() => expect(screen.getByTestId('share-dialog-link')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /copy link/i }));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled());
    expect((navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain(
      '/presentation/share/',
    );
  });

  it('revokes the link after an explicit confirmation', async () => {
    mocks.state = {
      visibility: 'link',
      status: 'active',
      linkRole: 'view',
      token: 'tok_abcdefghijklmnop',
      url: 'https://example.test/presentation/share/tok_abcdefghijklmnop',
      updatedAt: '',
      revokedAt: '',
    };
    renderDialog();
    await waitFor(() => expect(screen.getByTestId('share-dialog-link')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /revoke link/i }));
    // A confirmation is required before the link dies.
    const dialogs = await screen.findAllByRole('dialog');
    const confirmDialog = dialogs[dialogs.length - 1];
    fireEvent.click(within(confirmDialog).getByRole('button', { name: /revoke link/i }));
    await waitFor(() => expect(mocks.put.some((p) => p.visibility === 'private')).toBe(true));
  });

  it('regenerates only after a confirmation', async () => {
    mocks.state = {
      visibility: 'link',
      status: 'active',
      linkRole: 'view',
      token: 'tok_abcdefghijklmnop',
      url: 'https://example.test/presentation/share/tok_abcdefghijklmnop',
      updatedAt: '',
      revokedAt: '',
    };
    renderDialog();
    await waitFor(() => expect(screen.getByTestId('share-dialog-link')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /^new link$/i }));
    const dialogs = await screen.findAllByRole('dialog');
    const confirmDialog = dialogs[dialogs.length - 1];
    fireEvent.click(within(confirmDialog).getByRole('button', { name: /^new link$/i }));
    await waitFor(() => expect(mocks.put.some((p) => p.regenerate === true)).toBe(true));
  });

  it('closes on the close button', () => {
    const onClose = vi.fn();
    renderDialog(onClose);
    fireEvent.click(screen.getByLabelText(/close/i));
    expect(onClose).toHaveBeenCalled();
  });
});
