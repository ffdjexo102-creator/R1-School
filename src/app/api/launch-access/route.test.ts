import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * The public status endpoint is the one place the launch window is read outside
 * a cookie-bearing (dynamic) request, which makes it the one place Next is
 * tempted to statically optimise it — and serve a cached config row next to a
 * fresh server clock. Both the response contract and that opt-out are pinned
 * here, because a stale "disabled" window silently re-prices live plans.
 */

const mocks = vi.hoisted(() => ({
  state: vi.fn(),
}));

vi.mock('@/lib/launch-access/service', () => ({
  getLaunchAccessState: mocks.state,
}));

import { GET } from './route';

const ACTIVE = {
  enabled: true,
  startAt: '2026-10-07T00:00:00.000Z',
  endAt: '2026-10-28T00:00:00.000Z',
  planIds: ['MAX', 'X-MAX', 'ULTRA MAX'],
  updatedBy: 'admin-1',
  updatedAt: '2026-10-07T00:00:00.000Z',
  status: 'active',
  active: true,
  remainingSeconds: 1234,
  now: '2026-10-07T12:00:00.000Z',
  available: true,
};

beforeEach(() => {
  mocks.state.mockReset();
});

describe('GET /api/launch-access', () => {
  it('serves the derived server state with no-store', async () => {
    mocks.state.mockResolvedValue(ACTIVE);

    const res = await GET();

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual(ACTIVE);
    expect(mocks.state).toHaveBeenCalledTimes(1);
  });

  it('fails closed to an unavailable state instead of erroring', async () => {
    mocks.state.mockRejectedValue(new Error('migration not deployed'));

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.available).toBe(false);
    expect(body.active).toBe(false);
    expect(body.status).toBe('disabled');
    expect(body.planIds).toEqual([]);
  });

  it('is declared dynamic so the config row is never served from the fetch cache', () => {
    const src = readFileSync(path.join(__dirname, 'route.ts'), 'utf8');
    expect(src).toMatch(/export const dynamic = 'force-dynamic'/);
    expect(src).toMatch(/export const revalidate = 0/);
  });
});
