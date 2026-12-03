import { describe, expect, it } from 'vitest';
import {
  inspectRasterImage,
  isSupportedImageExtension,
  isUploadBlobLike,
  normalizeImageMime,
} from './image-magic';

function makePng(width = 640, height = 480): Uint8Array {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return new Uint8Array(buf);
}

function makeJpeg(width = 800, height = 600, marker = 0xc0): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x10, // APP0 (16 bytes)
    0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, marker, 0x00, 0x0b, // SOF (11 bytes)
    0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x11, 0x00,
    0xff, 0xd9, // EOI
  ]);
}

function makeWebpLossy(width = 1024, height = 576): Uint8Array {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8 ', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  // Keyframe bit 0 = 0 + VP8 sync code 9D 01 2A at +3..+5
  buf[20] = 0x10;
  buf[23] = 0x9d;
  buf[24] = 0x01;
  buf[25] = 0x2a;
  buf.writeUInt16LE(width & 0x3fff, 26);
  buf.writeUInt16LE(height & 0x3fff, 28);
  return new Uint8Array(buf);
}

function makeWebpVp8x(width = 1280, height = 720): Uint8Array {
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

function makeWebpLossless(width = 400, height = 300): Uint8Array {
  const buf = Buffer.alloc(26);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(18, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8L', 12, 'ascii');
  buf.writeUInt32LE(5, 16);
  buf[20] = 0x2f;
  const packed = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  buf.writeUInt32LE(packed >>> 0, 21);
  return new Uint8Array(buf);
}

function makeGif(width = 120, height = 90): Uint8Array {
  const buf = Buffer.alloc(10);
  buf.write('GIF89a', 0, 'ascii');
  buf.writeUInt16LE(width, 6);
  buf.writeUInt16LE(height, 8);
  return new Uint8Array(buf);
}

describe('normalizeImageMime & extension helpers', () => {
  it('normalizes OS/browser MIME aliases, parameters, and empty/octet-stream MIME', () => {
    expect(normalizeImageMime('IMAGE/PNG; charset=utf-8')).toBe('image/png');
    expect(normalizeImageMime('image/x-png')).toBe('image/png');
    expect(normalizeImageMime('application/png')).toBe('image/png');
    expect(normalizeImageMime('application/x-png')).toBe('image/png');
    expect(normalizeImageMime('image/jpg')).toBe('image/jpeg');
    expect(normalizeImageMime('image/pjpeg')).toBe('image/jpeg');
    expect(normalizeImageMime('image/jfif')).toBe('image/jpeg');
    expect(normalizeImageMime('image/x-webp')).toBe('image/webp');
    expect(normalizeImageMime('image/x-gif')).toBe('image/gif');
    expect(normalizeImageMime('', 'slide-bg.PNG')).toBe('image/png');
    expect(normalizeImageMime('application/octet-stream', 'photo.JPEG')).toBe('image/jpeg');
    expect(normalizeImageMime('binary/octet-stream', 'hero.webp')).toBe('image/webp');
  });

  it('checks supported extensions and upload blob interface', () => {
    expect(isSupportedImageExtension('photo.PNG')).toBe(true);
    expect(isSupportedImageExtension('photo.jpeg')).toBe(true);
    expect(isSupportedImageExtension('hero.webp')).toBe(true);
    expect(isSupportedImageExtension('anim.gif', true)).toBe(true);
    expect(isSupportedImageExtension('anim.gif', false)).toBe(false);
    expect(isSupportedImageExtension('notes.pdf')).toBe(false);
    expect(isUploadBlobLike(new Blob(['hi'], { type: 'image/png' }))).toBe(true);
    expect(isUploadBlobLike('not-a-blob')).toBe(false);
  });
});

describe('inspectRasterImage', () => {
  it('accepts valid PNG, JPEG, WebP (VP8/VP8X/VP8L), and GIF', () => {
    expect(inspectRasterImage(makePng(640, 480))).toEqual({
      ok: true,
      mimeType: 'image/png',
      extension: 'png',
      width: 640,
      height: 480,
    });
    expect(inspectRasterImage(makeJpeg(800, 600, 0xc2))).toEqual({
      ok: true,
      mimeType: 'image/jpeg',
      extension: 'jpg',
      width: 800,
      height: 600,
    });
    expect(inspectRasterImage(makeWebpLossy(1024, 576))).toEqual({
      ok: true,
      mimeType: 'image/webp',
      extension: 'webp',
      width: 1024,
      height: 576,
    });
    expect(inspectRasterImage(makeWebpVp8x(1280, 720))).toMatchObject({
      ok: true,
      mimeType: 'image/webp',
      width: 1280,
      height: 720,
    });
    expect(inspectRasterImage(makeWebpLossless(400, 300))).toMatchObject({
      ok: true,
      mimeType: 'image/webp',
      width: 400,
      height: 300,
    });
    expect(inspectRasterImage(makeGif(120, 90), { allowGif: true })).toEqual({
      ok: true,
      mimeType: 'image/gif',
      extension: 'gif',
      width: 120,
      height: 90,
    });
  });

  it('trusts valid magic bytes even when MIME is empty, aliased, or extension mismatches', () => {
    const res = inspectRasterImage(makePng(512, 512), {
      filename: 'misnamed.jpg',
      mimeType: 'application/octet-stream',
    });
    expect(res).toEqual({
      ok: true,
      mimeType: 'image/png',
      extension: 'png',
      width: 512,
      height: 512,
    });
  });

  it('rejects empty, unsupported, and corrupted/spoofed images with exact reasons', () => {
    expect(inspectRasterImage(new Uint8Array(0))).toMatchObject({ ok: false, reason: 'empty' });
    expect(inspectRasterImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toMatchObject({
      ok: false,
      reason: 'corrupted',
    });
    expect(inspectRasterImage(new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x10]))).toMatchObject({
      ok: false,
      reason: 'corrupted',
    });
    expect(
      inspectRasterImage(new TextEncoder().encode('<!doctype html>'), {
        filename: 'fake.png',
        mimeType: 'image/png',
      }),
    ).toMatchObject({ ok: false, reason: 'corrupted' });
    expect(
      inspectRasterImage(new TextEncoder().encode('MZ\x90\x00'), {
        filename: 'program.exe',
        mimeType: 'application/x-msdownload',
      }),
    ).toMatchObject({ ok: false, reason: 'unsupported' });
    expect(inspectRasterImage(makeGif(), { allowGif: false })).toMatchObject({
      ok: false,
      reason: 'unsupported',
    });
  });
});
