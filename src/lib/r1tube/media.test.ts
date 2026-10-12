import { describe, expect, it } from 'vitest';
import { MAX_VIDEO_BYTES } from './constants';
import {
  buildThumbnailObjectKey,
  buildVideoObjectKey,
  sniffVideoContainer,
  thumbnailExtFor,
  validateVideoUpload,
} from './media';

/** ftyp box: 4-byte size + 'ftyp' + brand. */
function mp4Head(brand = 'isom'): Uint8Array {
  const head = new Uint8Array(16);
  head.set([0x00, 0x00, 0x00, 0x18], 0);
  head.set([0x66, 0x74, 0x79, 0x70], 4); // 'ftyp'
  head.set([...brand].map((c) => c.charCodeAt(0)), 8);
  return head;
}

function webmHead(): Uint8Array {
  return new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
}

function movHead(): Uint8Array {
  return mp4Head('qt  ');
}

describe('sniffVideoContainer', () => {
  it('identifies ISO MP4', () => {
    expect(sniffVideoContainer(mp4Head('isom'))).toBe('mp4');
    expect(sniffVideoContainer(mp4Head('mp42'))).toBe('mp4');
    expect(sniffVideoContainer(mp4Head('avc1'))).toBe('mp4');
  });

  it('identifies QuickTime by its brand', () => {
    expect(sniffVideoContainer(movHead())).toBe('mov');
  });

  it('identifies WebM/Matroska by the EBML magic', () => {
    expect(sniffVideoContainer(webmHead())).toBe('webm');
  });

  it('returns null for short or unknown data', () => {
    expect(sniffVideoContainer(new Uint8Array(4))).toBeNull();
    expect(sniffVideoContainer(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]))).toBeNull();
    expect(sniffVideoContainer(new Uint8Array(0))).toBeNull();
  });
});

describe('validateVideoUpload', () => {
  const base = { name: 'lecture.mp4', type: 'video/mp4', size: 1024, maxBytes: MAX_VIDEO_BYTES };

  it('accepts a genuine matching upload', () => {
    expect(validateVideoUpload({ ...base, head: mp4Head() })).toEqual({
      ok: true,
      container: 'mp4',
    });
    expect(
      validateVideoUpload({ ...base, name: 'a.webm', type: 'video/webm', head: webmHead() })
    ).toEqual({ ok: true, container: 'webm' });
  });

  it('rejects empty and oversized payloads', () => {
    expect(validateVideoUpload({ ...base, size: 0, head: mp4Head() })).toEqual({
      ok: false,
      error: 'empty',
    });
    expect(
      validateVideoUpload({ ...base, size: MAX_VIDEO_BYTES + 1, head: mp4Head() })
    ).toEqual({ ok: false, error: 'too_large' });
  });

  it('rejects unsupported types and extensions', () => {
    expect(
      validateVideoUpload({ ...base, name: 'x.pdf', type: 'application/pdf', head: mp4Head() })
    ).toEqual({ ok: false, error: 'unsupported_type' });
  });

  it('rejects content that does not match the claim (spoofing)', () => {
    // Claims .mp4 but the bytes are WebM.
    expect(validateVideoUpload({ ...base, head: webmHead() })).toEqual({
      ok: false,
      error: 'spoofed_content',
    });
    // Claims .mp4 but the bytes are a PDF header.
    const pdf = new Uint8Array(16);
    pdf.set([0x25, 0x50, 0x44, 0x46], 0); // %PDF
    expect(validateVideoUpload({ ...base, head: pdf })).toEqual({
      ok: false,
      error: 'spoofed_content',
    });
  });

  it('falls back to the MIME type when the extension is missing', () => {
    expect(
      validateVideoUpload({ ...base, name: 'noextension', type: 'video/webm', head: webmHead() })
    ).toEqual({ ok: true, container: 'webm' });
  });
});

describe('object keys', () => {
  const id = '1f0a9c2e-1111-4222-8333-abcdefabcdef';

  it('builds stable, namespaced keys', () => {
    expect(buildVideoObjectKey(id, 'mp4')).toBe(`videos/${id}/source.mp4`);
    expect(buildVideoObjectKey(id, 'mov')).toBe(`videos/${id}/source.mov`);
    expect(buildThumbnailObjectKey(id, 'jpg')).toBe(`videos/${id}/thumb.jpg`);
  });

  it('refuses a non-uuid video id (path traversal guard)', () => {
    expect(() => buildVideoObjectKey('../../etc/passwd', 'mp4')).toThrow('invalid_video_id');
    expect(() => buildThumbnailObjectKey('not-a-uuid', 'jpg')).toThrow('invalid_video_id');
  });
});

describe('thumbnailExtFor', () => {
  it('maps only image types', () => {
    expect(thumbnailExtFor('image/jpeg')).toBe('jpg');
    expect(thumbnailExtFor('image/png')).toBe('png');
    expect(thumbnailExtFor('image/webp')).toBe('webp');
    expect(thumbnailExtFor('image/gif')).toBeNull();
    expect(thumbnailExtFor('video/mp4')).toBeNull();
  });
});
