import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * Authorization + validation for the admin Launch Access endpoint.
 *
 * The point of these tests is that configuration is admin-only and that the
 * request body can never assert launch state: it is validated, merged with the
 * stored row server-side, and recorded with the admin's own identity.
 */

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  read: vi.fn(),
  save: vi.fn(),
  count: vi.fn(),
  audit: vi.fn(),
}));

vi.mock('@/lib/auth/rbac', () => ({
  requireAdmin: mocks.requireAdmin,
}));

vi.mock('@/lib/auth/origin', () => ({
  originGuard: vi.fn(() => null),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn(async () => ({})),
}));

vi.mock('@/lib/launch-access/service', () => ({
  readLaunchAccessConfig: mocks.read,
  saveLaunchAccessConfig: mocks.save,
  countActiveLaunchUsers: mocks.count,
  listLaunchAccessAudit: mocks.audit,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({ cookieClient: true })),
}));

import { GET, PUT } from './route';

const ADMIN = { ok: true, user: { id: 'admin-1' }, roles: ['admin'] };
const FORBIDDEN = { ok: false, response: new Response('forbidden', { status: 403 }) };

const CONFIG = {
  enabled: true,
  startAt: '2026-10-07T00:00:00.000Z',
  endAt: '2026-10-28T00:00:00.000Z',
  planIds: ['MAX', 'X-MAX', 'ULTRA MAX'],
  updatedBy: 'admin-0',
  updatedAt: '2026-10-06T00:00:00.000Z',
};

function put(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/admin/launch-access', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue(ADMIN);
  mocks.read.mockResolvedValue({ available: true, config: CONFIG });
  mocks.save.mockResolvedValue({ available: true, config: CONFIG });
  mocks.count.mockResolvedValue(7);
  mocks.audit.mockResolvedValue([]);
});

describe('GET /api/admin/launch-access', () => {
  it('is forbidden for non-admins and reads nothing', async () => {
    mocks.requireAdmin.mockResolvedValue(FORBIDDEN);

    const res = await GET();

    expect(res.status).toBe(403);
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.count).not.toHaveBeenCalled();
  });

  it('returns derived status, active users and the audit trail for an admin', async () => {
    mocks.audit.mockResolvedValue([
      {
        id: 'a1',
        enabled: true,
        startAt: CONFIG.startAt,
        endAt: CONFIG.endAt,
        planIds: ['MAX'],
        changedBy: 'admin-0',
        changedAt: '2026-10-06T00:00:00.000Z',
      },
    ]);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.launchAccess.enabled).toBe(true);
    expect(['active', 'scheduled', 'expired', 'disabled']).toContain(body.launchAccess.status);
    expect(body.launchAccess.planIds).toEqual(['MAX', 'X-MAX', 'ULTRA MAX']);
    expect(typeof body.launchAccess.remainingSeconds).toBe('number');
    expect(body.activeUsers).toBe(7);
    expect(body.audit).toHaveLength(1);
    expect(body.audit[0].changedBy).toBe('admin-0');
  });

  it('reports 503 when the schema is not deployed, rather than pretending it is off', async () => {
    mocks.read.mockResolvedValue({ available: false });

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.code).toBe('launch_access_unavailable');
  });
});

describe('PUT /api/admin/launch-access', () => {
  it('is forbidden for non-admins and saves nothing', async () => {
    mocks.requireAdmin.mockResolvedValue(FORBIDDEN);

    const res = await PUT(put({ enabled: true, startAt: CONFIG.startAt, endAt: CONFIG.endAt }));

    expect(res.status).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('persists a valid configuration and attributes it to the admin session', async () => {
    const res = await PUT(
      put({
        enabled: true,
        startAt: CONFIG.startAt,
        endAt: CONFIG.endAt,
        planIds: ['MAX', 'X-MAX'],
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.save).toHaveBeenCalledTimes(1);
    const [value, changedBy, current] = mocks.save.mock.calls[0];
    expect(value).toEqual({
      enabled: true,
      startAt: CONFIG.startAt,
      endAt: CONFIG.endAt,
      planIds: ['MAX', 'X-MAX'],
    });
    // Identity comes from the verified session, never the body.
    expect(changedBy).toBe('admin-1');
    expect(current).toEqual(CONFIG);
  });

  it('rejects an end date before the start date with 400', async () => {
    const res = await PUT(
      put({ enabled: true, startAt: '2026-10-28T00:00:00.000Z', endAt: '2026-10-07T00:00:00.000Z' })
    );

    expect(res.status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('rejects a body that tries to inject its own launch verdict', async () => {
    const res = await PUT(
      put({
        enabled: true,
        startAt: CONFIG.startAt,
        endAt: CONFIG.endAt,
        planIds: ['MAX'],
        active: true,
        status: 'active',
        priceCents: 0,
        requiresPayment: false,
        accessExpiresAt: '2099-01-01T00:00:00.000Z',
      })
    );

    expect(res.status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('rejects FREE and unknown plans from the plan list', async () => {
    const res = await PUT(put({ planIds: ['FREE'] }));
    expect(res.status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('reports 503 when the schema is not deployed', async () => {
    mocks.save.mockResolvedValue({ available: false });

    const res = await PUT(put({ enabled: true, startAt: CONFIG.startAt, endAt: CONFIG.endAt }));

    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('launch_access_unavailable');
  });
});
