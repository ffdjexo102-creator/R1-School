import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  probeTutorMetadataSupport,
  resetTutorCapabilitiesCache,
} from '@/lib/supabase/tutor-capabilities';

describe('tutor capabilities probe', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'sb_publishable_test_key');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    resetTutorCapabilitiesCache();
  });

  it('returns true when both tables expose the optional columns', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      return new Response(url.includes('ai_messages') ? '[]' : '[]', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await probeTutorMetadataSupport()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns false when the columns are missing (42703 → HTTP 400)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ message: 'column does not exist' }), { status: 400 }))
    );

    expect(await probeTutorMetadataSupport()).toBe(false);
  });

  it('returns false on network failure and caches the result', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      })
    );

    expect(await probeTutorMetadataSupport()).toBe(false);

    const fetchMock = vi.fn(async () => new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await probeTutorMetadataSupport()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});