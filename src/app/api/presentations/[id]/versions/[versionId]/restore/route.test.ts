import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Restore boundaries: auth, ownership, cross-deck rejection, server-side
// re-validation of the stored snapshot, reversible restore, and the restored
// document returned for a single client undo. Supabase is stubbed.

const PID = '11111111-1111-4111-8111-111111111111';
const VID = '22222222-2222-4222-8222-222222222222';

function doc(title: string) {
  return {
    schemaVersion: 1, id: 'pres-1', title, ownerId: 'user-1',
    metadata: {}, theme: {}, settings: {},
    slides: [{
      id: 'slide-1', name: 'One', background: { fill: '#fff' }, transition: 'fade',
      notes: '', hidden: false, groups: [],
      elements: [{
        id: 'el-1', kind: 'heading', x: 96, y: 80, w: 640, h: 96, rotation: 0,
        layerIndex: 0, locked: false, hidden: false, constraints: {}, appearance: {},
        text: { paragraphs: [{ id: '', runs: [{ text: title }] }], alignment: 'start', lineHeight: 1.2, letterSpacing: 0, overflow: 'visible', autoFit: false },
        metadata: {},
      }],
    }],
  };
}

const mocks = vi.hoisted(() => ({
  authOk: true,
  pres: null as null | Record<string, unknown>,
  versions: [] as Record<string, unknown>[],
  inserted: [] as Record<string, unknown>[],
  updated: [] as Record<string, unknown>[],
}));

function builder(table: string) {
  let current: Record<string, unknown>[] = table === 'presentations'
    ? (mocks.pres ? [mocks.pres] : [])
    : (mocks.versions as Record<string, unknown>[]);
  let terminal: 'none' | 'maybeSingle' | 'single' = 'none';
  const b: Record<string, unknown> = {};
  b.select = vi.fn(() => b);
  b.eq = vi.fn((k: string, v: unknown) => { current = current.filter((r) => r[k] === v); return b; });
  b.maybeSingle = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
  b.single = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
  b.update = vi.fn((patch: Record<string, unknown>) => {
    for (const r of current) Object.assign(r, patch);
    mocks.updated.push(patch);
    return b;
  });
  b.insert = vi.fn(async (row: unknown) => {
    for (const r of (Array.isArray(row) ? row : [row]) as Record<string, unknown>[]) {
      mocks.inserted.push(r);
      if (table === 'presentation_versions') mocks.versions.push(r);
    }
    return { data: current[0] ?? null, error: null };
  });
  void terminal;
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

import { POST } from './route';

function post() {
  return new NextRequest(`http://localhost/api/presentations/${PID}/versions/${VID}/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
    body: '{}',
  });
}

const params = Promise.resolve({ id: PID, versionId: VID });

function route() {
  return POST(post(), { params });
}

beforeEach(() => {
  mocks.authOk = true;
  mocks.pres = { id: PID, creator_id: 'user-1', title: 'Current', document: doc('Current'), version: 4 };
  mocks.versions = [{ id: VID, presentation_id: PID, version: 2, label: 'Deck outline', snapshot: doc('Restored') }];
  mocks.inserted = [];
  mocks.updated = [];
});

afterEach(() => vi.clearAllMocks());

describe('POST /api/presentations/[id]/versions/[versionId]/restore', () => {
  it('restores a validated snapshot and returns the document for one undo', async () => {
    const res = await route();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.restored.fromVersion).toBe(2);
    expect(body.document.title).toBe('Restored');
    expect(mocks.updated[0].title).toBe('Restored');
    expect(mocks.updated[0].version).toBe(5);
  });

  it('snapshots the pre-restore state so a restore is reversible', async () => {
    await route();
    const guard = mocks.inserted.find((r) => String(r.label).startsWith('Before restore'));
    expect(guard).toBeTruthy();
    expect((guard?.snapshot as Record<string, unknown>).title).toBe('Current');
  });

  it('rejects unauthenticated callers', async () => {
    mocks.authOk = false;
    expect((await route()).status).toBe(401);
  });

  it('hides other users presentations behind 404', async () => {
    mocks.pres = null;
    expect((await route()).status).toBe(404);
  });

  it('refuses versions from another presentation', async () => {
    mocks.versions = [{ id: VID, presentation_id: 'other-deck', version: 2, label: 'x', snapshot: doc('Stolen') }];
    expect((await route()).status).toBe(404);
    expect(mocks.updated).toHaveLength(0);
  });

  it('re-validates the stored snapshot server-side', async () => {
    const broken = doc('Broken') as unknown as Record<string, unknown>;
    (broken.slides as Array<Record<string, unknown>>)[0].elements = [{ id: 'el-1', kind: 'not-a-kind', x: 0, y: 0, w: 10, h: 10, layerIndex: 0 }];
    mocks.versions = [{ id: VID, presentation_id: PID, version: 2, label: 'bad', snapshot: broken }];
    const res = await route();
    expect(res.status).toBe(422);
    expect(mocks.updated).toHaveLength(0);
  });
});
