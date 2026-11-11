import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Owner-only sharing lifecycle: mint, reuse, revoke, regenerate.
//
// The share table is mocked so the test pins the ROUTE contract (what the
// owner is told, what is written to the deck, what is revoked) without a
// database. The token cryptography is the real implementation.

const PID = '11111111-1111-4111-8111-111111111111';

function doc() {
  return {
    id: 'pres-1',
    title: 'Shared deck',
    ownerId: 'user-1',
    metadata: {},
    theme: {},
    settings: {},
    slides: [
      {
        id: 'slide-1',
        name: 'One',
        background: { fill: '#fff' },
        transition: 'fade',
        notes: '',
        hidden: false,
        groups: [],
        elements: [
          {
            id: 'el-1',
            kind: 'heading',
            x: 96,
            y: 80,
            w: 640,
            h: 96,
            rotation: 0,
            layerIndex: 0,
            locked: false,
            hidden: false,
            constraints: {},
            appearance: {},
            text: {
              paragraphs: [{ id: '', runs: [{ text: 'Title' }] }],
              alignment: 'start',
              lineHeight: 1.2,
              letterSpacing: 0,
              overflow: 'visible',
              autoFit: false,
            },
            metadata: {},
          },
        ],
      },
    ],
  };
}

const mocks = vi.hoisted(() => ({
  authOk: true,
  owner: true,
  pres: null as null | Record<string, unknown>,
  updates: [] as Record<string, unknown>[],
  activeShare: null as null | Record<string, unknown>,
  latestShare: null as null | Record<string, unknown>,
  inserted: [] as Record<string, unknown>[],
  revoked: [] as string[],
}));

vi.mock('@/lib/auth/rbac', () => ({
  requireAuth: vi.fn(async () =>
    mocks.authOk
      ? { ok: true as const, user: { id: 'user-1' } }
      : { ok: false as const, response: new Response('unauth', { status: 401 }) },
  ),
}));
vi.mock('@/lib/auth/origin', () => ({ originGuard: vi.fn(() => null) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ response: null, retryAfter: 0 })) }));

vi.mock('@/lib/supabase/server', () => {
  const builder = () => {
    let current: Record<string, unknown>[] = mocks.pres ? [mocks.pres] : [];
    const b: Record<string, unknown> = {};
    b.select = vi.fn(() => b);
    b.eq = vi.fn((k: string, v: unknown) => {
      // Ownership is enforced by the route through creator_id.
      current = current.filter((r) => r[k] === v);
      return b;
    });
    b.maybeSingle = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
    b.single = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
    b.update = vi.fn((patch: Record<string, unknown>) => {
      for (const r of current) Object.assign(r, patch);
      mocks.updates.push(patch);
      return b;
    });
    return b;
  };
  return {
    createServerSupabaseClient: vi.fn(() => ({ from: () => builder() })),
    createServiceSupabaseClient: vi.fn(() => ({ from: () => builder() })),
  };
});

vi.mock('@/lib/presentations/share-repo-server', () => ({
  findActiveShareForPresentation: vi.fn(async () => mocks.activeShare),
  findLatestShareForPresentation: vi.fn(async () => mocks.latestShare),
  insertShare: vi.fn(async (input: Record<string, unknown>) => {
    const row = {
      id: `share-${mocks.inserted.length + 1}`,
      presentation_id: input.presentationId,
      token_hash: input.tokenHash,
      token_cipher: input.tokenCipher,
      link_role: input.linkRole,
      status: 'active',
      created_by: input.createdBy,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      revoked_at: null,
    };
    mocks.inserted.push(row);
    return row;
  }),
  revokeActiveShares: vi.fn(async () => {
    const n = mocks.activeShare ? 1 : 0;
    if (mocks.activeShare) mocks.revoked.push(String(mocks.activeShare.id));
    mocks.activeShare = null;
    return n;
  }),
  revokeShare: vi.fn(async (id: string) => {
    mocks.revoked.push(id);
    mocks.activeShare = null;
    return true;
  }),
}));

import { GET, PUT } from './route';

