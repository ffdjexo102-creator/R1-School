import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  authOk: true,
  userId: 'user-1',
  fileRecord: null as null | Record<string, unknown>,
  downloadBytes: null as Uint8Array | null,
  downloadError: null as { message: string } | null,
}));

vi.mock('@/lib/auth/rbac', () => ({
  requireAuth: vi.fn(async () =>
    mocks.authOk
      ? ({ ok: true as const, user: { id: mocks.userId } })
      : ({ ok: false as const, response: new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 }) }),
  ),
}));
vi.mock('@/lib/auth/origin', () => ({ originGuard: vi.fn(() => null) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ response: null, retryAfter: 0 })) }));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({
    from: () => {
      const b: Record<string, unknown> = {};
      b.select = vi.fn(() => b);
      b.eq = vi.fn(() => b);
      b.is = vi.fn(() => b);
      b.maybeSingle = vi.fn(async () => ({ data: mocks.fileRecord, error: null }));
      return b;
    },
  })),
  createServiceSupabaseClient: vi.fn(() => ({
    storage: {
      from: () => ({
        download: vi.fn(async () =>
          mocks.downloadBytes
            ? {
                data: { arrayBuffer: async () => mocks.downloadBytes!.slice().buffer },
                error: null,
              }
            : { data: null, error: mocks.downloadError ?? { message: 'missing' } },
        ),
      }),
    },
  })),
}));

import { GET } from './route';

function makeValidPng(width = 320, height = 240): Uint8Array {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return new Uint8Array(buf);
}

beforeEach(() => {
  mocks.authOk = true;
  mocks.userId = 'user-1';
  mocks.fileRecord = {
    id: 'img-1',
    owner_id: 'user-1',
    original_name: 'photo.png',
    mime_type: 'image/png',
    kind: 'image',
    bucket: 'r1-files',
    object_key: 'users/user-1/img-1/photo.png',
    deleted_at: null,
  };
  mocks.downloadBytes = makeValidPng();
  mocks.downloadError = null;
});

describe('GET /api/files/[id]/raw', () => {
  it('returns 401 when unauthenticated', async () => {
    mocks.authOk = false;
    const req = new NextRequest('http://localhost/api/files/img-1/raw');
    const res = await GET(req, { params: Promise.resolve({ id: 'img-1' }) });
    expect(res.status).toBe(401);
  });

  it('returns 404 when file record is missing or still pending', async () => {
    mocks.fileRecord = null;
    const req1 = new NextRequest('http://localhost/api/files/foreign/raw');
    const res1 = await GET(req1, { params: Promise.resolve({ id: 'foreign' }) });
    expect(res1.status).toBe(404);

    mocks.fileRecord = { id: 'img-2', object_key: 'pending', kind: 'image', owner_id: 'user-1' };
    const req2 = new NextRequest('http://localhost/api/files/img-2/raw');
    const res2 = await GET(req2, { params: Promise.resolve({ id: 'img-2' }) });
    expect(res2.status).toBe(404);
  });

  it('returns 415 when stored payload fails raster magic-byte inspection', async () => {
    mocks.downloadBytes = new TextEncoder().encode('<script>alert(1)</script>');
    const req = new NextRequest('http://localhost/api/files/img-1/raw');
    const res = await GET(req, { params: Promise.resolve({ id: 'img-1' }) });
    expect(res.status).toBe(415);
  });

  it('streams verified PNG bytes with sandbox CSP and nosniff headers', async () => {
    const req = new NextRequest('http://localhost/api/files/img-1/raw');
    const res = await GET(req, { params: Promise.resolve({ id: 'img-1' }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    expect(res.headers.get('cache-control')).toBe('private, max-age=3600');
    const body = new Uint8Array(await res.arrayBuffer());
    expect(body.length).toBe(33);
    expect(body[0]).toBe(0x89);
    expect(body[1]).toBe(0x50);
  });
});
