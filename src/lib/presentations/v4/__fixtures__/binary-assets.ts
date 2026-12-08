// ─── Deterministic Binary Fixtures (Offline, Zero External Files) ─────────────
// Valid minimal binary images, graphics (SVG), fonts (WOFF2), audio (WAV),
// video (MP4), corrupted payloads, and hostile inputs for AssetRegistry & R1PT tests.

function u32BEBytes(n: number): [number, number, number, number] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function u32LEBytes(n: number): [number, number, number, number] {
  return [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
}

/** Valid 4x4 PNG binary with well-formed IHDR header (passes image-magic). */
export function makeValidPngBytes(width = 4, height = 4): Uint8Array {
  const ihdrData = [
    ...u32BEBytes(width),
    ...u32BEBytes(height),
    8, // bit depth
    2, // color type RGB
    0, // compression
    0, // filter
    0, // interlace
  ];
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, // PNG signature
    ...u32BEBytes(13), // IHDR length
    0x49, 0x48, 0x44, 0x52, // 'IHDR'
    ...ihdrData,
    0x00, 0x00, 0x00, 0x00, // dummy CRC
    ...u32BEBytes(0), // IEND length
    0x49, 0x45, 0x4e, 0x44, // 'IEND'
    0xae, 0x42, 0x60, 0x82,
  ]);
}

/** Valid minimal JPEG binary with SOI + SOF0 frame header + EOI. */
export function makeValidJpegBytes(width = 24, height = 16): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xc0, // SOF0
    0x00, 0x0b, // segment length = 11
    0x08, // precision
    (height >>> 8) & 0xff, height & 0xff,
    (width >>> 8) & 0xff, width & 0xff,
    0x01, 0x01, 0x11, 0x00, // 1 component
    0xff, 0xd9, // EOI
  ]);
}

/** Valid lossless WebP VP8L binary (28 bytes >= 20 byte minimum). */
export function makeValidWebpBytes(width = 8, height = 8): Uint8Array {
  const packed = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, // 'RIFF'
    ...u32LEBytes(20), // riff payload size
    0x57, 0x45, 0x42, 0x50, // 'WEBP'
    0x56, 0x50, 0x38, 0x4c, // 'VP8L'
    ...u32LEBytes(8), // padded VP8L chunk size
    0x2f, // VP8L signature byte
    ...u32LEBytes(packed),
    0x00, 0x00, 0x00, // padding bytes inside chunk
  ]);
}

/** Valid sanitized vector SVG graphic. */
export function makeValidSvgBytes(): Uint8Array {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80" fill="#047857"/></svg>';
  return new TextEncoder().encode(svg);
}

/** Unsafe XSS SVG carrying script tag and event handler. */
export function makeUnsafeXssSvgBytes(): Uint8Array {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><script>alert(1)</script><circle cx="20" cy="20" r="10"/></svg>';
  return new TextEncoder().encode(svg);
}

/** Valid WOFF2 binary header (>= 48 bytes). */
export function makeValidWoff2Bytes(seed = 1): Uint8Array {
  const bytes = new Uint8Array(64);
  // 'wOF2'
  bytes[0] = 0x77;
  bytes[1] = 0x4f;
  bytes[2] = 0x46;
  bytes[3] = 0x32;
  // flavor (OTTO / TTF) + length + tables
  bytes[4] = 0x00;
  bytes[5] = 0x01;
  bytes[6] = 0x00;
  bytes[7] = 0x00;
  bytes[12] = seed & 0xff;
  return bytes;
}

/** Valid 44-byte canonical PCM WAV audio header. */
export function makeValidWavBytes(): Uint8Array {
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, // 'RIFF'
    ...u32LEBytes(36),
    0x57, 0x41, 0x56, 0x45, // 'WAVE'
    0x66, 0x6d, 0x74, 0x20, // 'fmt '
    ...u32LEBytes(16), // PCM chunk size
    0x01, 0x00, // PCM format
    0x01, 0x00, // mono
    ...u32LEBytes(44_100), // sample rate
    ...u32LEBytes(88_200), // byte rate
    0x02, 0x00, // block align
    0x10, 0x00, // bits per sample
    0x64, 0x61, 0x74, 0x61, // 'data'
    ...u32LEBytes(0),
  ]);
}

/** Valid minimal ISO BMFF MP4 video binary (`ftypisom`). */
export function makeValidMp4Bytes(seed = 1): Uint8Array {
  return new Uint8Array([
    ...u32BEBytes(24), // boxSize = 24
    0x66, 0x74, 0x79, 0x70, // 'ftyp'
    0x69, 0x73, 0x6f, 0x6d, // 'isom'
    0x00, 0x00, 0x02, 0x00, // minor_version
    0x69, 0x73, 0x6f, 0x6d, // compatible brand
    0x6d, 0x70, 0x34, seed & 0xff,
  ]);
}