function request(method: string, body?: unknown) {
  return new NextRequest(`http://localhost/api/presentations/${PID}/share`, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const params = Promise.resolve({ id: PID });

beforeEach(() => {
  mocks.authOk = true;
  mocks.pres = { id: PID, creator_id: 'user-1', title: 'Shared deck', document: doc(), version: 1 };
  mocks.updates = [];
  mocks.activeShare = null;
  mocks.latestShare = null;
  mocks.inserted = [];
  mocks.revoked = [];
});

afterEach(() => vi.clearAllMocks());

describe('PUT /api/presentations/[id]/share', () => {
  it('refuses an unauthenticated caller', async () => {
    mocks.authOk = false;
    const res = await PUT(request('PUT', { visibility: 'link' }), { params });
    expect(res.status).toBe(401);
    expect(mocks.inserted).toHaveLength(0);
    expect(mocks.updates).toHaveLength(0);
  });

  it('refuses a caller who does not own the deck (no existence leak)', async () => {
    mocks.pres = { id: PID, creator_id: 'someone-else', title: 'x', document: doc(), version: 1 };
    const res = await PUT(request('PUT', { visibility: 'link' }), { params });
    expect(res.status).toBe(404);
    expect(mocks.inserted).toHaveLength(0);
  });

  it('creates a public link and returns it to the owner', async () => {
    const res = await PUT(request('PUT', { visibility: 'link' }), { params });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sharing.status).toBe('active');
    expect(body.sharing.visibility).toBe('link');
    expect(typeof body.sharing.token).toBe('string');
    expect(body.sharing.token.length).toBeGreaterThanOrEqual(16);
    expect(body.sharing.url).toContain('/presentation/share/');
    expect(mocks.inserted).toHaveLength(1);
  });

  it('never stores the plaintext secret in the document', async () => {
    await PUT(request('PUT', { visibility: 'link' }), { params });
    const stored = mocks.updates[0].document as Record<string, unknown>;
    const sharing = stored.sharing as Record<string, unknown>;
    expect(sharing.token).toBeUndefined();
    expect(typeof sharing.tokenHash).toBe('string');
    expect(sharing.visibility).toBe('link');
    expect(sharing.shareId).toBeTruthy();
  });

  it('reuses the existing link instead of minting a new one', async () => {
    mocks.activeShare = {
      id: 'share-existing',
      presentation_id: PID,
      token_hash: 'a'.repeat(64),
      token_cipher: '',
      link_role: 'view',
      status: 'active',
      created_by: 'user-1',
      created_at: '',
      updated_at: '',
      revoked_at: null,
    };
    const res = await PUT(request('PUT', { visibility: 'link' }), { params });
    expect(res.status).toBe(200);
    expect(mocks.inserted).toHaveLength(0);
    expect(mocks.revoked).toHaveLength(0);
  });

  it('revokes the link and turns the deck private', async () => {
    mocks.activeShare = {
      id: 'share-existing',
      presentation_id: PID,
      token_hash: 'a'.repeat(64),
      token_cipher: '',
      link_role: 'view',
      status: 'active',
      created_by: 'user-1',
      created_at: '',
      updated_at: '',
      revoked_at: null,
    };
    const res = await PUT(request('PUT', { visibility: 'private' }), { params });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sharing.visibility).toBe('private');
    expect(body.sharing.status).toBe('revoked');
    expect(body.sharing.token).toBeNull();
    expect(mocks.revoked).toContain('share-existing');
    const stored = mocks.updates[0].document as Record<string, unknown>;
    const sharing = stored.sharing as Record<string, unknown>;
    expect(sharing.visibility).toBe('private');
    expect(sharing.token).toBeUndefined();
  });

  it('regenerates: the old row dies and a brand new secret is minted', async () => {
    mocks.activeShare = {
      id: 'share-existing',
      presentation_id: PID,
      token_hash: 'a'.repeat(64),
      token_cipher: '',
      link_role: 'view',
      status: 'active',
      created_by: 'user-1',
      created_at: '',
      updated_at: '',
      revoked_at: null,
    };
    const res = await PUT(request('PUT', { visibility: 'link', regenerate: true }), { params });
    expect(res.status).toBe(200);
    expect(mocks.revoked).toContain('share-existing');
    expect(mocks.inserted).toHaveLength(1);
    const body = await res.json();
    expect(body.sharing.status).toBe('active');
    expect(typeof body.sharing.token).toBe('string');
  });

  it('rejects a forged role', async () => {
    const res = await PUT(request('PUT', { visibility: 'link', linkRole: 'superuser' }), { params });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(['view', 'comment', 'edit']).toContain(body.sharing.linkRole);
  });
});

describe('GET /api/presentations/[id]/share', () => {
  it('requires authentication', async () => {
    mocks.authOk = false;
    expect((await GET(request('GET'), { params })).status).toBe(401);
  });

  it('reports a private deck as private', async () => {
    const res = await GET(request('GET'), { params });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sharing.visibility).toBe('private');
    expect(body.sharing.status).toBe('private');
    expect(body.sharing.token).toBeNull();
  });

  it('reports a revoked deck as revoked', async () => {
    mocks.latestShare = {
      id: 'share-1',
      presentation_id: PID,
      token_hash: 'a'.repeat(64),
      token_cipher: '',
      link_role: 'view',
      status: 'revoked',
      created_by: 'user-1',
      created_at: '',
      updated_at: '',
      revoked_at: '2026-01-01T00:00:00.000Z',
    };
    const res = await GET(request('GET'), { params });
    const body = await res.json();
    expect(body.sharing.status).toBe('revoked');
    expect(body.sharing.token).toBeNull();
  });
});
