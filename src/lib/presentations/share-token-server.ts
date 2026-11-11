// R1 Presentation Studio: public share token cryptography (SERVER ONLY)
// ---------------------------------------------------------------------------
// The public secret of a shared presentation is a capability: whoever holds it
// may read the deck. This module is the ONLY place a secret is minted,
// hashed or recovered, and it is server-only by construction (it imports
// node:crypto and refuses to run in a browser).
//
//   mint     -> 32 random bytes, base64url, 256 bits of entropy
//   hash     -> HMAC-SHA256(secret, token) - the lookup key stored in the DB
//   encrypt  -> AES-256-GCM(token) - lets the OWNER read the link back
//
// The plaintext token never reaches the database and never reaches an
// anonymous visitor. Only the owner-scoped API returns it, and only to the
// owner.

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';

if (typeof window !== 'undefined') {
  throw new Error('share-token-server is server-only: it must never be bundled into the browser.');
}

/** 32 random bytes = 256 bits of entropy. */
export const SHARE_TOKEN_BYTES = 32;

/** Minimum accepted length of a token coming from a URL (defensive). */
export const MIN_SHARE_TOKEN_LENGTH = 16;
/** Maximum accepted length of a token coming from a URL (defensive). */
export const MAX_SHARE_TOKEN_LENGTH = 128;

/**
 * The server-side key. `PRESENTATION_SHARE_SECRET` is preferred; the
 * service-role key is the documented fallback (it is server-only by
 * definition and already required for the public read path to work at all).
 * The literal fallback exists only so a local dev box without secrets still
 * runs - it is NOT a production secret and is logged as a warning.
 *
 * STABILITY: the SAME key derives both the lookup hash and the encryption
 * key. Rotating it therefore invalidates every live share link (the lookup
 * hash no longer matches) and makes the stored ciphertext unreadable. Set
 * `PRESENTATION_SHARE_SECRET` once and keep it for the lifetime of the
 * deployment.
 */
function secretMaterial(): string {
  const explicit = process.env.PRESENTATION_SHARE_SECRET;
  if (explicit && explicit.trim().length >= 16) return explicit.trim();
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceRole && serviceRole.trim().length >= 16) return serviceRole.trim();
  return 'r1-university-presentation-share-local-development-key';
}

/** 32-byte key derived from the secret material. */
function key(): Buffer {
  return createHash('sha256').update(secretMaterial(), 'utf8').digest();
}

/** True when the deployment is running without a real server secret. */
export function isUsingDevelopmentShareKey(): boolean {
  const explicit = process.env.PRESENTATION_SHARE_SECRET;
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return !(
    (explicit && explicit.trim().length >= 16) ||
    (serviceRole && serviceRole.trim().length >= 16)
  );
}

/** Mint a fresh, cryptographically secure public secret. */
export function newPublicToken(): string {
  return randomBytes(SHARE_TOKEN_BYTES).toString('base64url');
}

/** True when a string has the shape of a public secret we minted. */
export function isPublicTokenShape(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= MIN_SHARE_TOKEN_LENGTH &&
    value.length <= MAX_SHARE_TOKEN_LENGTH &&
    /^[A-Za-z0-9_-]+$/.test(value)
  );
}

/**
 * The lookup key for a public secret. HMAC (not a bare hash) so a leaked
 * database dump cannot be brute-forced offline without the server key.
 */
export function hashPublicToken(token: string): string {
  return createHmac('sha256', key()).update(token, 'utf8').digest('hex');
}

/**
 * Encrypt a public secret so the owner can read the published link back
 * without the plaintext being stored. Format: `v1.<iv>.<tag>.<ciphertext>`
 * (all base64url).
 */
export function encryptPublicToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

/** Recover a public secret from its ciphertext. Null when it cannot be read. */
export function decryptPublicToken(cipher: string): string | null {
  try {
    const parts = String(cipher ?? '').split('.');
    if (parts.length !== 4 || parts[0] !== 'v1') return null;
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = createDecipheriv('aes-256-gcm', key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
