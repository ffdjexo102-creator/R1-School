/**
 * R1 Presentation Studio 4.0 — Zero-Dependency Mobile `.r1pt` Package Engine
 *
 * Pure-TS implementation (compatible with React Native Hermes, Jest, and WebView)
 * providing:
 *   1. FIPS 180-4 SHA-256 verification
 *   2. Bounded RFC 1951 raw DEFLATE decompression (anti-Zip-Bomb)
 *   3. Raw ZIP Central Directory + Local Header audit (Zip-Slip, symlinks,
 *      duplicates, case collisions, encryption, LFH/CDH spoofing)
 *   4. Manifest, signature envelope, IR v4, asset & remote-URL checks
 *   5. Hardened offline HTML5 WebView player generator (`connect-src 'none'`,
 *      embedded base64 `@font-face` fonts & images, Arabic RTL, 720p/1080p,
 *      WAAPI transitions, fragments, seeking, playback rate, reduced-motion)
 */

// ─── Mobile Resource Limits (Aligned with Phase 1 Package Contract) ───────────

export interface MobileR1ptLimits {
  maxCompressedBytes: number;
  maxUncompressedBytes: number;
  maxEntryCount: number;
  maxSingleEntryBytes: number;
  maxManifestBytes: number;
  maxSignatureBytes: number;
  maxPresentationJsonBytes: number;
  maxCompressionRatio: number;
}

export const MOBILE_R1PT_LIMITS: MobileR1ptLimits = {
  maxCompressedBytes: 75 * 1024 * 1024,
  maxUncompressedBytes: 120 * 1024 * 1024,
  maxEntryCount: 500,
  maxSingleEntryBytes: 25 * 1024 * 1024,
  maxManifestBytes: 2 * 1024 * 1024,
  maxSignatureBytes: 64 * 1024,
  maxPresentationJsonBytes: 16 * 1024 * 1024,
  maxCompressionRatio: 100,
};

export const R1PT_MIME_TYPE = 'application/vnd.r1.presentation+zip';
export const R1PT_SIGNATURE_DOMAIN_PREFIX = 'R1PT-MANIFEST-SIG-V1\n';

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: false });
const UTF8_ENCODER = new TextEncoder();

const EMBEDDED_KEY_FIELDS = [
  'publicKey',
  'publicKeyPem',
  'pubKey',
  'jwk',
  'certificate',
  'cert',
  'x5c',
] as const;

// ─── Pure-TS FIPS 180-4 SHA-256 ───────────────────────────────────────────────

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_INIT = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export function sha256HexMobile(bytes: Uint8Array): string {
  const len = bytes.byteLength;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes, 0);
  padded[len] = 0x80;

  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = SHA256_INIT[0];
  let h1 = SHA256_INIT[1];
  let h2 = SHA256_INIT[2];
  let h3 = SHA256_INIT[3];
  let h4 = SHA256_INIT[4];
  let h5 = SHA256_INIT[5];
  let h6 = SHA256_INIT[6];
  let h7 = SHA256_INIT[7];

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let t = 0; t < 16; t += 1) {
      w[t] = view.getUint32(offset + t * 4, false);
    }
    for (let t = 16; t < 64; t += 1) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let t = 0; t < 64; t += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[t] + w[t]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

// ─── Bounded RFC 1951 Raw DEFLATE Inflater (Anti-Zip-Bomb) ────────────────────

interface HuffmanNode {
  left: HuffmanNode | null;
  right: HuffmanNode | null;
  symbol: number; // >= 0 for leaf
}

const LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
  163, 195, 227, 258,
];
const LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537,
  2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13,
  13,
];
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function buildHuffmanTrie(lengths: number[]): HuffmanNode {
  let maxBits = 0;
  for (const len of lengths) {
    if (len > maxBits) maxBits = len;
  }
  const blCount = new Int32Array(maxBits + 1);
  for (const len of lengths) {
    if (len > 0) blCount[len] += 1;
  }
  const nextCode = new Int32Array(maxBits + 1);
  let code = 0;
  for (let bits = 1; bits <= maxBits; bits += 1) {
    code = (code + blCount[bits - 1]) << 1;
    nextCode[bits] = code;
  }

  const root: HuffmanNode = { left: null, right: null, symbol: -1 };
  for (let sym = 0; sym < lengths.length; sym += 1) {
    const len = lengths[sym];
    if (len === 0) continue;
    const assigned = nextCode[len];
    nextCode[len] += 1;
    let node = root;
    for (let bit = len - 1; bit >= 0; bit -= 1) {
      const b = (assigned >>> bit) & 1;
      if (b === 0) {
        if (!node.left) node.left = { left: null, right: null, symbol: -1 };
        node = node.left;
      } else {
        if (!node.right) node.right = { left: null, right: null, symbol: -1 };
        node = node.right;
      }
    }
    node.symbol = sym;
  }
  return root;
}

const FIXED_LIT_LENGTHS = (() => {
  const arr: number[] = [];
  for (let i = 0; i <= 143; i += 1) arr.push(8);
  for (let i = 144; i <= 255; i += 1) arr.push(9);
  for (let i = 256; i <= 279; i += 1) arr.push(7);
  for (let i = 280; i <= 287; i += 1) arr.push(8);
  return arr;
})();
const FIXED_DIST_LENGTHS = new Array<number>(32).fill(5);
const FIXED_LIT_TREE = buildHuffmanTrie(FIXED_LIT_LENGTHS);
const FIXED_DIST_TREE = buildHuffmanTrie(FIXED_DIST_LENGTHS);

