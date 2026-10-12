// ─── Hosted media: container sniffing + object keys ────────────────────────
//
// A `.mp4` extension proves nothing — MIME-type spoofing is the standard way
// to smuggle arbitrary bytes past a file picker. The upload route therefore
// sniffs the first bytes of the payload and requires the container signature
// to agree with the claimed type.

import { VIDEO_EXTENSIONS } from './constants';

export type VideoContainer = 'mp4' | 'webm' | 'mov';

const EBML_MAGIC = [0x1a, 0x45, 0xdf, 0xa3];

function ascii(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < end && i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Identify a video container from its leading bytes.
 *   mp4/mov — `....ftyp<brand>` at offset 4 (QuickTime brands start with "qt")
 *   webm    — EBML header 1A 45 DF A3 (also used by Matroska)
 */
export function sniffVideoContainer(head: Uint8Array): VideoContainer | null {
  if (head.length < 12) return null;

  if (ascii(head, 4, 8) === 'ftyp') {
    const brand = ascii(head, 8, 12).toLowerCase();
    if (brand.startsWith('qt')) return 'mov';
    return 'mp4';
  }

  if (EBML_MAGIC.every((b, i) => head[i] === b)) return 'webm';

  return null;
}

/** Filesystem-safe, predictable object key for a hosted video. */
export function buildVideoObjectKey(videoId: string, container: VideoContainer): string {
  if (!/^[0-9a-f-]{36}$/i.test(videoId)) throw new Error('invalid_video_id');
  return `videos/${videoId}/source.${container === 'mov' ? 'mov' : container}`;
}

/** Filesystem-safe, predictable object key for a thumbnail. */
export function buildThumbnailObjectKey(videoId: string, ext: 'jpg' | 'png' | 'webp'): string {
  if (!/^[0-9a-f-]{36}$/i.test(videoId)) throw new Error('invalid_video_id');
  return `videos/${videoId}/thumb.${ext}`;
}

export interface UploadValidation {
  ok: boolean;
  container?: VideoContainer;
  error?: 'empty' | 'too_large' | 'unsupported_type' | 'spoofed_content';
}

/**
 * Validate a hosted video upload. `head` should be the first 16 bytes of the
 * file so content can be sniffed without buffering the whole payload.
 */
export function validateVideoUpload(input: {
  name: string;
  type: string;
  size: number;
  maxBytes: number;
  head: Uint8Array;
}): UploadValidation {
  const { name, type, size, maxBytes, head } = input;

  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: 'empty' };
  if (size > maxBytes) return { ok: false, error: 'too_large' };

  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  const claimedContainer: VideoContainer | null =
    ext === 'mp4' || ext === 'webm' || ext === 'mov'
      ? ext
      : type === 'video/mp4'
        ? 'mp4'
        : type === 'video/webm'
          ? 'webm'
          : type === 'video/quicktime'
            ? 'mov'
            : null;

  if (!claimedContainer) return { ok: false, error: 'unsupported_type' };

  const sniffed = sniffVideoContainer(head);
  if (!sniffed) return { ok: false, error: 'spoofed_content' };
  if (sniffed !== claimedContainer) return { ok: false, error: 'spoofed_content' };

  return { ok: true, container: sniffed };
}

/** Map a thumbnail extension to its MIME type. */
export function thumbnailExtFor(mime: string): 'jpg' | 'png' | 'webp' | null {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return null;
  }
}

/** Extension for an extension-less filename derived from a MIME type. */
export function extensionForMime(mime: string): string | null {
  for (const [ext, type] of Object.entries(VIDEO_EXTENSIONS)) {
    if (type === mime) return ext;
  }
  return null;
}
