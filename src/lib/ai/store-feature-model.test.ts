// The persistence wrapper for per-feature model choices: a thin, failure-tolerant
// shell around the save_my_ai_feature_model RPC (ownership is enforced inside
// the SECURITY DEFINER function via auth.uid()).

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({ rpc: mocks.rpc })),
}));

import { saveFeatureModelSelection } from './store';

beforeEach(() => {
  mocks.rpc.mockReset();
});

describe('saveFeatureModelSelection', () => {
  it('saves through the ownership-scoped RPC and returns the normalized map', async () => {
    mocks.rpc.mockResolvedValue({
      data: {
        tutor: { model_id: 'm1', connection_id: 'c1' },
        lesson: null,
        bogus: 'not-an-object',
        course: { model_id: '  ', connection_id: null },
      },
      error: null,
    });

    const result = await saveFeatureModelSelection('tutor', 'm1', 'c1');

    expect(mocks.rpc).toHaveBeenCalledWith('save_my_ai_feature_model', {
      p_feature: 'tutor',
      p_model_id: 'm1',
      p_connection_id: 'c1',
    });
    // Invalid/empty rows from the database are dropped, not trusted.
    expect(result).toEqual({ tutor: { model_id: 'm1', connection_id: 'c1' } });
  });

  it('clears the feature choice with null and normalizes the empty connection id', async () => {
    mocks.rpc.mockResolvedValue({
      data: { tutor: { model_id: 'm1', connection_id: '' } },
      error: null,
    });

    const result = await saveFeatureModelSelection('tutor', null, null);

    expect(mocks.rpc).toHaveBeenCalledWith('save_my_ai_feature_model', {
      p_feature: 'tutor',
      p_model_id: null,
      p_connection_id: null,
    });
    expect(result).toEqual({ tutor: { model_id: 'm1', connection_id: null } });
  });

  it('returns null on RPC error instead of throwing', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'denied' } });
    expect(await saveFeatureModelSelection('tutor', 'm1', null)).toBeNull();
  });

  it('returns null when the client throws', async () => {
    mocks.rpc.mockRejectedValue(new Error('offline'));
    expect(await saveFeatureModelSelection('tutor', 'm1', null)).toBeNull();
  });
});
