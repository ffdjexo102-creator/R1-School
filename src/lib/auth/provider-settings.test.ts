import { describe, expect, it, vi, afterEach } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

const SETTINGS_URL = 'https://pdioqpxvgiotuhkvbchj.supabase.co/auth/v1/settings';

function mockFetchOnce(body: unknown, status = 200) {
  const fn = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

async function load() {
  return await import('./provider-settings');
}

describe('getProviderSettings', () => {
  it('returns the enabled flags for each provider', async () => {
    mockFetchOnce({ external: { google: true, phone: false } });
    const { getProviderSettings } = await load();

    await expect(getProviderSettings()).resolves.toEqual({ google: true, phone: false });
  });

  it('treats missing provider keys as disabled', async () => {
    mockFetchOnce({ external: { google: true } });
    const { getProviderSettings } = await load();

    await expect(getProviderSettings()).resolves.toEqual({ google: true, phone: false });
  });

  it('requests the settings endpoint with a non-empty apikey header', async () => {
    const fn = mockFetchOnce({ external: {} });
    const { getProviderSettings } = await load();
    await getProviderSettings();

    expect(fn).toHaveBeenCalledWith(
      SETTINGS_URL,
      expect.objectContaining({ headers: { apikey: expect.any(String) } }),
    );
    const headers = (fn.mock.calls[0][1] as { headers: { apikey: string } }).headers;
    expect(headers.apikey.length).toBeGreaterThan(0);
  });

  it('returns null when the endpoint is not ok', async () => {
    mockFetchOnce({}, 401);
    const { getProviderSettings } = await load();

    await expect(getProviderSettings()).resolves.toBeNull();
  });

  it('returns null when the fetch fails (network error)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const { getProviderSettings } = await load();

    await expect(getProviderSettings()).resolves.toBeNull();
  });

  it('caches the result so repeat calls do not refetch', async () => {
    const fn = mockFetchOnce({ external: { google: true, phone: true } });
    const { getProviderSettings } = await load();

    await getProviderSettings();
    await getProviderSettings();

    expect(fn).toHaveBeenCalledTimes(1);
  });
});