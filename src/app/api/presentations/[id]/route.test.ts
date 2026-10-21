import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { PRESENTATION_SCHEMA_VERSION } from '@/lib/presentations/schema';

// Save-path boundaries for document format versioning (M7): a document authored
// by a newer R1 must be refused (422) without touching stored state, while
// current-format and pre-versioning documents still save unchanged.

const PID = '11111111-1111-4111-8111-111111111111';

function doc(schemaVersion?: unknown) {
  const base: Record<string, unknown> = {
    id: 'pres-1', title: 'Versioned', ownerId: 'user-1',
    metadata: {}, theme: {}, settings: {},
    slides: [{
      id: 'slide-1', name: 'One', background: { fill: '#fff' }, transition: 'fade',
      notes: '', hidden: false, groups: [],
      elements: [{
        id: 'el-1', kind: 'heading', x: 96, y: 80, w: 640, h: 96, rotation: 0,
        layerIndex: 0, locked: false, hidden: false, constraints: {}, appearance: {},
        text: { paragraphs: [{ id: '', runs: [{ text: 'Title' }] }], alignment: 'start', lineHeight: 1.2, letterSpacing: 0, overflow: 'visible', autoFit: false },
        metadata: {},
      }],
    }],
  };
  if (schemaVersion !== undefined) base.schemaVersion = schemaVersion;
  return base;
}

const mocks = vi.hoisted(() => ({
  authOk: true,
  pres: null as null | Record<string, unknown>,
  updates: [] as Record<string, unknown>[],
}));

function builder() {
  let current: Record<string, unknown>[] = mocks.pres ? [mocks.pres] : [];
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
  createServerSupabaseClient: vi.fn(() => ({ from: () => builder() })),
}));

import { PATCH } from './route';

function patch(document: unknown) {
  return new NextRequest(`http://localhost/api/presentations/${PID}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
    body: JSON.stringify({ document, title: 'Versioned' }),
  });
}

const params = Promise.resolve({ id: PID });

beforeEach(() => {
  mocks.authOk = true;
  mocks.pres = { id: PID, creator_id: 'user-1', title: 'Stored', document: doc(1), version: 2 };
  mocks.updates = [];
});

afterEach(() => vi.clearAllMocks());

describe('PATCH /api/presentations/[id] — format versioning', () => {
  it('stores a current-format document unchanged', async () => {
    const res = await PATCH(patch(doc(1)), { params });
    expect(res.status).toBe(200);
    expect((mocks.updates[0].document as Record<string, unknown>).schemaVersion).toBe(PRESENTATION_SCHEMA_VERSION);
  });

  it('accepts pre-versioning documents and stamps the current format', async () => {
    const res = await PATCH(patch(doc()), { params });
    expect(res.status).toBe(200);
    expect((mocks.updates[0].document as Record<string, unknown>).schemaVersion).toBe(PRESENTATION_SCHEMA_VERSION);
  });

  it('refuses a document from a newer R1 without writing anything', async () => {
    const res = await PATCH(patch(doc(PRESENTATION_SCHEMA_VERSION + 1)), { params });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/newer than this R1 build/);
    expect(mocks.updates).toHaveLength(0);
  });

  it('refuses a malformed version claim', async () => {
    const res = await PATCH(patch(doc('1')), { params });
    expect(res.status).toBe(422);
    expect(mocks.updates).toHaveLength(0);
  });

  it('still refuses documents that fail presentation validation', async () => {
    const broken = doc(1) as { slides: Array<{ elements: unknown[] }> };
    broken.slides[0].elements = [{ id: 'el-1', kind: 'not-a-kind', x: 0, y: 0, w: 10, h: 10, layerIndex: 0 }];
    const res = await PATCH(patch(broken), { params });
    expect(res.status).toBe(422);
    expect(mocks.updates).toHaveLength(0);
  });

  it('requires authentication before touching the document', async () => {
    mocks.authOk = false;
    expect((await PATCH(patch(doc(1)), { params })).status).toBe(401);
    expect(mocks.updates).toHaveLength(0);
  });
});