export function inflateRawBounded(
  compressed: Uint8Array,
  maxOutputBytes: number,
): { ok: true; bytes: Uint8Array } | { ok: false; code: 'zip_bomb' | 'malformed_zip'; error: string } {
  let bytePos = 0;
  let bitBuf = 0;
  let bitCount = 0;

  const readBit = (): number => {
    if (bitCount === 0) {
      if (bytePos >= compressed.byteLength) {
        throw new Error('Unexpected end of DEFLATE stream');
      }
      bitBuf = compressed[bytePos];
      bytePos += 1;
      bitCount = 8;
    }
    const bit = bitBuf & 1;
    bitBuf >>>= 1;
    bitCount -= 1;
    return bit;
  };

  const readBits = (n: number): number => {
    let val = 0;
    for (let i = 0; i < n; i += 1) {
      val |= readBit() << i;
    }
    return val;
  };

  const alignByte = () => {
    bitBuf = 0;
    bitCount = 0;
  };

  const decodeSymbol = (tree: HuffmanNode): number => {
    let node: HuffmanNode | null = tree;
    while (node && node.symbol < 0) {
      node = readBit() === 0 ? node.left : node.right;
    }
    if (!node || node.symbol < 0) {
      throw new Error('Invalid Huffman symbol in DEFLATE stream');
    }
    return node.symbol;
  };

  const out: number[] = [];

  try {
    let isFinal = 0;
    while (isFinal === 0) {
      isFinal = readBits(1);
      const btype = readBits(2);

      if (btype === 3) {
        return { ok: false, code: 'malformed_zip', error: 'Invalid DEFLATE block type 3.' };
      }

      if (btype === 0) {
        alignByte();
        if (bytePos + 4 > compressed.byteLength) {
          return { ok: false, code: 'malformed_zip', error: 'Truncated uncompressed DEFLATE block.' };
        }
        const len = compressed[bytePos] | (compressed[bytePos + 1] << 8);
        const nlen = compressed[bytePos + 2] | (compressed[bytePos + 3] << 8);
        bytePos += 4;
        if ((len ^ 0xffff) !== nlen) {
          return { ok: false, code: 'malformed_zip', error: 'Corrupted stored DEFLATE block length.' };
        }
        if (out.length + len > maxOutputBytes) {
          return {
            ok: false,
            code: 'zip_bomb',
            error: `Decompressed payload exceeded ${maxOutputBytes} byte limit.`,
          };
        }
        if (bytePos + len > compressed.byteLength) {
          return { ok: false, code: 'malformed_zip', error: 'Truncated stored DEFLATE data.' };
        }
        for (let i = 0; i < len; i += 1) {
          out.push(compressed[bytePos + i]);
        }
        bytePos += len;
        continue;
      }

      let litTree: HuffmanNode;
      let distTree: HuffmanNode;
      if (btype === 1) {
        litTree = FIXED_LIT_TREE;
        distTree = FIXED_DIST_TREE;
      } else {
        const hlit = readBits(5) + 257;
        const hdist = readBits(5) + 1;
        const hclen = readBits(4) + 4;
        const clLengths = new Array<number>(19).fill(0);
        for (let i = 0; i < hclen; i += 1) {
          clLengths[CL_ORDER[i]] = readBits(3);
        }
        const clTree = buildHuffmanTrie(clLengths);
        const totalCodes = hlit + hdist;
        const allLengths: number[] = [];
        while (allLengths.length < totalCodes) {
          const sym = decodeSymbol(clTree);
          if (sym < 16) {
            allLengths.push(sym);
          } else if (sym === 16) {
            if (allLengths.length === 0) throw new Error('Invalid repeat code 16');
            const prev = allLengths[allLengths.length - 1];
            const rep = 3 + readBits(2);
            for (let r = 0; r < rep; r += 1) allLengths.push(prev);
          } else if (sym === 17) {
            const rep = 3 + readBits(3);
            for (let r = 0; r < rep; r += 1) allLengths.push(0);
          } else if (sym === 18) {
            const rep = 11 + readBits(7);
            for (let r = 0; r < rep; r += 1) allLengths.push(0);
          }
        }
        litTree = buildHuffmanTrie(allLengths.slice(0, hlit));
        distTree = buildHuffmanTrie(allLengths.slice(hlit, hlit + hdist));
      }

      for (;;) {
        const sym = decodeSymbol(litTree);
        if (sym < 256) {
          if (out.length + 1 > maxOutputBytes) {
            return {
              ok: false,
              code: 'zip_bomb',
              error: `Decompressed payload exceeded ${maxOutputBytes} byte limit.`,
            };
          }
          out.push(sym);
        } else if (sym === 256) {
          break;
        } else {
          const lenIdx = sym - 257;
          if (lenIdx < 0 || lenIdx >= LEN_BASE.length) {
            return { ok: false, code: 'malformed_zip', error: `Invalid length code ${sym}.` };
          }
          const copyLen = LEN_BASE[lenIdx] + readBits(LEN_EXTRA[lenIdx]);
          const distSym = decodeSymbol(distTree);
          if (distSym < 0 || distSym >= DIST_BASE.length) {
            return { ok: false, code: 'malformed_zip', error: `Invalid distance code ${distSym}.` };
          }
          const dist = DIST_BASE[distSym] + readBits(DIST_EXTRA[distSym]);
          if (dist <= 0 || dist > out.length) {
            return { ok: false, code: 'malformed_zip', error: 'Invalid back-reference distance.' };
          }
          if (out.length + copyLen > maxOutputBytes) {
            return {
              ok: false,
              code: 'zip_bomb',
              error: `Decompressed payload exceeded ${maxOutputBytes} byte limit.`,
            };
          }
          for (let k = 0; k < copyLen; k += 1) {
            out.push(out[out.length - dist]);
          }
        }
      }
    }

    return { ok: true, bytes: new Uint8Array(out) };
  } catch (err) {
    return {
      ok: false,
      code: 'malformed_zip',
      error: err instanceof Error ? err.message : 'Failed to inflate DEFLATE payload.',
    };
  }
}

// ─── Mobile ZIP Security Inspection & Extraction ──────────────────────────────

const EOCD_SIG = 0x06054b50;
const CDH_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

function readU16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function validateSafeEntryPath(rawPath: string, allowTrailingSlash = false): boolean {
  if (!rawPath || rawPath.includes('\0') || rawPath.includes('\\')) return false;
  if (rawPath.startsWith('/') || /^[A-Za-z]:/.test(rawPath)) return false;
  const trimmed = allowTrailingSlash ? rawPath.replace(/\/+$/, '') : rawPath;
  if (!trimmed) return !allowTrailingSlash ? false : false;
  const segments = trimmed.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') return false;
  }
  return true;
}

function hasExecutableMagic(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 2) return false;
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) return true;
  if (bytes.byteLength >= 4) {
    if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) return true;
    if (bytes[0] === 0x23 && bytes[1] === 0x21) return true;
  }
  return false;
}

export interface MobileManifestFileDecl {
  path: string;
  byteLength: number;
  sha256: string;
  mimeType: string;
  role: string;
}

export interface MobileR1ptManifest {
  formatVersion: string;
  minReaderFormatVersion?: string;
  presentation: {
    id: string;
    title: string;
    slideCount: number;
    stage: { width: number; height: number; aspectRatio?: string };
  };
  files: MobileManifestFileDecl[];
}

export type MobileAuthenticityStatus =
  | { readonly status: 'verified-publisher'; readonly keyId: string; readonly label: string }
  | { readonly status: 'unsigned'; readonly reason: string }
  | {
      readonly status:
        | 'signed-unverified-key'
        | 'invalid-signature'
        | 'malformed-signature'
        | 'embedded-key-rejected';
      readonly keyId?: string;
      readonly reason: string;
    };

