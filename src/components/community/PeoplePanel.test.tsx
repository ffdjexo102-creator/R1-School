// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import PeoplePanel from './PeoplePanel';

const mocks = vi.hoisted(() => ({
  requests: [] as Array<{
    id: string;
    sender_id: string;
    receiver_id: string;
    status: 'pending' | 'accepted' | 'rejected';
    created_at: string;
  }>,
  cancelError: false,
  cancelCalls: [] as string[],
}));

const stableT = (k: string, vars?: Record<string, unknown>) => {
  if (k === 'community.sentByYou') return `Sent by you (${vars?.count ?? 0})`;
  if (k === 'community.waitingForResponse') return 'Waiting for their response…';
  if (k === 'community.cancel') return 'Cancel';
  if (k === 'community.student') return 'Student';
  if (k === 'community.inviteUpdateFailed') return 'Could not update that invitation.';
  return k;
};
const stableFormatNumber = (n: number) => String(n);
const stableI18n = { t: stableT, formatNumber: stableFormatNumber };

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/context/ChatContext', () => ({
  useChat: () => ({ openConversationWithUser: vi.fn() }),
}));

vi.mock('@/lib/i18n/provider', () => ({
  useI18n: () => stableI18n,
}));

vi.mock('@/lib/supabase/social', () => ({
  getAllProfiles: vi.fn(async () => [
    {
      id: 'viewer-1',
      display_name: 'Youssouf',
      username: 'youssouf',
      bio: '',
      avatar_url: null,
      current_level: 1,
      xp_total: 0,
    },
    {
      id: 'target-student-default',
      display_name: 'Student',
      username: 'omar_k',
      bio: '',
      avatar_url: null,
      current_level: 1,
      xp_total: 0,
    },
  ]),
  getProfilesByIds: vi.fn(async (ids: string[]) =>
    ids.includes('target-beyond-cap')
      ? [
          {
            id: 'target-beyond-cap',
            display_name: 'Amira Hassan',
            username: 'amira_h',
            bio: '',
            avatar_url: null,
            current_level: 2,
            xp_total: 40,
          },
        ]
      : [],
  ),
  getFriendRequestsForUser: vi.fn(async () => [...mocks.requests]),
  getMyFriends: vi.fn(async () => []),
  subscribeToFriendRequests: vi.fn(() => ({ unsubscribe: vi.fn() })),
  cancelFriendRequest: vi.fn(async (id: string) => {
    mocks.cancelCalls.push(id);
    if (mocks.cancelError) throw new Error('Delete denied');
    mocks.requests = mocks.requests.filter((r) => r.id !== id);
  }),
  respondToFriendRequest: vi.fn(async () => {}),
  sendFriendRequest: vi.fn(async () => {}),
  removeFriend: vi.fn(async () => {}),
}));

beforeEach(() => {
  mocks.cancelCalls = [];
  mocks.cancelError = false;
  mocks.requests = [
    {
      id: 'req-1',
      sender_id: 'viewer-1',
      receiver_id: 'target-student-default',
      status: 'pending',
      created_at: '2026-12-13T10:00:00Z',
    },
    {
      id: 'req-2',
      sender_id: 'viewer-1',
      receiver_id: 'target-beyond-cap',
      status: 'pending',
      created_at: '2026-12-13T10:01:00Z',
    },
  ];
});

afterEach(() => {
  cleanup();
});

describe('PeoplePanel outgoing invitations cancel & profile display', () => {
  it('displays @username instead of placeholder "Student", hydrates missing profiles by id, and cancels via cancelFriendRequest', async () => {
    render(<PeoplePanel viewerId="viewer-1" />);

    const invTab = await screen.findByText(/community\.invitations/);
    fireEvent.click(invTab);

    await waitFor(() => {
      expect(screen.getByText('Sent by you (2)')).toBeTruthy();
    });

    expect(screen.getByText('@omar_k')).toBeTruthy();
    expect(screen.getByText('Amira Hassan')).toBeTruthy();
    expect(screen.queryByText('Student')).toBeNull();

    const cancelButtons = screen.getAllByRole('button', { name: 'Cancel' });
    expect(cancelButtons).toHaveLength(2);

    fireEvent.click(cancelButtons[0]);
    await waitFor(() => {
      expect(mocks.cancelCalls).toEqual(['req-1']);
      expect(screen.getByText('Sent by you (1)')).toBeTruthy();
    });
  });

  it('restores outgoing invitation and renders error alert when cancelFriendRequest fails', async () => {
    mocks.cancelError = true;
    render(<PeoplePanel viewerId="viewer-1" />);

    const invTab = await screen.findByText(/community\.invitations/);
    fireEvent.click(invTab);

    await waitFor(() => {
      expect(screen.getByText('Sent by you (2)')).toBeTruthy();
    });

    const cancelButtons = screen.getAllByRole('button', { name: 'Cancel' });
    fireEvent.click(cancelButtons[0]);

    await waitFor(() => {
      const alert = screen.getByRole('alert');
      expect(alert.textContent).toContain('Could not update that invitation.');
      expect(alert.className).toContain('border-[var(--color-border-error)]');
      expect(screen.getByText('Sent by you (2)')).toBeTruthy();
    });
  });
});
