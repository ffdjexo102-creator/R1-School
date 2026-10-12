import { beforeEach, describe, expect, it, vi } from 'vitest';

// Shared single-flight client for GET /api/r1/me: concurrent callers share
// one request, fresh 200s are briefly reused, auth/error states stay live.

async function loadHelper() {
  const mod = await import('@/lib/r1/me-client');
  return mod.fetchR1Me;
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('fetchR1Me', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('collapses concurrent callers onto a single request', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { configured: true, r1: { id: 1 } }));
    vi.stubGlobal('fetch', fetchMock);
    const fetchR1Me = await loadHelper();

    const [a, b, c] = await Promise.all([fetchR1Me(), fetchR1Me(), fetchR1Me()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Every caller gets its own consumable body.
    expect(await a.json()).toEqual({ configured: true, r1: { id: 1 } });
    expect(await b.json()).toEqual({ configured: true, r1: { id: 1 } });
    expect(await c.json()).toEqual({ configured: true, r1: { id: 1 } });
  });

  it('reuses a fresh snapshot within the TTL without refetching', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { configured: true, r1: null }));
    vi.stubGlobal('fetch', fetchMock);
    const fetchR1Me = await loadHelper();

    const first = await fetchR1Me();
    expect(first.ok).toBe(true);
    await first.json();
    const second = await fetchR1Me();
    expect(second.ok).toBe(true);
    await second.json();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refetches after the TTL expires', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => jsonResponse(200, { configured: true, r1: null }));
    vi.stubGlobal('fetch', fetchMock);
    const fetchR1Me = await loadHelper();

    await (await fetchR1Me()).json();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(31_000);
    await (await fetchR1Me()).json();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('never caches auth/error states: 401 and 503 always go live', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(401, { error: 'Unauthorized' }))
      .mockResolvedValueOnce(jsonResponse(503, { error: 'unavailable' }))
      .mockResolvedValueOnce(jsonResponse(200, { configured: true, r1: null }));
    vi.stubGlobal('fetch', fetchMock);
    const fetchR1Me = await loadHelper();

    expect((await fetchR1Me()).status).toBe(401);
    expect((await fetchR1Me()).status).toBe(503);
    expect((await fetchR1Me()).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('propagates network failures without poisoning later calls', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('fetch failed'))
      .mockResolvedValueOnce(jsonResponse(200, { configured: true, r1: null }));
    vi.stubGlobal('fetch', fetchMock);
    const fetchR1Me = await loadHelper();

    await expect(fetchR1Me()).rejects.toThrow('fetch failed');
    const retry = await fetchR1Me();
    expect(retry.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
