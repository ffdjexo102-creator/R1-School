import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const PID = '11111111-1111-4111-8111-111111111111';

const mocks = vi.hoisted(() => ({
  authOk: true,
  presFound: true,
  uploadCalls: [] as Array<{ bucket: string; key: string; bytes: Uint8Array; options: Record<string, unknown> }>,
  uploadError: null as null | { message: string },
  signedUrlError: null as null | { message: string },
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

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({
    from: () => {
      const b: Record<string, unknown> = {};
      b.select = vi.fn(() => b);
      b.eq = vi.fn(() => b);
      b.maybeSingle = vi.fn(async () => ({ data: mocks.presFound ? { id: PID } : null, error: null }));
      return b;
    },
  })),
  createServiceSupabaseClient: vi.fn(() => ({
    storage: {
      from: (bucket: string) => ({
        upload: vi.fn(async (key: string, bytes: Uint8Array, options: Record<string, unknown>) => {
          mocks.uploadCalls.push({ bucket, key, bytes, options });
          return { data: mocks.uploadError ? null : { path: key }, error: mocks.uploadError };
        }),
        createSignedUrl: vi.fn(async (key: string) => {
          if (mocks.signedUrlError) return { data: null, error: mocks.signedUrlError };
          return { data: { signedUrl: `https://example.supabase.co/storage/v1/object/sign/${bucket}/${key}?token=sig` }, error: null };
        }),
      }),
    },
  })),
}));

import { POST } from './route';

function makePng(width = 640, height = 360): Uint8Array {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return new Uint8Array(buf);
}

function makeJpeg(width = 800, height = 600): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x0b,
    0x08, (height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x11, 0x00,
    0xff, 0xd9,
  ]);
}

function makeWebp(width = 1024, height = 576): Uint8Array {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8 ', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  buf[20] = 0x10;
  buf[23] = 0x9d;
  buf[24] = 0x01;
  buf[25] = 0x2a;
  buf.writeUInt16LE(width & 0x3fff, 26);
  buf.writeUInt16LE(height & 0x3fff, 28);
  return new Uint8Array(buf);
}

function requestWithMockFormFile(file: unknown) {
  const req = new NextRequest(`http://localhost/api/presentations/${PID}/images`, {
    method: 'POST',
    headers: { Origin: 'http://localhost' },
  });
  vi.spyOn(req, 'formData').mockResolvedValue({
    get: (name: string) => (name === 'file' ? file : null),
  } as unknown as FormData);
  return req;
}

function fakeUploadedBlob(bytes: Uint8Array, name: string, type: string, sizeOverride?: number) {
  return {
    name,
    type,
    size: sizeOverride ?? bytes.byteLength,
    arrayBuffer: async () => bytes.slice().buffer,
  };
}

const params = Promise.resolve({ id: PID });

beforeEach(() => {
  mocks.authOk = true;
  mocks.presFound = true;
  mocks.uploadCalls = [];
  mocks.uploadError = null;
  mocks.signedUrlError = null;
});

describe('POST /api/presentations/[id]/images', () => {
  it('uploads valid PNG, JPEG, and WebP via real multipart FormData and returns signed URLs', async () => {
    const cases = [
      { bytes: makePng(640, 360), filename: 'slide.png', mime: 'image/png', expectedMime: 'image/png', expectedExt: '.png' },
      { bytes: makeJpeg(800, 600), filename: 'photo.jpg', mime: 'image/jpeg', expectedMime: 'image/jpeg', expectedExt: '.jpg' },
      { bytes: makeWebp(1024, 576), filename: 'hero.webp', mime: 'image/webp', expectedMime: 'image/webp', expectedExt: '.webp' },
    ];

    for (const c of cases) {
      const fd = new FormData();
      fd.append('file', new File([c.bytes as BlobPart], c.filename, { type: c.mime }));
      const req = new NextRequest(`http://localhost/api/presentations/${PID}/images`, {
        method: 'POST',
        headers: { Origin: 'http://localhost' },
        body: fd,
      });
      const res = await POST(req, { params });
      expect(res.status).toBe(201);
      const body = await res.json();
      expect(body.url).toContain('https://example.supabase.co/storage/v1/object/sign/presentation-images/');
      expect(body.key).toMatch(new RegExp(`^presentations/${PID}/.+${c.expectedExt}$`));
      expect(body.mimeType).toBe(c.expectedMime);
    }

    expect(mocks.uploadCalls).toHaveLength(3);
    expect(mocks.uploadCalls.map((u) => u.options.contentType)).toEqual(['image/png', 'image/jpeg', 'image/webp']);
  });

  it('accepts valid PNG/JPEG/WebP even with empty MIME, application/octet-stream, image/x-png, or wrong extension', async () => {
    const trickyCases = [
      fakeUploadedBlob(makePng(), 'diagram.png', ''),
      fakeUploadedBlob(makePng(), 'chart.PNG', 'application/octet-stream'),
      fakeUploadedBlob(makePng(), 'screenshot.png', 'image/x-png'),
      fakeUploadedBlob(makePng(), 'misnamed.jpg', 'image/jpeg'),
      fakeUploadedBlob(makeJpeg(), 'camera.jpg', 'image/pjpeg'),
      fakeUploadedBlob(makeWebp(), 'hero.webp', 'image/x-webp'),
    ];

    for (const blob of trickyCases) {
      const res = await POST(requestWithMockFormFile(blob), { params });
      expect(res.status).toBe(201);
    }

    expect(mocks.uploadCalls.slice(0, 4).every((c) => c.options.contentType === 'image/png' && c.key.endsWith('.png'))).toBe(true);
    expect(mocks.uploadCalls[4].options.contentType).toBe('image/jpeg');
    expect(mocks.uploadCalls[5].options.contentType).toBe('image/webp');
  });

  it('rejects unsupported files (415), corrupted/spoofed PNGs (422), empty files (400), and >6 MB files (413)', async () => {
    const exeRes = await POST(
      requestWithMockFormFile(fakeUploadedBlob(new TextEncoder().encode('MZ\x90\x00'), 'run.exe', 'application/x-msdownload')),
      { params },
    );
    expect(exeRes.status).toBe(415);

    const bmpRes = await POST(
      requestWithMockFormFile(fakeUploadedBlob(new Uint8Array([0x42, 0x4d, 0x00, 0x00]), 'legacy.bmp', 'image/bmp')),
      { params },
    );
    expect(bmpRes.status).toBe(415);

    const corruptedRes = await POST(
      requestWithMockFormFile(fakeUploadedBlob(new TextEncoder().encode('<!doctype html>bad'), 'broken.png', 'image/png')),
      { params },
    );
    expect(corruptedRes.status).toBe(422);

    const emptyRes = await POST(
      requestWithMockFormFile(fakeUploadedBlob(new Uint8Array(0), 'empty.png', 'image/png')),
      { params },
    );
    expect(emptyRes.status).toBe(400);

    const largeRes = await POST(
      requestWithMockFormFile(fakeUploadedBlob(makePng(), 'huge.png', 'image/png', 6 * 1024 * 1024 + 1)),
      { params },
    );
    expect(largeRes.status).toBe(413);
    expect(mocks.uploadCalls).toHaveLength(0);
  });
});
