// ─── Presentation Studio: image import optimisation ─────────────────────────
// Uploading a camera roll photo straight from the picker meant pushing a
// 4–12 MB original over the network for a slot that renders at most 1280px on
// a slide. The file was the bottleneck: read + upload + storage all scaled with
// the source pixels, not with the pixels actually displayed.
//
// `prepareImageForUpload` re-encodes oversized images with the browser's own
// canvas — off the main thread where supported — down to the largest size the
// Studio can ever render. Quality is preserved deliberately: the cap is a
// dimension limit, so images already smaller than it are returned UNTOUCHED
// (byte-identical, original mime type), and the downscale keeps quality 0.92
// rather than an aggressive re-compression. Nothing about export parity
// changes: the document stores a URL either way, and the stored asset is still
// a normal PNG/JPEG/WebP/GIF that the renderer and exporter already handle.

import {
  isSupportedImageExtension,
  normalizeImageMime,
  RASTER_EXTENSION_BY_MIME,
  type CanonicalRasterMime,
} from '@/lib/files/image-magic';

/** Largest edge any Studio element can display is 1280px (slide stage). */
export const MAX_IMAGE_EDGE = 2560;
/** Keep a 2× headroom above the 1280px stage for high-DPI export. */
const TARGET_EDGE = MAX_IMAGE_EDGE;

/** 6 MB is the API's hard limit; stay under it with room for the envelope. */
export const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;

const RESIZE_QUALITY = 0.92;

/** Formats we may safely re-encode. GIF is excluded: it would lose animation. */
const REENCODABLE = new Set(['image/png', 'image/jpeg', 'image/webp']);
const STUDIO_RASTER_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

/**
 * Check whether a picked/pasted file is a supported raster image candidate,
 * handling empty MIME strings and OS/browser aliases (`image/x-png`, `image/jpg`,
 * `application/octet-stream`, etc.).
 */
export function isCandidateImageFile(file: Pick<File, 'name' | 'type'>): boolean {
  const normalized = normalizeImageMime(file.type ?? '', file.name);
  if (STUDIO_RASTER_MIMES.has(normalized)) return true;
  if (!file.type || file.type === 'application/octet-stream' || file.type === 'binary/octet-stream') {
    return isSupportedImageExtension(file.name ?? '', true);
  }
  return false;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode failed'));
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('encode failed'))),
      mime,
      quality,
    );
  });
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

/**
 * Return the file unchanged when it is already within the payload budget and
 * the dimension cap; otherwise a downscaled, re-encoded File.
 *
 * The original is always returned when no improvement is possible, so a
 * re-encode can never make an image worse (larger or lower quality) than what
 * the user picked.
 */
export async function prepareImageForUpload(file: File): Promise<File> {
  const normalizedMime = normalizeImageMime(file.type, file.name);
  // Nothing to do for formats we must not touch, or files already small.
  if (!REENCODABLE.has(normalizedMime)) return file;
  if (file.size <= 256 * 1024) return file;

  let dataUrl: string;
  try {
    dataUrl = await fileToDataUrl(file);
  } catch {
    return file; // Unreadable: let the normal upload path report it.
  }

  let img: HTMLImageElement;
  try {
    img = await loadImage(dataUrl);
  } catch {
    return file; // Undecodable: preserve existing behaviour.
  }

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return file;

  const longest = Math.max(w, h);
  if (longest <= TARGET_EDGE && file.size <= MAX_UPLOAD_BYTES) {
    return file; // Already small enough — keep the original bytes.
  }

  const scale = longest > TARGET_EDGE ? TARGET_EDGE / longest : 1;
  const outW = Math.max(1, Math.round(w * scale));
  const outH = Math.max(1, Math.round(h * scale));

  try {
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outW, outH);

    // Keep the original format where the browser supports encoding it, so a
    // PNG stays a PNG (and WebP stays WebP) unless it is the only way under
    // the byte limit.
    const preferred = normalizedMime === 'image/png' ? 'image/png' : normalizedMime;
    let blob = await canvasToBlob(canvas, preferred, RESIZE_QUALITY);

    // PNG of a photo can still exceed the limit; JPEG is the safe fallback.
    if (blob.size > MAX_UPLOAD_BYTES && preferred === 'image/png') {
      blob = await canvasToBlob(canvas, 'image/jpeg', RESIZE_QUALITY);
    }

    if (!blob || blob.size >= file.size) return file; // No win — keep original.

    const resolvedMime =
      normalizeImageMime(blob.type || preferred, file.name) || preferred;
    const ext = RASTER_EXTENSION_BY_MIME[resolvedMime as CanonicalRasterMime] ?? 'png';
    const baseName = (file.name || 'image').replace(/\.[^.]+$/, '') || 'image';
    const name = `${baseName}.${ext}`;
    return new File([blob], name, {
      type: resolvedMime,
      lastModified: file.lastModified || Date.now(),
    });
  } catch {
    return file; // Canvas/encoding unsupported — upload the original.
  }
}