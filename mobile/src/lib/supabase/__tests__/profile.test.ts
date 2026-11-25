import { describe, expect, it, jest, beforeEach } from '@jest/globals';

import {
  deleteProfileAvatar,
  syncProfileToDb,
  updateMyProfile,
  uploadProfileAvatar,
} from '../profile';

const mockRpc = jest.fn<(...args: unknown[]) => Promise<{ data: unknown; error: unknown }>>();
const mockUpload = jest.fn<(...args: unknown[]) => Promise<{ error: unknown }>>();
const mockGetPublicUrl = jest.fn<(...args: unknown[]) => { data: { publicUrl: string } }>();
const mockRemove = jest.fn<(...args: unknown[]) => Promise<{ error: unknown }>>();

jest.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => ({
    rpc: mockRpc,
    storage: {
      from: () => ({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
        remove: mockRemove,
        list: jest.fn(async () => ({ data: [], error: null })),
      }),
    },
  }),
}));

describe('updateMyProfile / syncProfileToDb (RPC)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('calls update_my_profile RPC with null for omitted fields', async () => {
    mockRpc.mockResolvedValueOnce({ data: { ok: true }, error: null });

    const res = await updateMyProfile({ displayName: ' Ada Lovelace ' });
    expect(res).toEqual({ ok: true });
    expect(mockRpc).toHaveBeenCalledWith('update_my_profile', {
      p_display_name: 'Ada Lovelace',
      p_username: null,
      p_bio: null,
      p_avatar_url: null,
    });
  });

  it('reports username_taken cleanly when RPC refuses', async () => {
    mockRpc.mockResolvedValueOnce({ data: { ok: false, reason: 'username_taken' }, error: null });

    const res = await updateMyProfile({ username: 'Ada' });
    expect(res).toEqual({ ok: false, reason: 'username_taken' });
  });

  it('retries syncProfileToDb with a suffixed username on collision', async () => {
    mockRpc
      .mockResolvedValueOnce({ data: { ok: false, reason: 'username_taken' }, error: null })
      .mockResolvedValueOnce({ data: { ok: true }, error: null });

    await syncProfileToDb({
      id: 'user-12345678',
      displayName: 'Ada',
      username: 'ada',
    });

    expect(mockRpc).toHaveBeenCalledTimes(2);
    const secondCallArgs = mockRpc.mock.calls[1]?.[1] as { p_username: string };
    expect(secondCallArgs.p_username).toMatch(/^ada_[a-z0-9]+$/);
  });
});

describe('avatar storage helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uploads picked binary bytes to avatars/<userId>/avatar.<ext>', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn(async () => ({
      arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
    })) as unknown as typeof fetch;

    mockUpload.mockResolvedValueOnce({ error: null });
    mockGetPublicUrl.mockReturnValueOnce({
      data: { publicUrl: 'https://cdn.example/avatars/u1/avatar.png' },
    });

    try {
      const url = await uploadProfileAvatar('u1', 'file:///tmp/photo.png', 'image/png');
      expect(mockUpload).toHaveBeenCalledWith(
        'u1/avatar.png',
        expect.any(ArrayBuffer),
        { contentType: 'image/png', upsert: true },
      );
      expect(url).toMatch(/^https:\/\/cdn\.example\/avatars\/u1\/avatar\.png\?t=\d+$/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('removes canonical avatar extensions on deleteProfileAvatar', async () => {
    mockRemove.mockResolvedValueOnce({ error: null });
    await deleteProfileAvatar('u1');
    expect(mockRemove).toHaveBeenCalledWith([
      'u1/avatar.png',
      'u1/avatar.jpg',
      'u1/avatar.jpeg',
      'u1/avatar.webp',
      'u1/avatar.gif',
    ]);
  });
});
