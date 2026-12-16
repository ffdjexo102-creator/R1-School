import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  insertedRows: [] as Array<Record<string, unknown>>,
  updatedRows: [] as Array<Record<string, unknown>>,
  storageUploads: [] as Array<{ bucket: string; key: string; bytes: Uint8Array; options: Record<string, unknown> }>,
  fileRecord: null as null | Record<string, unknown>,
  chunkInserts: [] as Array<Record<string, unknown>>,
  storageUploadError: null as null | { message: string; statusCode?: string },
  cloudProxyActive: false,
  cloudProxyCalls: 0,
}));

vi.mock('@/lib/auth/rbac', () => ({
  requireAuth: vi.fn(async () => ({ ok: true as const, user: { id: 'user-1' } })),
}));
vi.mock('@/lib/auth/origin', () => ({ originGuard: vi.fn(() => null) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ response: null, retryAfter: 0 })) }));
vi.mock('@/lib/desktop/cloud-proxy', () => ({
  isDesktopCloudProxyActive: vi.fn(() => mocks.cloudProxyActive),
  forwardToTrustedCloud: vi.fn(async () => {
    mocks.cloudProxyCalls += 1;
    return new Response(JSON.stringify({ file: { id: 'cloud-file-1', kind: 'image', mimeType: 'image/png' } }), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    });
  }),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({
    from: (table: string) => {
      let currentRow = mocks.fileRecord;
      const b: Record<string, unknown> = {};
      b.insert = vi.fn((payload: Record<string, unknown> | Array<Record<string, unknown>>) => {
        if (table === 'r1_files' && !Array.isArray(payload)) {
          const created = {
            id: `file-${mocks.insertedRows.length + 1}`,
            created_at: '2026-12-03T13:00:00Z',
            updated_at: '2026-12-03T13:00:00Z',
            ...payload,
          };
          mocks.insertedRows.push(created);
          mocks.fileRecord = created;
          currentRow = created;
          return b;
        }
        if (table === 'r1_file_chunks' && Array.isArray(payload)) {
          mocks.chunkInserts.push(...payload);
          return Promise.resolve({ error: null });
        }
        return Promise.resolve({ error: null });
      });
      b.update = vi.fn((patch: Record<string, unknown>) => {
        if (table === 'r1_files' && mocks.fileRecord) {
          Object.assign(mocks.fileRecord, patch);
          mocks.updatedRows.push(patch);
        }
        return b;
      });
      b.delete = vi.fn(() => b);
      b.select = vi.fn(() => b);
      b.eq = vi.fn(() => b);
      b.is = vi.fn(() => b);
      b.single = vi.fn(async () => ({ data: currentRow, error: null }));
      b.maybeSingle = vi.fn(async () => ({ data: currentRow, error: null }));
      return b;
    },
  })),
  createServiceSupabaseClient: vi.fn(() => ({
    storage: {
      from: (bucket: string) => ({
        upload: vi.fn(async (key: string, bytes: Uint8Array, options: Record<string, unknown>) => {
          if (mocks.storageUploadError) {
            return { data: null, error: mocks.storageUploadError };
          }
          mocks.storageUploads.push({ bucket, key, bytes, options });
          return { data: { path: key }, error: null };
        }),
        download: vi.fn(async (key: string) => {
          const found = mocks.storageUploads.find((u) => u.key === key);
          if (!found) return { data: null, error: { message: 'not found' } };
          return {
            data: { arrayBuffer: async () => found.bytes.slice().buffer },
            error: null,
          };
        }),
      }),
    },
  })),
}));

import { POST as uploadFilePost } from './route';
import { POST as extractFilePost } from './[id]/extract/route';

function makePng(width = 640, height = 400): Uint8Array {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return new Uint8Array(buf);
}

function makeJpeg(width = 1024, height = 768): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x0b,
    0x08, (height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x11, 0x00,
    0xff, 0xd9,
  ]);
}

function makeWebp(width = 1280, height = 720): Uint8Array {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8X', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  buf.writeUIntLE(width - 1, 24, 3);
  buf.writeUIntLE(height - 1, 27, 3);
  return new Uint8Array(buf);
}

function mockUploadRequest(bytes: Uint8Array, name: string, type: string) {
  const req = new NextRequest('http://localhost/api/files', {
    method: 'POST',
    headers: { Origin: 'http://localhost' },
  });
  vi.spyOn(req, 'formData').mockResolvedValue({
    get: (field: string) =>
      field === 'file'
        ? { name, type, size: bytes.byteLength, arrayBuffer: async () => bytes.slice().buffer }
        : null,
  } as unknown as FormData);
  return req;
}