export interface MobileExtractedR1ptPackage {
  readonly ok: true;
  readonly trustState: 'verified-trusted' | 'unsigned-local' | 'untrusted-signature';
  readonly authenticity: MobileAuthenticityStatus;
  readonly manifestSha256: string;
  readonly filesVerified: number;
  readonly manifest: MobileR1ptManifest;
  readonly presentation: {
    id: string;
    title: string;
    stage: { width: number; height: number };
    slides: Array<{
      id: string;
      name?: string;
      hidden?: boolean;
      transition?: string;
      background?: { fill?: string; imageUrl?: string };
      backgroundAssetRef?: { assetId: string; category: string };
      animation?: { fragments?: Array<{ index: number; targetElementIds?: string[] }> };
      scene?: { engine?: string; source?: { html?: string; css?: string } };
      elements: Array<{
        id: string;
        kind: string;
        x: number;
        y: number;
        w: number;
        h: number;
        rotation?: number;
        hidden?: boolean;
        layerIndex?: number;
        appearance?: { fill?: string; stroke?: string; strokeWidth?: number; radius?: number; opacity?: number };
        assetRef?: { assetId: string; category: string };
        imageSlot?: { assetId?: string; imageUrl?: string };
        imageUrl?: string;
        text?: {
          alignment?: string;
          lineHeight?: number;
          paragraphs?: Array<{ runs: Array<{ text: string; fontFamily?: string; fontSize?: number; weight?: string; italic?: boolean; color?: string }> }>;
        };
      }>;
    }>;
    assets?: { assets?: Record<string, { assetId: string; category: string; mimeType: string; sha256: string; packagePath: string; originalFilename?: string; license?: { spdx: string; family?: string } }> };
    theme?: {
      inlineSpec?: {
        colors?: { bg?: string; surface?: string; text?: string; accent?: string };
        typography?: {
          fontPair?: { display?: string; body?: string };
          fontAssets?: Array<{ family: string; assetId?: string; weight: number | string; style: string }>;
        };
      };
    };
  };
  readonly themeCss: string;
  readonly fontDataUrls: ReadonlyArray<{ family: string; weight: string; style: string; unicodeRange?: string; dataUrl: string }>;
  readonly assetDataUrls: ReadonlyMap<string, string>;
  readonly extractedFiles: ReadonlyMap<string, Uint8Array>;
}

export type MobileExtractR1ptResult =
  | MobileExtractedR1ptPackage
  | { readonly ok: false; readonly code: string; readonly error: string };

export interface MobileTrustKey {
  keyId: string;
  label: string;
  publicKeyPem: string;
  trustLevel?: 'official-r1' | 'institution' | 'user-pinned';
  status?: 'active' | 'revoked' | 'expired';
  notBefore?: string;
  notAfter?: string;
}

export const BUILTIN_MOBILE_PRODUCTION_KEYS: readonly MobileTrustKey[] = Object.freeze([]);

const FORBIDDEN_MOBILE_PRIV_MARKERS = [
  'BEGIN PRIVATE KEY',
  'BEGIN ENCRYPTED PRIVATE KEY',
  'BEGIN EC PRIVATE KEY',
  'BEGIN RSA PRIVATE KEY',
  'BEGIN OPENSSH PRIVATE KEY',
  'PRIVATE KEY-----',
] as const;

export function assertMobilePublicKeyPemOnly(rawPem: string): { ok: true; pem: string } | { ok: false; error: string } {
  const normalized = rawPem.replace(/\r\n/g, '\n').trim();
  const upper = normalized.toUpperCase();
  for (const m of FORBIDDEN_MOBILE_PRIV_MARKERS) {
    if (upper.includes(m)) {
      return { ok: false, error: 'Private key material is forbidden in mobile trust stores.' };
    }
  }
  if (!normalized.startsWith('-----BEGIN PUBLIC KEY-----') || !normalized.endsWith('-----END PUBLIC KEY-----')) {
    return { ok: false, error: 'Expected SPKI public key PEM.' };
  }
  return { ok: true, pem: normalized };
}

export function resolveMobileProvisionedTrustKeys(envJson?: string): MobileTrustKey[] {
  const byId = new Map<string, MobileTrustKey>();
  for (const k of BUILTIN_MOBILE_PRODUCTION_KEYS) {
    const check = assertMobilePublicKeyPemOnly(k.publicKeyPem);
    if (check.ok) byId.set(k.keyId, { ...k, publicKeyPem: check.pem });
  }
  const raw =
    envJson !== undefined
      ? envJson
      : typeof process !== 'undefined' && process.env
        ? process.env.EXPO_PUBLIC_R1PT_TRUSTED_KEYS_JSON ?? ''
        : '';
  if (!raw.trim()) return [...byId.values()];
  try {
    const parsed = JSON.parse(raw) as unknown;
    const list: unknown[] = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { keys?: unknown[] }).keys)
        ? (parsed as { keys: unknown[] }).keys
        : [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.keyId !== 'string' || typeof rec.label !== 'string' || typeof rec.publicKeyPem !== 'string') {
        continue;
      }
      if (rec.algorithm && rec.algorithm !== 'Ed25519') continue;
      const check = assertMobilePublicKeyPemOnly(rec.publicKeyPem);
      if (!check.ok) continue;
      byId.set(rec.keyId, {
        keyId: rec.keyId,
        label: rec.label,
        publicKeyPem: check.pem,
        trustLevel:
          rec.trustLevel === 'official-r1' || rec.trustLevel === 'institution' || rec.trustLevel === 'user-pinned'
            ? rec.trustLevel
            : 'official-r1',
        status: rec.status === 'revoked' || rec.status === 'expired' ? rec.status : 'active',
        ...(typeof rec.notBefore === 'string' ? { notBefore: rec.notBefore } : {}),
        ...(typeof rec.notAfter === 'string' ? { notAfter: rec.notAfter } : {}),
      });
    }
  } catch {
    // malformed mobile trust env ignored fail-closed (no untrusted keys added)
  }
  return [...byId.values()];
}

export interface MobileExtractOptions {
  trustedKeys?: readonly MobileTrustKey[];
  limits?: Partial<typeof MOBILE_R1PT_LIMITS>;
}

interface ParsedZipEntryMeta {
  path: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  dataOffset: number;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.byteLength; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.byteLength;
    const hasB2 = i + 2 < bytes.byteLength;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS[(triplet >>> 18) & 0x3f];
    out += B64_CHARS[(triplet >>> 12) & 0x3f];
    out += hasB1 ? B64_CHARS[(triplet >>> 6) & 0x3f] : '=';
    out += hasB2 ? B64_CHARS[triplet & 0x3f] : '=';
  }
  return out;
}

