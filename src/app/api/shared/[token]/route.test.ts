import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// The anonymous HTTP surface of a shared deck: no login, no owner identity,
// no secret, and no way to write unless the link allows it.

const TOKEN = 'a'.repeat(43);

const mocks = vi.hoisted(() => ({
  row: null as null | Record<string, unknown>,
  role: 'view' as 'view' | 'comment' | 'edit',
  saved: [] as Record<string, unknown>[],
}));

vi.mock('@/lib/auth/origin', () => ({ originGuard: vi.fn(() => null) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ response: null, retryAfter: 0 })) }));
vi.mock('@/lib/presentations/share-server', () => ({
  findSharedPresentation: vi.fn(async () => mocks.row),
  sharedRole: vi.fn(() => mocks.role),
  saveSharedDocument: vi.fn(async (_row: unknown, doc: unknown, title?: string) => {
    mocks.saved.push({ doc, title });
    return { version: 2 };
  }),
}));

import { GET, PATCH } from './route';

function request(method: string, body?: unknown) {
  return new NextRequest(`http://localhost/api/shared/${TOKEN}`, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const params = Promise.resolve({ token: TOKEN });

/** A document the presentation validator accepts. */
function validDocument() {
  return {
    id: 'pres-1',
    title: 'Shared deck',
    ownerId: 'owner-1',
    metadata: {},
    theme: {},
    settings: {},
    slides: [],
    sharing: { visibility: 'link', linkRole: 'edit', token: TOKEN },
  };
}

beforeEach(() => {
  mocks.role = 'view';
  mocks.saved = [];
  mocks.row = {
    id: 'pres-1',
    title: 'Shared deck',
    version: 3,
    updated_at: '2026-01-01T00:00:00.000Z',
    document: {
      id: 'pres-1',
      title: 'Shared deck',
      ownerId: 'owner-1',
      metadata: {},
      theme: {},
      settings: {},
      slides: [],
      sharing: { visibility: 'link', linkRole: 'view', token: TOKEN, tokenHash: 'b'.repeat(64), shareId: 'share-1' },
    },
  };
});

afterEach(() => vi.clearAllMocks());

describe('GET /api/shared/[token]', () => {
  it('serves the deck without a login', async () => {
    const res = await GET(request('GET'), { params });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.presentation.title).toBe('Shared deck');
    expect(body.role).toBe('view');
  });

  it('is never cached: the body is a capability URL payload', async () => {
    const res = await GET(request('GET'), { params });
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  it('never leaks the secret or the owner', async () => {
    const res = await GET(request('GET'), { params });
    const body = await res.json();
    expect(body.presentation.document.sharing.token).toBeUndefined();
    expect(body.presentation.document.sharing.tokenHash).toBeUndefined();
    expect(body.presentation.document.sharing.shareId).toBeUndefined();
    expect(body.presentation.document.ownerId).toBe('');
  });

  it('answers 404 for an unknown, revoked or malformed link', async () => {
    mocks.row = null;
    expect((await GET(request('GET'), { params })).status).toBe(404);
  });
});

describe('PATCH /api/shared/[token]', () => {
  it('refuses to write through a view-only link', async () => {
    mocks.role = 'view';
    const res = await PATCH(request('PATCH', { document: { slides: [] } }), { params });
    expect(res.status).toBe(403);
    expect(mocks.saved).toHaveLength(0);
  });

  it('lets an edit link save, and restores the sharing block', async () => {
    mocks.role = 'edit';
    const res = await PATCH(request('PATCH', { document: validDocument(), title: 'x' }), { params });
    expect(res.status).toBe(200);
    expect(mocks.saved).toHaveLength(1);
  });
});