beforeEach(() => {
  mocks.insertedRows = [];
  mocks.updatedRows = [];
  mocks.storageUploads = [];
  mocks.fileRecord = null;
  mocks.chunkInserts = [];
  mocks.storageUploadError = null;
  mocks.cloudProxyActive = false;
  mocks.cloudProxyCalls = 0;
});

describe('Presentation Generator source image uploads (/api/files + /extract)', () => {
  it('uploads & extracts PNG, JPEG, and WebP including MIME quirks and misnamed extensions', async () => {
    const cases = [
      { bytes: makePng(640, 400), name: 'diagram.png', type: 'image/x-png', expectedMime: 'image/png', w: 640, h: 400 },
      { bytes: makePng(500, 300), name: 'misnamed.jpg', type: 'application/octet-stream', expectedMime: 'image/png', w: 500, h: 300 },
      { bytes: makeJpeg(1024, 768), name: 'photo.JPEG', type: 'image/pjpeg', expectedMime: 'image/jpeg', w: 1024, h: 768 },
      { bytes: makeWebp(1280, 720), name: 'hero.webp', type: '', expectedMime: 'image/webp', w: 1280, h: 720 },
    ];

    for (const c of cases) {
      const upRes = await uploadFilePost(mockUploadRequest(c.bytes, c.name, c.type));
      expect(upRes.status).toBe(201);
      const upBody = await upRes.json();
      expect(upBody.file.mimeType).toBe(c.expectedMime);
      expect(upBody.file.kind).toBe('image');

      const exRes = await extractFilePost(
        new NextRequest(`http://localhost/api/files/${upBody.file.id}/extract`, {
          method: 'POST',
          headers: { Origin: 'http://localhost' },
        }),
        { params: Promise.resolve({ id: upBody.file.id }) },
      );
      expect(exRes.status).toBe(200);
      const exBody = await exRes.json();
      expect(exBody.ok).toBe(true);
      expect(exBody.metadata).toMatchObject({ width: c.w, height: c.h, mimeType: c.expectedMime });
    }

    expect(mocks.storageUploads.map((u) => u.options.contentType)).toEqual([
      'image/png',
      'image/png',
      'image/jpeg',
      'image/webp',
    ]);
  });

  it('rejects unsupported formats (415) and corrupted/spoofed PNGs (422) before writing DB or storage', async () => {
    const exeRes = await uploadFilePost(
      mockUploadRequest(new TextEncoder().encode('MZ\x90\x00'), 'malware.exe', 'application/octet-stream'),
    );
    expect(exeRes.status).toBe(415);

    const bmpRes = await uploadFilePost(
      mockUploadRequest(new Uint8Array([0x42, 0x4d, 0x00, 0x00]), 'photo.bmp', 'image/bmp'),
    );
    expect(bmpRes.status).toBe(415);

    const spoofedRes = await uploadFilePost(
      mockUploadRequest(new TextEncoder().encode('not-a-valid-png'), 'fake.png', 'image/png'),
    );
    expect(spoofedRes.status).toBe(422);

    expect(mocks.insertedRows).toHaveLength(0);
    expect(mocks.storageUploads).toHaveLength(0);
  });

  it('sanitizes brackets, #, and spaces into S3-safe ASCII storage keys while keeping originalName', async () => {
    const upRes = await uploadFilePost(
      mockUploadRequest(makePng(800, 600), '[CITYPNG.COM]HD (1)#2.png', 'image/png'),
    );
    expect(upRes.status).toBe(201);
    const upBody = await upRes.json();
    expect(upBody.file.originalName).toBe('[CITYPNG.COM]HD (1)#2.png');
    expect(mocks.storageUploads).toHaveLength(1);
    expect(mocks.storageUploads[0].key).toMatch(/^[A-Za-z0-9/_.-]+$/);
    expect(mocks.storageUploads[0].key).not.toMatch(/[\[\]#%\s]/);
    expect(mocks.storageUploads[0].key.endsWith('.png')).toBe(true);
  });

  it('returns actionable storage error messages instead of opaque Upload failed.', async () => {
    mocks.storageUploadError = {
      message: 'new row violates row-level security policy',
      statusCode: '403',
    };
    const res = await uploadFilePost(mockUploadRequest(makePng(320, 240), 'pngegg.png', 'image/png'));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('permission denied');
  });

  it('forwards /api/files POST to trusted cloud when desktop cloud proxy is active', async () => {
    mocks.cloudProxyActive = true;
    const res = await uploadFilePost(mockUploadRequest(makePng(320, 240), 'pngegg.png', 'image/png'));
    expect(mocks.cloudProxyCalls).toBe(1);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.file.id).toBe('cloud-file-1');
  });
});