const B64_REV = (() => {
  const table = new Int16Array(256).fill(-1);
  for (let i = 0; i < B64_CHARS.length; i += 1) {
    table[B64_CHARS.charCodeAt(i)] = i;
  }
  return table;
})();

function decodeBase64Url(str: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(str)) return null;
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const out: number[] = [];
  let buf = 0;
  let bits = 0;
  for (let i = 0; i < b64.length; i += 1) {
    const val = B64_REV[b64.charCodeAt(i) & 0xff];
    if (val < 0) return null;
    buf = (buf << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >>> bits) & 0xff);
    }
  }
  return new Uint8Array(out);
}

function canonicalJsonMobile(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Object.is(value, -0) ? '0' : JSON.stringify(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => (v === undefined ? 'null' : canonicalJsonMobile(v))).join(',')}]`;
  }
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    const keys = Object.keys(rec).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const parts: string[] = [];
    for (const k of keys) {
      if (rec[k] === undefined) continue;
      parts.push(`${JSON.stringify(k)}:${canonicalJsonMobile(rec[k])}`);
    }
    return `{${parts.join(',')}}`;
  }
  return 'null';
}

export async function extractAndVerifyR1ptMobile(
  archiveBytes: Uint8Array,
  options: MobileExtractOptions = {},
): Promise<MobileExtractR1ptResult> {
  const limits = { ...MOBILE_R1PT_LIMITS, ...(options.limits ?? {}) };

  if (archiveBytes.byteLength > limits.maxCompressedBytes) {
    return {
      ok: false,
      code: 'archive_too_large',
      error: `Archive (${archiveBytes.byteLength} bytes) exceeds mobile limit (${limits.maxCompressedBytes}).`,
    };
  }
  if (
    archiveBytes.byteLength < 22 ||
    archiveBytes[0] !== 0x50 ||
    archiveBytes[1] !== 0x4b ||
    !((archiveBytes[2] === 0x03 && archiveBytes[3] === 0x04) ||
      (archiveBytes[2] === 0x05 && archiveBytes[3] === 0x06))
  ) {
    return { ok: false, code: 'not_a_zip', error: 'File is not a valid .r1pt ZIP archive.' };
  }

  let eocdOffset = -1;
  const minOff = Math.max(0, archiveBytes.byteLength - 22 - 65_535);
  for (let i = archiveBytes.byteLength - 22; i >= minOff; i -= 1) {
    if (readU32LE(archiveBytes, i) === EOCD_SIG) {
      const commentLen = readU16LE(archiveBytes, i + 20);
      if (i + 22 + commentLen === archiveBytes.byteLength) {
        eocdOffset = i;
        break;
      }
    }
  }
  if (eocdOffset < 0) {
    return { ok: false, code: 'malformed_zip', error: 'Missing ZIP End of Central Directory record.' };
  }

  const totalEntries = readU16LE(archiveBytes, eocdOffset + 10);
  const cdSize = readU32LE(archiveBytes, eocdOffset + 12);
  const cdOffset = readU32LE(archiveBytes, eocdOffset + 16);
  if (totalEntries === 0xffff || cdOffset + cdSize > eocdOffset) {
    return { ok: false, code: 'malformed_zip', error: 'Invalid ZIP central directory bounds.' };
  }

  const entriesMap = new Map<string, ParsedZipEntryMeta>();
  const seenLower = new Set<string>();
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > cdOffset + cdSize || readU32LE(archiveBytes, cursor) !== CDH_SIG) {
      return { ok: false, code: 'malformed_zip', error: `Invalid Central Directory entry #${i}.` };
    }
    const flags = readU16LE(archiveBytes, cursor + 8);
    if ((flags & 0x0001) !== 0) {
      return { ok: false, code: 'encrypted_entry', error: 'Encrypted ZIP entries are forbidden.' };
    }
    const method = readU16LE(archiveBytes, cursor + 10);
    if (method !== 0 && method !== 8) {
      return { ok: false, code: 'malformed_zip', error: `Unsupported ZIP method ${method}.` };
    }
    const compressedSize = readU32LE(archiveBytes, cursor + 20);
    const uncompressedSize = readU32LE(archiveBytes, cursor + 24);
    const nameLen = readU16LE(archiveBytes, cursor + 28);
    const extraLen = readU16LE(archiveBytes, cursor + 30);
    const commentLen = readU16LE(archiveBytes, cursor + 32);
    const externalAttr = readU32LE(archiveBytes, cursor + 38);
    const localOffset = readU32LE(archiveBytes, cursor + 42);
    const nextCursor = cursor + 46 + nameLen + extraLen + commentLen;
    if (nextCursor > cdOffset + cdSize) {
      return { ok: false, code: 'malformed_zip', error: 'Central Directory entry overrun.' };
    }

    const rawName = UTF8_DECODER.decode(archiveBytes.subarray(cursor + 46, cursor + 46 + nameLen));
    const posixMode = (externalAttr >>> 16) & 0xffff;
    if ((posixMode & 0o170000) === 0o120000) {
      return { ok: false, code: 'symlink_forbidden', error: `Symlink entry forbidden: "${rawName}".` };
    }
    if (localOffset + 30 > cdOffset || readU32LE(archiveBytes, localOffset) !== LFH_SIG) {
      return { ok: false, code: 'malformed_zip', error: `Invalid Local File Header for "${rawName}".` };
    }
    const lfhNameLen = readU16LE(archiveBytes, localOffset + 26);
    const lfhExtraLen = readU16LE(archiveBytes, localOffset + 28);
    const dataOffset = localOffset + 30 + lfhNameLen + lfhExtraLen;
    if (dataOffset + compressedSize > cdOffset) {
      return { ok: false, code: 'malformed_zip', error: `Payload overrun for "${rawName}".` };
    }

    if (rawName.endsWith('/')) {
      if (!validateSafeEntryPath(rawName, true)) {
        return { ok: false, code: 'zip_slip', error: `Unsafe directory path: "${rawName}".` };
      }
      cursor = nextCursor;
      continue;
    }

    if (!validateSafeEntryPath(rawName, false)) {
      return { ok: false, code: 'zip_slip', error: `Zip-Slip unsafe path rejected: "${rawName}".` };
    }
    if (entriesMap.has(rawName)) {
      return { ok: false, code: 'duplicate_entry', error: `Duplicate archive entry "${rawName}".` };
    }
    const lower = rawName.toLowerCase();
    if (seenLower.has(lower)) {
      return { ok: false, code: 'case_collision', error: `Case-collision entry "${rawName}".` };
    }
    seenLower.add(lower);

    if (entriesMap.size + 1 > limits.maxEntryCount) {
      return { ok: false, code: 'too_many_entries', error: 'Archive entry limit exceeded.' };
    }
    if (
      uncompressedSize > 16 * 1024 &&
      compressedSize > 0 &&
      uncompressedSize / compressedSize > limits.maxCompressionRatio
    ) {
      return { ok: false, code: 'zip_bomb', error: `Entry "${rawName}" exceeds compression ratio limit.` };
    }

    entriesMap.set(rawName, { path: rawName, method, compressedSize, uncompressedSize, dataOffset });
    cursor = nextCursor;
  }

  let totalDecompressed = 0;
  const readEntry = (meta: ParsedZipEntryMeta, maxEntry: number): { ok: true; bytes: Uint8Array } | { ok: false; code: string; error: string } => {
    const cap = Math.min(maxEntry, limits.maxUncompressedBytes - totalDecompressed);
    const slice = archiveBytes.subarray(meta.dataOffset, meta.dataOffset + meta.compressedSize);
    let resultBytes: Uint8Array;
    if (meta.method === 0) {
      if (slice.byteLength > cap) {
        return { ok: false, code: 'zip_bomb', error: `Entry "${meta.path}" exceeds uncompressed limit.` };
      }
      resultBytes = new Uint8Array(slice);
    } else {
      const inf = inflateRawBounded(slice, cap);
      if (!inf.ok) return inf;
      resultBytes = inf.bytes;
    }
    if (
      resultBytes.byteLength > 16 * 1024 &&
      meta.compressedSize > 0 &&
      resultBytes.byteLength / meta.compressedSize > limits.maxCompressionRatio
    ) {
      return { ok: false, code: 'zip_bomb', error: `Entry "${meta.path}" exceeds compression ratio limit.` };
    }
    totalDecompressed += resultBytes.byteLength;
    return { ok: true, bytes: resultBytes };
  };

  const manifestMeta = entriesMap.get('manifest.json');
  if (!manifestMeta) {
    return { ok: false, code: 'missing_manifest', error: 'Missing required manifest.json.' };
  }
  const manifestRes = readEntry(manifestMeta, limits.maxManifestBytes);
  if (!manifestRes.ok) return manifestRes;

  let manifest: MobileR1ptManifest;
  try {
    manifest = JSON.parse(UTF8_DECODER.decode(manifestRes.bytes)) as MobileR1ptManifest;
  } catch {
    return { ok: false, code: 'invalid_manifest', error: 'manifest.json is not valid UTF-8 JSON.' };
  }
  const minMajor =
    typeof manifest.minReaderFormatVersion === 'string'
      ? Number.parseInt(manifest.minReaderFormatVersion.split('.')[0] ?? '', 10)
      : 1;
  if (
    !manifest ||
    typeof manifest.formatVersion !== 'string' ||
    !/^1\.\d+\.\d+/.test(manifest.formatVersion) ||
    (Number.isFinite(minMajor) && minMajor > 1) ||
    !Array.isArray(manifest.files) ||
    !manifest.presentation
  ) {
    return { ok: false, code: 'incompatible_version', error: 'Unsupported or malformed .r1pt manifest.' };
  }
  const manifestSha256 = sha256HexMobile(UTF8_ENCODER.encode(canonicalJsonMobile(manifest)));

  // Check unlisted stray entries
  const declaredSet = new Set(manifest.files.map((f) => f.path));
  for (const pathKey of entriesMap.keys()) {
    if (pathKey === 'manifest.json' || pathKey === 'META-INF/signature.json') continue;
    if (!declaredSet.has(pathKey)) {
      return {
        ok: false,
        code: 'unlisted_archive_entry',
        error: `Unlisted entry "${pathKey}" is not declared in manifest.json.`,
      };
    }
  }

  // Inspect detached signature envelope (never fail purely because offline/unsigned)
  let trustState: MobileExtractedR1ptPackage['trustState'] = 'unsigned-local';
  let authenticity: MobileAuthenticityStatus = {
    status: 'unsigned',
    reason: 'Package has no META-INF/signature.json signature.',
  };
  const sigMeta = entriesMap.get('META-INF/signature.json');
  if (sigMeta) {
    const sigRes = readEntry(sigMeta, limits.maxSignatureBytes);
    if (!sigRes.ok) return sigRes;
    try {
      const sigObj = JSON.parse(UTF8_DECODER.decode(sigRes.bytes)) as Record<string, unknown>;
      const forbidden = EMBEDDED_KEY_FIELDS.find((f) => f in sigObj);
      if (forbidden) {
        trustState = 'untrusted-signature';
        authenticity = {
          status: 'embedded-key-rejected',
          reason: `Signature envelope supplied forbidden "${forbidden}" field.`,
        };
      } else if (
        typeof sigObj.keyId !== 'string' ||
        typeof sigObj.manifestSha256 !== 'string' ||
        typeof sigObj.signature !== 'string'
      ) {
        trustState = 'untrusted-signature';
        authenticity = {
          status: 'malformed-signature',
          reason: 'Malformed META-INF/signature.json fields.',
        };
      } else if (sigObj.manifestSha256 !== manifestSha256) {
        trustState = 'untrusted-signature';
        authenticity = {
          status: 'invalid-signature',
          keyId: sigObj.keyId,
          reason: 'Signature manifestSha256 does not match manifest digest.',
        };
      } else {
        const effectiveKeys = options.trustedKeys ?? resolveMobileProvisionedTrustKeys();
        const keyRec = effectiveKeys.find((k) => k.keyId === sigObj.keyId);
        const rawSig = decodeBase64Url(sigObj.signature);
        if (!keyRec) {
          trustState = 'untrusted-signature';
          authenticity = {
            status: 'signed-unverified-key',
            keyId: sigObj.keyId,
            reason: `Signing key "${sigObj.keyId}" is not in the mobile trust store.`,
          };
        } else if (!assertMobilePublicKeyPemOnly(keyRec.publicKeyPem).ok) {
          trustState = 'untrusted-signature';
          authenticity = {
            status: 'signed-unverified-key',
            keyId: keyRec.keyId,
            reason: 'Trust store key failed public-key-only validation.',
          };
        } else if (keyRec.status === 'revoked' || keyRec.status === 'expired') {
          trustState = 'untrusted-signature';
          authenticity = {
            status: 'invalid-signature',
            keyId: keyRec.keyId,
            reason: `Publisher key "${keyRec.keyId}" is marked ${keyRec.status}.`,
          };
        } else if (!rawSig || rawSig.byteLength !== 64) {
          trustState = 'untrusted-signature';
          authenticity = {
            status: 'invalid-signature',
            keyId: sigObj.keyId,
            reason: 'Invalid Ed25519 signature length.',
          };
        } else if (globalThis.crypto?.subtle) {
          try {
            const b64Pem = keyRec.publicKeyPem
              .replace(/-----BEGIN PUBLIC KEY-----/g, '')
              .replace(/-----END PUBLIC KEY-----/g, '')
              .replace(/\s+/g, '');
            const spkiRaw = decodeBase64Url(b64Pem.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
            if (spkiRaw) {
              const spkiBuf = new Uint8Array(spkiRaw).buffer;
              const cryptoKey = await globalThis.crypto.subtle.importKey(
                'spki',
                spkiBuf,
                { name: 'Ed25519' },
                false,
                ['verify'],
              );
              const canonicalBytes = UTF8_ENCODER.encode(canonicalJsonMobile(manifest));
              const prefix = UTF8_ENCODER.encode(R1PT_SIGNATURE_DOMAIN_PREFIX);
              const msg = new Uint8Array(prefix.byteLength + canonicalBytes.byteLength);
              msg.set(prefix, 0);
              msg.set(canonicalBytes, prefix.byteLength);
              const ok = await globalThis.crypto.subtle.verify(
                'Ed25519',
                cryptoKey,
                new Uint8Array(rawSig).buffer,
                msg.buffer,
              );
              if (ok) {
                trustState = 'verified-trusted';
                authenticity = { status: 'verified-publisher', keyId: keyRec.keyId, label: keyRec.label };
              } else {
                trustState = 'untrusted-signature';
                authenticity = {
                  status: 'invalid-signature',
                  keyId: keyRec.keyId,
                  reason: 'Cryptographic Ed25519 verification failed.',
                };
              }
            }
          } catch {
            trustState = 'untrusted-signature';
            authenticity = {
              status: 'signed-unverified-key',
              keyId: keyRec.keyId,
              reason: 'WebCrypto Ed25519 verification unavailable on this JS engine.',
            };
          }
        } else {
          trustState = 'untrusted-signature';
          authenticity = {
            status: 'signed-unverified-key',
            keyId: keyRec.keyId,
            reason: 'SubtleCrypto unavailable for offline signature verification.',
          };
        }
      }
    } catch {
      trustState = 'untrusted-signature';
      authenticity = { status: 'malformed-signature', reason: 'Signature JSON parse error.' };
    }
  }

  // Extract & SHA-256 verify all manifest files
  const extractedFiles = new Map<string, Uint8Array>();
  for (const decl of manifest.files) {
    const meta = entriesMap.get(decl.path);
    if (!meta) {
      return { ok: false, code: 'missing_manifest_file', error: `Missing declared file "${decl.path}".` };
    }
    const maxEntry =
      decl.path === 'presentation.json'
        ? Math.min(limits.maxPresentationJsonBytes, limits.maxSingleEntryBytes)
        : limits.maxSingleEntryBytes;
    const readRes = readEntry(meta, maxEntry);
    if (!readRes.ok) return readRes;

    if (readRes.bytes.byteLength !== decl.byteLength) {
      return { ok: false, code: 'size_mismatch', error: `Byte length mismatch for "${decl.path}".` };
    }
    const actualSha = sha256HexMobile(readRes.bytes);
    if (actualSha !== decl.sha256) {
      return { ok: false, code: 'hash_mismatch', error: `SHA-256 mismatch for "${decl.path}".` };
    }
    if (hasExecutableMagic(readRes.bytes)) {
      return { ok: false, code: 'unsafe_payload', error: `Executable binary rejected: "${decl.path}".` };
    }
    extractedFiles.set(decl.path, readRes.bytes);
  }

  const mimeBytes = extractedFiles.get('mimetype');
  if (mimeBytes && UTF8_DECODER.decode(mimeBytes).trim() !== R1PT_MIME_TYPE) {
    return { ok: false, code: 'invalid_mimetype', error: 'Invalid .r1pt mimetype entry.' };
  }

  const irBytes = extractedFiles.get('presentation.json');
  if (!irBytes) {
    return { ok: false, code: 'invalid_ir', error: 'Missing presentation.json.' };
  }
  let presentation: MobileExtractedR1ptPackage['presentation'];
  try {
    presentation = JSON.parse(UTF8_DECODER.decode(irBytes)) as MobileExtractedR1ptPackage['presentation'];
  } catch {
    return { ok: false, code: 'invalid_ir', error: 'presentation.json is not valid JSON.' };
  }
  if (!presentation || !Array.isArray(presentation.slides) || presentation.slides.length === 0) {
    return { ok: false, code: 'invalid_ir', error: 'Presentation has no slides.' };
  }

  const themeCssBytes = extractedFiles.get('theme/theme.css');
  const themeCss = themeCssBytes ? UTF8_DECODER.decode(themeCssBytes) : '';
  if (/(?:@import\b|\bhttps?:\/\/)/i.test(themeCss)) {
    return { ok: false, code: 'unsafe_payload', error: 'Remote URL/@import detected in theme CSS.' };
  }

  // Hydrate embedded binary assets & fonts strictly from verified extractedFiles
  const assetDataUrls = new Map<string, string>();
  const fontDataUrls: Array<{ family: string; weight: string; style: string; unicodeRange?: string; dataUrl: string }> = [];
  const assetRecords = presentation.assets?.assets ?? {};

  for (const rec of Object.values(assetRecords)) {
    const bytes = extractedFiles.get(rec.packagePath);
    if (!bytes) {
      return { ok: false, code: 'missing_manifest_file', error: `Missing referenced asset "${rec.packagePath}".` };
    }
    if (sha256HexMobile(bytes) !== rec.sha256) {
      return { ok: false, code: 'hash_mismatch', error: `Asset digest mismatch "${rec.packagePath}".` };
    }
    const b64 = bytesToBase64(bytes);
    const dataUrl = `data:${rec.mimeType};base64,${b64}`;
    assetDataUrls.set(rec.assetId, dataUrl);
  }

  const ARABIC_UR =
    'U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF, U+200C-200E, U+2010-2011, U+204F, U+2E41';
  const LATIN_UR =
    'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';

  const fontAssets = presentation.theme?.inlineSpec?.typography?.fontAssets ?? [];
  for (const fa of fontAssets) {
    if (!fa.assetId) continue;
    const url = assetDataUrls.get(fa.assetId);
    if (!url) continue;
    const rec = assetRecords[fa.assetId];
    const hint = `${rec?.originalFilename ?? ''} ${rec?.packagePath ?? ''}`.toLowerCase();
    const unicodeRange = hint.includes('-arabic-') ? ARABIC_UR : hint.includes('-latin-') ? LATIN_UR : undefined;
    fontDataUrls.push({
      family: fa.family,
      weight: String(fa.weight ?? 400),
      style: fa.style || 'normal',
      ...(unicodeRange ? { unicodeRange } : {}),
      dataUrl: url,
    });
  }

  return {
    ok: true,
    trustState,
    authenticity,
    manifestSha256,
    filesVerified: manifest.files.length,
    manifest,
    presentation,
    themeCss,
    fontDataUrls,
    assetDataUrls,
    extractedFiles,
  };
}

