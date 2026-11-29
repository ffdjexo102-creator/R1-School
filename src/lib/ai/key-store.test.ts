import { afterEach, describe, expect, it, vi } from 'vitest';

const rpcMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({
    rpc: rpcMock,
  })),
}));

import { saveMyGeminiKey } from './key-store';

afterEach(() => {
  rpcMock.mockReset();
  vi.restoreAllMocks();
});

describe('key-store saveMyGeminiKey', () => {
  it('calls save_my_gemini_key with the canonical p_gemini_api_key parameter and trims input', async () => {
    rpcMock.mockResolvedValueOnce({ data: true, error: null });

    const ok = await saveMyGeminiKey('  AIzaSyTestKey1234567890  ');

    expect(ok).toBe(true);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith('save_my_gemini_key', {
      p_gemini_api_key: 'AIzaSyTestKey1234567890',
    });
  });

  it('falls back safely when save_my_gemini_key fails and never logs key material', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpcMock
      .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'not found' } })
      .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'not found' } })
      .mockResolvedValueOnce({ data: true, error: null });

    const secret = 'AIzaSySecretNeverLog9999';
    const ok = await saveMyGeminiKey(secret);

    expect(ok).toBe(true);
    expect(rpcMock).toHaveBeenNthCalledWith(3, 'save_my_ai_key', { p_api_key: secret });
    for (const call of errSpy.mock.calls) {
      expect(call.join(' ')).not.toContain(secret);
    }
  });

  it('returns false without leaking key material when all RPCs fail', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpcMock.mockResolvedValue({ data: null, error: { code: '42501', message: 'denied' } });

    const secret = 'AIzaSySecretNeverLog8888';
    const ok = await saveMyGeminiKey(secret);

    expect(ok).toBe(false);
    expect(errSpy).toHaveBeenCalled();
    for (const call of errSpy.mock.calls) {
      expect(call.join(' ')).not.toContain(secret);
    }
  });
});
