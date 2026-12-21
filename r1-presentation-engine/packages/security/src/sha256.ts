import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Computes a lowercase hex SHA-256 digest for the given bytes.
 */
export function computeSha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Constant-time SHA-256 verification against a 64-char lowercase hex digest.
 */
export function verifySha256Hex(bytes: Uint8Array, expectedHex: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(expectedHex)) return false;
  const actualHex = computeSha256Hex(bytes);
  const a = Buffer.from(actualHex, 'utf8');
  const b = Buffer.from(expectedHex, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
