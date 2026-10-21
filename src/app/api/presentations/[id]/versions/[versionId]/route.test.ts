import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// M9 checkpoint management boundaries: auth, ownership, cross-deck rejection,
// label bounding, and no snapshot/document content ever being accepted here.

const PID = '11111111-1111-4111-8111-111111111111';
const VID = '22222222-2222-4222-8222-222222222222';

const mocks = vi.hoisted(() => ({
  authOk: true,
  pres: null as null | Record<string, unknown>,
  versions: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[],
  deletes: [] as Record<string, unknown>[],
}));

function builder(table: string) {
  let current: Record<string, unknown>[] = table === 'presentations'
    ? (mocks.pres ? [mocks.pres] : [])
    : (mocks.versions as Record<string, unknown>[]);
  const b: Record<string, unknown> = {};
  b.select = vi.fn(() => b);
  b.eq = vi.fn((k: string, v: unknown) => { current = current.filter((r) => r[k] === v); return b; });
  b.maybeSingle = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
  b.single = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
  b.update = vi.fn((patch: Record<string, unknown>) => {
    for (const r of current) Object.assign(r, patch);
    mocks.updates.push(patch);
    return b;
  });
  b.delete = vi.fn(() => { mocks.deletes.push({ table }); return b; });
  b.insert = vi.fn(async () => ({ data: null, error: null }));
  return b;
}

vi.mock('@/lib/auth/rbac', () => ({
  requireAuth: vi.fn(async () =>
    mocks.authOk
      ? { ok: true as const, user: { id: 'user-1' } }
      : { ok: false as const, response: new Response('unauth', { status: 401 }) },
  ),
}));
vi.mock('@/lib/auth/origin', () => ({ originGuard: vi.fn(() => null) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ response: null, retryAfter: 0 })) }));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({ from: (name: string) => builder(name) })),
}));

import { DELETE, PATCH } from './route';

const params = Promise.resolve({ id: PID, versionId: VID });
const url = `http://localhost/api/presentations/${PID}/versions/${VID}`;

function req(method: string, body?: unknown) {
  return new NextRequest(url, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.authOk = true;
  mocks.pres = { id: PID, creator_id: 'user-1' };
  mocks.versions = [{ id: VID, presentation_id: PID, version: 2, label: 'Outline', created_at: '2026-01-01T00:00:00Z' }];
  mocks.updates = [];
  mocks.deletes = [];
});

afterEach(() => vi.clearAllMocks());

describe('checkpoint management', () => {
  it('renames a checkpoint you own', async () => {
    const res = await PATCH(req('PATCH', { label: '  Final outline  ' }), { params });
    expect(res.status).toBe(200);
    expect((await res.json()).version.label).toBe('Final outline');
    expect(mocks.updates[0].label).toBe('Final outline');
  });

  it('bounds and trims the label', async () => {
    await PATCH(req('PATCH', { label: 'x'.repeat(5000) }), { params });
    expect(String(mocks.updates[0].label).length).toBe(200);
    await PATCH(req('PATCH', {}), { params });
    expect(mocks.updates[1].label).toBe('');
  });

  it('ignores any document or snapshot payload in the body', async () => {
    const res = await PATCH(req('PATCH', { label: 'ok', document: { slides: [{ evil: true }] }, snapshot: 'nope' }), { params });
    expect(res.status).toBe(200);
    expect(Object.keys(mocks.updates[0])).toEqual(['label']);
  });

  it('hides other users decks behind 404', async () => {
    mocks.pres = null;
    expect((await PATCH(req('PATCH', { label: 'x' }), { params })).status).toBe(404);
    expect((await DELETE(req('DELETE'), { params })).status).toBe(404);
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.deletes).toHaveLength(0);
  });

  it('refuses checkpoints from another presentation', async () => {
    mocks.versions = [{ id: VID, presentation_id: 'other', version: 1, label: 'x' }];
    expect((await PATCH(req('PATCH', { label: 'x' }), { params })).status).toBe(404);
    expect((await DELETE(req('DELETE'), { params })).status).toBe(404);
  });

  it('requires authentication', async () => {
    mocks.authOk = false;
    expect((await PATCH(req('PATCH', { label: 'x' }), { params })).status).toBe(401);
    expect((await DELETE(req('DELETE'), { params })).status).toBe(401);
  });

  it('deletes a checkpoint you own', async () => {
    const res = await DELETE(req('DELETE'), { params });
    expect(res.status).toBe(200);
    expect((await res.json()).deleted).toBe(VID);
    expect(mocks.deletes).toHaveLength(1);
  });
});
