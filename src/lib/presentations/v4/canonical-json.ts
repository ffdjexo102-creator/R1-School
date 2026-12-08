// ─── R1 Presentation Studio 4.0: Deterministic Canonical JSON & Hashing ──────
// Guarantees byte-identical UTF-8 JSON across runtimes (Node, Chromium,
// Electron renderer, React Native Hermes) for manifest hashing and Ed25519
// signature generation/verification (RFC 8785 key ordering).

export const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

const UTF8_ENCODER = new TextEncoder();

// ─── Pure-TS FIPS 180-4 SHA-256 (Zero node:crypto Dependency) ─────────────────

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

/**
 * Pure-TS FIPS 180-4 SHA-256 returning 64 lowercase hex chars.
 * Produces byte-identical digests to `node:crypto` `createHash('sha256')`
 * without requiring Node built-ins in browser/mobile bundles.
 */
export function sha256Hex(bytes: Uint8Array): string {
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

  const digestWords = [h0, h1, h2, h3, h4, h5, h6, h7];
  return digestWords.map((word) => word.toString(16).padStart(8, '0')).join('');
}

function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function serializeCanonical(value: unknown, ancestors: WeakSet<object>): string {
  if (value === null) return 'null';

  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number': {
      if (!Number.isFinite(value)) {
        throw new Error(`Canonical JSON cannot encode non-finite number: ${String(value)}`);
      }
      return Object.is(value, -0) ? '0' : JSON.stringify(value);
    }
    case 'string':
      return JSON.stringify(value);
    case 'undefined':
    case 'bigint':
    case 'function':
    case 'symbol':
      throw new Error(`Canonical JSON cannot encode value of type ${typeof value}`);
    case 'object': {
      const obj = value as object;
      if (ancestors.has(obj)) {
        throw new Error('Canonical JSON cannot encode circular references');
      }
      ancestors.add(obj);
      try {
        if (Array.isArray(obj)) {
          const items = obj.map((item) =>
            item === undefined ? 'null' : serializeCanonical(item, ancestors),
          );
          return `[${items.join(',')}]`;
        }
        const record = obj as Record<string, unknown>;
        const keys = Object.keys(record).sort(compareCodeUnits);
        const parts: string[] = [];
        for (const key of keys) {
          const prop = record[key];
          if (prop === undefined) continue;
          parts.push(`${JSON.stringify(key)}:${serializeCanonical(prop, ancestors)}`);
        }
        return `{${parts.join(',')}}`;
      } finally {
        ancestors.delete(obj);
      }
    }
    default:
      throw new Error(`Canonical JSON cannot encode value of type ${typeof value}`);
  }
}

/**
 * Produce deterministic minified UTF-8 JSON with recursively sorted object keys
 * (omitting undefined object properties, rejecting non-finite numbers and cycles).
 */
export function canonicalizeJson(value: unknown): string {
  if (value === undefined) {
    throw new Error('Canonical JSON root value cannot be undefined');
  }
  return serializeCanonical(value, new WeakSet<object>());
}

/** Encode canonical JSON into a deterministic UTF-8 byte sequence. */
export function canonicalizeJsonBytes(value: unknown): Uint8Array {
  return UTF8_ENCODER.encode(canonicalizeJson(value));
}

/** Compute SHA-256 hex digest of a canonically encoded JSON value. */
export function sha256CanonicalJson(value: unknown): string {
  return sha256Hex(canonicalizeJsonBytes(value));
}