// ─── Android Offline WebView HTML Document Builder ────────────────────────────

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function escapeHtmlText(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export function buildAndroidOfflineR1ptHtml(
  pkg: MobileExtractedR1ptPackage,
  options: { initialReducedMotion?: boolean } = {},
): string {
  const stageW = pkg.presentation.stage?.width || pkg.manifest.presentation.stage?.width || 1280;
  const stageH = pkg.presentation.stage?.height || pkg.manifest.presentation.stage?.height || 720;

  const fontFaceCss = pkg.fontDataUrls
    .map(
      (f) => `@font-face {
  font-family: "${f.family.replace(/"/g, '')}";
  src: url("${f.dataUrl}") format("woff2");
  font-weight: ${f.weight};
  font-style: ${f.style};${f.unicodeRange ? `\n  unicode-range: ${f.unicodeRange};` : ''}
  font-display: swap;
}`,
    )
    .join('\n');

  const slidesPayload = pkg.presentation.slides
    .filter((s) => !s.hidden)
    .map((s) => {
      const bgRef = s.backgroundAssetRef?.assetId ? pkg.assetDataUrls.get(s.backgroundAssetRef.assetId) : undefined;
      const slideJsonStr = JSON.stringify(s);
      const slideHasArabic = ARABIC_CHAR_RE.test(slideJsonStr);
      const rawSceneHtml = s.scene?.source?.html || '';
      const rawSceneCss = s.scene?.source?.css || '';
      const safeSceneHtml = rawSceneHtml
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/javascript:/gi, '')
        .replace(/https?:\/\/[^\s"'<>)]+/gi, '');
      const safeSceneCss = rawSceneCss.replace(/@import[^;]*;/gi, '').replace(/https?:\/\/[^\s"'<>)]+/gi, '');
      return {
        id: s.id,
        transition: s.transition || 'fade',
        rtl: slideHasArabic,
        bgFill: s.background?.fill || pkg.presentation.theme?.inlineSpec?.colors?.bg || '#111614',
        bgDataUrl: bgRef || null,
        sceneHtml: safeSceneHtml || null,
        sceneCss: safeSceneCss || null,
        fragments: s.animation?.fragments ?? [],
        elements: (s.elements || [])
          .filter((e) => !e.hidden)
          .map((el) => {
            const refId = el.assetRef?.assetId || el.imageSlot?.assetId;
            const imgDataUrl = refId ? pkg.assetDataUrls.get(refId) ?? null : null;
            return {
              id: el.id,
              kind: el.kind,
              x: el.x,
              y: el.y,
              w: el.w,
              h: el.h,
              rotation: el.rotation ?? 0,
              fill: el.appearance?.fill ?? null,
              stroke: el.appearance?.stroke ?? null,
              strokeWidth: el.appearance?.strokeWidth ?? 0,
              radius: el.appearance?.radius ?? 0,
              opacity: el.appearance?.opacity ?? 1,
              imgDataUrl,
              text: el.text ?? null,
            };
          }),
      };
    });

  const deckHasArabic = slidesPayload.some((s) => s.rtl) || ARABIC_CHAR_RE.test(pkg.presentation.title || '');
  const csp =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

  return `<!doctype html>
<html dir="${deckHasArabic ? 'rtl' : 'ltr'}" lang="${deckHasArabic ? 'ar' : 'en'}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
<title>${escapeHtmlText(pkg.presentation.title || 'R1 Presentation')}</title>
<style>
${fontFaceCss}
${pkg.themeCss}
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #0d1210;
  color: #f5f2eb;
  font-family: ${deckHasArabic ? '"IBM Plex Sans Arabic", "Inter", system-ui, sans-serif' : '"Inter", "IBM Plex Sans Arabic", system-ui, sans-serif'};
}
#r1-stage-viewport {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
#r1-slide-stage {
  position: relative;
  width: ${stageW}px;
  height: ${stageH}px;
  transform-origin: center center;
  overflow: hidden;
  flex-shrink: 0;
}
.r1-el {
  position: absolute;
  box-sizing: border-box;
  unicode-bidi: plaintext;
}
[data-r1-frag-visible="false"] {
  opacity: 0 !important;
  visibility: hidden !important;
}
</style>
</head>
<body>
<div id="r1-stage-viewport" data-stage-width="${stageW}" data-stage-height="${stageH}">
  <div id="r1-slide-stage" data-rtl="${deckHasArabic ? 'true' : 'false'}"></div>
</div>
<script>
(function() {
  var DECK = ${safeJsonForScript({ stageW, stageH, slides: slidesPayload })};
  var state = {
    slideIndex: 0,
    fragmentStep: 0,
    playing: false,
    rate: 1,
    reducedMotion: ${options.initialReducedMotion ? 'true' : 'false'},
    slideTimeMs: 0
  };
  var stageEl = document.getElementById('r1-slide-stage');
  var timerId = null;

  function fitStage() {
    var vw = window.innerWidth || document.documentElement.clientWidth || ${stageW};
    var vh = window.innerHeight || document.documentElement.clientHeight || ${stageH};
    var s = Math.min(vw / DECK.stageW, vh / DECK.stageH);
    if (s > 0 && isFinite(s)) {
      stageEl.style.transform = 'scale(' + s + ')';
    }
  }

  function emitState() {
    if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
      try {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'player:state',
          slideIndex: state.slideIndex,
          slideCount: DECK.slides.length,
          fragmentStep: state.fragmentStep,
          playing: state.playing,
          rate: state.rate,
          reducedMotion: state.reducedMotion
        }));
      } catch (e) {}
    }
  }

  function hiddenSetForStep(slide, step) {
    var hidden = Object.create(null);
    var frags = slide.fragments || [];
    for (var i = 0; i < frags.length; i += 1) {
      if ((i + 1) > step) {
        var ids = frags[i].targetElementIds || [];
        for (var j = 0; j < ids.length; j += 1) hidden[ids[j]] = true;
      }
    }
    return hidden;
  }

  function renderCurrentSlide(animateTransition) {
    var slide = DECK.slides[state.slideIndex] || DECK.slides[0];
    if (!slide) return;
    stageEl.setAttribute('dir', slide.rtl ? 'rtl' : 'ltr');
    stageEl.setAttribute('data-rtl', slide.rtl ? 'true' : 'false');
    stageEl.style.background = slide.bgDataUrl
      ? 'url("' + slide.bgDataUrl + '") center / cover no-repeat, ' + slide.bgFill
      : slide.bgFill;

    var hiddenMap = hiddenSetForStep(slide, state.fragmentStep);
    stageEl.innerHTML = '';
    if (slide.sceneCss) {
      var sceneStyle = document.createElement('style');
      sceneStyle.textContent = slide.sceneCss;
      stageEl.appendChild(sceneStyle);
    }
    if (slide.sceneHtml) {
      var sceneWrap = document.createElement('div');
      sceneWrap.setAttribute('data-r1-mobile-scene', 'true');
      sceneWrap.style.position = 'absolute';
      sceneWrap.style.inset = '0';
      sceneWrap.style.pointerEvents = 'none';
      sceneWrap.innerHTML = slide.sceneHtml;
      stageEl.appendChild(sceneWrap);
    }
    for (var i = 0; i < slide.elements.length; i += 1) {
      var el = slide.elements[i];
      var node = document.createElement('div');
      node.className = 'r1-el';
      node.setAttribute('data-el-id', el.id);
      node.setAttribute('data-r1-frag-visible', hiddenMap[el.id] ? 'false' : 'true');
      node.style.left = el.x + 'px';
      node.style.top = el.y + 'px';
      node.style.width = el.w + 'px';
      node.style.height = el.h + 'px';
      node.style.opacity = String(el.opacity);
      if (el.rotation) node.style.transform = 'rotate(' + el.rotation + 'deg)';
      if (el.fill) node.style.background = el.fill;
      if (el.stroke && el.strokeWidth > 0) node.style.border = el.strokeWidth + 'px solid ' + el.stroke;
      if (el.radius) node.style.borderRadius = el.radius + 'px';

      if (el.imgDataUrl) {
        var img = document.createElement('img');
        img.src = el.imgDataUrl;
        img.alt = '';
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.objectFit = 'cover';
        node.appendChild(img);
      } else if (el.text && Array.isArray(el.text.paragraphs)) {
        var textWrap = document.createElement('div');
        textWrap.setAttribute('dir', 'auto');
        textWrap.style.textAlign = el.text.alignment || 'start';
        textWrap.style.lineHeight = String(el.text.lineHeight || 1.35);
        for (var p = 0; p < el.text.paragraphs.length; p += 1) {
          var pEl = document.createElement('div');
          var runs = (el.text.paragraphs[p] && el.text.paragraphs[p].runs) || [];
          for (var r = 0; r < runs.length; r += 1) {
            var run = runs[r];
            var span = document.createElement('span');
            span.textContent = run.text || '';
            if (run.fontFamily) span.style.fontFamily = run.fontFamily;
            if (run.fontSize) span.style.fontSize = run.fontSize + 'px';
            if (run.weight === 'bold') span.style.fontWeight = '700';
            if (run.italic) span.style.fontStyle = 'italic';
            if (run.color) span.style.color = run.color;
            pEl.appendChild(span);
          }
          textWrap.appendChild(pEl);
        }
        node.appendChild(textWrap);
      }
      stageEl.appendChild(node);
    }

    if (animateTransition && !state.reducedMotion && typeof stageEl.animate === 'function') {
      try {
        stageEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280 / Math.max(0.25, state.rate), easing: 'ease-out' });
      } catch (e) {}
    }
    emitState();
  }

  function applyFragments() {
    var slide = DECK.slides[state.slideIndex] || DECK.slides[0];
    if (!slide) return;
    var hiddenMap = hiddenSetForStep(slide, state.fragmentStep);
    var els = stageEl.querySelectorAll('[data-el-id]');
    for (var i = 0; i < els.length; i += 1) {
      var id = els[i].getAttribute('data-el-id');
      els[i].setAttribute('data-r1-frag-visible', hiddenMap[id] ? 'false' : 'true');
    }
    emitState();
  }

  function pauseInternal() {
    state.playing = false;
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    emitState();
  }

  window.__r1Player = {
    goToSlide: function(idx) {
      var clamped = Math.max(0, Math.min(DECK.slides.length - 1, Math.floor(idx || 0)));
      var changed = clamped !== state.slideIndex;
      state.slideIndex = clamped;
      state.fragmentStep = 0;
      renderCurrentSlide(changed);
    },
    nextSlide: function() { this.goToSlide(state.slideIndex + 1); },
    prevSlide: function() { this.goToSlide(state.slideIndex - 1); },
    nextFragment: function() {
      var slide = DECK.slides[state.slideIndex];
      var maxStep = (slide && slide.fragments ? slide.fragments.length : 0);
      if (state.fragmentStep < maxStep) {
        state.fragmentStep += 1;
        applyFragments();
      } else if (state.slideIndex < DECK.slides.length - 1) {
        this.goToSlide(state.slideIndex + 1);
      }
    },
    prevFragment: function() {
      if (state.fragmentStep > 0) {
        state.fragmentStep -= 1;
        applyFragments();
      } else if (state.slideIndex > 0) {
        this.goToSlide(state.slideIndex - 1);
      }
    },
    seek: function(slideIdx, fragStep) {
      var clampedSlide = Math.max(0, Math.min(DECK.slides.length - 1, Math.floor(slideIdx || 0)));
      state.slideIndex = clampedSlide;
      state.fragmentStep = Math.max(0, Math.floor(fragStep || 0));
      renderCurrentSlide(false);
    },
    play: function() {
      if (state.playing) return;
      state.playing = true;
      timerId = setInterval(function() {
        var slide = DECK.slides[state.slideIndex];
        var maxStep = (slide && slide.fragments ? slide.fragments.length : 0);
        if (state.fragmentStep < maxStep || state.slideIndex < DECK.slides.length - 1) {
          window.__r1Player.nextFragment();
        } else {
          pauseInternal();
        }
      }, Math.round(2500 / Math.max(0.25, state.rate)));
      emitState();
    },
    pause: pauseInternal,
    setRate: function(rate) {
      var n = Number(rate);
      if (isFinite(n) && n >= 0.25 && n <= 4) {
        state.rate = n;
        if (state.playing) {
          pauseInternal();
          window.__r1Player.play();
        } else {
          emitState();
        }
      }
    },
    setReducedMotion: function(rm) {
      state.reducedMotion = !!rm;
      emitState();
    },
    getState: function() { return Object.assign({}, state, { slideCount: DECK.slides.length }); }
  };

  window.addEventListener('resize', fitStage);
  fitStage();
  renderCurrentSlide(false);
})();
</script>
</body>
</html>`;
}
