// ─── Trusted asset verification boundary — server-only ─────────────────────
//
// Plan v2.3 / M2.1 makes `asset_register` and `asset_confirm` service-role
// only: a browser may never choose a storage namespace, declare a content
// hash, or self-certify integrity. This module is the trusted-server half of
// that contract. It:
//
//   1. derives an owner-scoped, content-addressed object key (u/<owner>/…),
//   2. computes SHA-256 from the actual bytes with node:crypto,
//   3. re-downloads the stored object and re-hashes it (a HEAD request proves
//      existence and metadata only — never content integrity),
//   4. registers and confirms through the service-role RPCs exclusively.
//
// The Supabase service-role key is read only inside
// src/lib/supabase/server.ts. Nothing in this file is safe to import from a
// client component or a browser bundle.

import { createHash } from 'node:crypto';
import { normalizeImageMime } from '@/lib/files/image-magic';

/** Private bucket for presentation assets (provisioned by storage policy). */
export const ASSET_BUCKET = 'assets';

/** Hard per-object cap. Mirrors the route-level multipart guard. */
export const ASSET_MAX_BYTES = 25 * 1024 * 1024;

/** Content types the trusted pipeline is willing to attest. */
export const ASSET_ALLOWED_MIME: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_RE = /^[0-9a-f]{64}$/;

const MIME_EXTENSION: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
};

export type AssetTrustErrorCode =
  | 'invalid_owner'
  | 'invalid_hash'
  | 'invalid_mime'
  | 'invalid_size'
  | 'path_not_owned'
  | 'not_found'
  | 'too_large'
  | 'hash_mismatch'
  | 'size_mismatch'
  | 'storage_unavailable'
  | 'registration_failed'
  | 'not_ready';

export class AssetTrustError extends Error {
  readonly code: AssetTrustErrorCode;
  readonly retryable: boolean;

  constructor(code: AssetTrustErrorCode, message: string, retryable = false) {
    super(message);
    this.name = 'AssetTrustError';
    this.code = code;
    this.retryable = retryable;
  }
}

// ── Pure helpers ───────────────────────────────────────────────────────────

/** SHA-256 as 64 lowercase hex characters. */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function assertOwnerId(ownerId: string): string {
  if (typeof ownerId !== 'string' || !UUID_RE.test(ownerId)) {
    throw new AssetTrustError('invalid_owner', 'Owner id must be a UUID.');
  }
  return ownerId.toLowerCase();
}

export function normalizeContentHash(hash: string): string {
  const normalized = typeof hash === 'string' ? hash.trim().toLowerCase() : '';
  if (!SHA256_RE.test(normalized)) {
    throw new AssetTrustError('invalid_hash', 'Content hash must be a SHA-256 hex digest.');
  }
  return normalized;
}

export function assertAllowedMime(mimeType: string): string {
  if (typeof mimeType !== 'string') {
    throw new AssetTrustError('invalid_mime', 'Unsupported asset type: unknown.');
  }
  const canonical = normalizeImageMime(mimeType);
  if (!ASSET_ALLOWED_MIME.has(canonical)) {
    throw new AssetTrustError('invalid_mime', `Unsupported asset type: ${mimeType || 'unknown'}.`);
  }
  return canonical;
}

function assertByteSize(byteSize: number, maxBytes: number): number {
  if (!Number.isInteger(byteSize) || byteSize <= 0) {
    throw new AssetTrustError('invalid_size', 'Asset must contain at least one byte.');
  }
  if (byteSize > maxBytes) {
    throw new AssetTrustError('too_large', `Asset exceeds the ${maxBytes}-byte limit.`);
  }
  return byteSize;
}

/**
 * Owner-scoped, content-addressed key: `u/<owner-uuid>/<sha256>.<ext>`.
 *
 * The key contains no client-supplied filename, so path traversal, unicode
 * tricks, and cross-user squatting are structurally impossible — the only
 * variable segments are the server-derived owner id and content hash.
 */
export function assetObjectKey(ownerId: string, contentHash: string, mimeType: string): string {
  const owner = assertOwnerId(ownerId);
  const hash = normalizeContentHash(contentHash);
  const mime = assertAllowedMime(mimeType);
  return `u/${owner}/${hash}${MIME_EXTENSION[mime]}`;
}

/** True only when the key sits directly under the owner's namespace. */
export function isOwnerScopedKey(key: string, ownerId: string): boolean {
  if (typeof key !== 'string' || typeof ownerId !== 'string' || !UUID_RE.test(ownerId)) return false;
  const prefix = `u/${ownerId.toLowerCase()}/`;
  if (!key.startsWith(prefix)) return false;
  const rest = key.slice(prefix.length);
  return rest.length > 0 && !rest.startsWith('/') && !rest.includes('..') && rest.length <= 512 - prefix.length;
}

export interface PreparedAsset {
  contentHash: string;
  key: string;
  byteSize: number;
  mimeType: string;
}

/** Hash the uploaded bytes and derive the exact key they will be stored at. */
export function prepareAsset(
  ownerId: string,
  bytes: Uint8Array,
  mimeType: string,
  maxBytes: number = ASSET_MAX_BYTES
): PreparedAsset {
  const mime = assertAllowedMime(mimeType);
  const byteSize = assertByteSize(bytes.byteLength, maxBytes);
  const contentHash = sha256Hex(bytes);
  return {
    contentHash,
    key: assetObjectKey(ownerId, contentHash, mime),
    byteSize,
    mimeType: mime,
  };
}

// ── Storage / RPC adapters (structural, so tests need no Supabase) ─────────

export interface DownloadedBlob {
  arrayBuffer(): Promise<ArrayBuffer>;
  type?: string;
  size?: number;
}

export interface AssetStorage {
  download(key: string): PromiseLike<{
    data: DownloadedBlob | null;
    error: { message?: string } | null;
  }>;
}

export interface TrustedAssetClient {
  rpc(
    fn: string,
    args: Record<string, unknown>
  ): PromiseLike<{ data: unknown; error: { message?: string } | null }>;
}

export interface VerifiedObject {
  key: string;
  ownerId: string;
  bytes: number;
  sha256: string;
  mimeType: string | null;
}

/**
 * Prove that the object actually stored at `key` hashes to `expectedSha256`.
 *
 * This is a genuine server-side content check: the bytes are downloaded and
 * re-hashed locally. Size and HTTP metadata are treated as untrusted hints.
 */
export async function verifyStoredAsset(
  storage: AssetStorage,
  params: {
    ownerId: string;
    key: string;
    expectedSha256: string;
    maxBytes?: number;
  }
): Promise<VerifiedObject> {
  const owner = assertOwnerId(params.ownerId);
  const expected = normalizeContentHash(params.expectedSha256);
  const maxBytes = params.maxBytes ?? ASSET_MAX_BYTES;

  if (!isOwnerScopedKey(params.key, owner)) {
    throw new AssetTrustError('path_not_owned', 'Storage path is not inside the owner namespace.');
  }

  let result: Awaited<ReturnType<AssetStorage['download']>>;
  try {
    result = await storage.download(params.key);
  } catch {
    throw new AssetTrustError('storage_unavailable', 'Asset storage is unavailable.', true);
  }

  if (result.error || !result.data) {
    throw new AssetTrustError('not_found', 'Stored object was not found.', true);
  }

  const buffer = new Uint8Array(await result.data.arrayBuffer());
  if (buffer.byteLength === 0) {
    throw new AssetTrustError('not_found', 'Stored object is empty.', true);
  }
  if (buffer.byteLength > maxBytes) {
    throw new AssetTrustError('too_large', 'Stored object exceeds the size limit.');
  }

  const actual = sha256Hex(buffer);
  if (actual !== expected) {
    throw new AssetTrustError('hash_mismatch', 'Stored object does not match the declared content hash.');
  }

  return {
    key: params.key,
    ownerId: owner,
    bytes: buffer.byteLength,
    sha256: actual,
    mimeType: result.data.type || null,
  };
}

// ── Registration workflow ──────────────────────────────────────────────────

export interface TrustedAssetResult {
  status: 'ready' | 'existing';
  contentHash: string;
  byteSize: number;
  mimeType: string;
  already: boolean;
}

async function callRpc(
  client: TrustedAssetClient,
  fn: string,
  args: Record<string, unknown>
): Promise<Record<string, unknown>> {
  let result: Awaited<ReturnType<TrustedAssetClient['rpc']>>;
  try {
    result = await client.rpc(fn, args);
  } catch {
    throw new AssetTrustError('storage_unavailable', `${fn} could not be reached.`, true);
  }
  if (result.error) {
    throw new AssetTrustError('registration_failed', result.error.message || `${fn} failed.`, true);
  }
  return (result.data ?? {}) as Record<string, unknown>;
}

/** Best-effort failure attestation so a bad upload never lingers `pending`. */
async function attestFailure(
  client: TrustedAssetClient,
  contentHash: string,
  uploadToken: string,
  note: string
): Promise<void> {
  try {
    await client.rpc('asset_confirm', {
      p_content_hash: contentHash,
      p_upload_token: uploadToken,
      p_integrity_ok: false,
      p_integrity_note: note,
    });
  } catch {
    // The lease expires and the reaper can recover the row; never mask the
    // original verification error with a cleanup error.
  }
}

/**
 * Register an object that the server has already stored, prove it by
 * downloading and re-hashing, then attest it `ready`.
 *
 * Preconditions (enforced here and by the M2.1 RPCs):
 *   * owner is a real UUID,
 *   * key is `u/<owner>/…`,
 *   * hash is a SHA-256 digest,
 *   * the client is the service-role client.
 */
export async function registerAndVerifyAsset(
  client: TrustedAssetClient,
  storage: AssetStorage,
  params: {
    ownerId: string;
    key: string;
    contentHash: string;
    mimeType: string;
    byteSize: number;
    maxBytes?: number;
  }
): Promise<TrustedAssetResult> {
  const owner = assertOwnerId(params.ownerId);
  const hash = normalizeContentHash(params.contentHash);
  const mime = assertAllowedMime(params.mimeType);
  const maxBytes = params.maxBytes ?? ASSET_MAX_BYTES;
  assertByteSize(params.byteSize, maxBytes);

  if (!isOwnerScopedKey(params.key, owner)) {
    throw new AssetTrustError('path_not_owned', 'Storage path is not inside the owner namespace.');
  }

  const registration = await callRpc(client, 'asset_register', {
    p_user: owner,
    p_content_hash: hash,
    p_mime_type: mime,
    p_byte_size: params.byteSize,
    p_storage_path: params.key,
  });

  const status = String(registration.status ?? '');

  // Content-addressed dedupe: the same bytes were already verified earlier.
  if (status === 'existing') {
    return {
      status: 'existing',
      contentHash: hash,
      byteSize: Number(registration.byte_size ?? params.byteSize),
      mimeType: String(registration.mime_type ?? mime),
      already: true,
    };
  }

  if (status !== 'elected') {
    const retryable = status === 'pending' || status === 'gc_in_progress' || status === 'retry';
    throw new AssetTrustError(
      'not_ready',
      `Registration was not elected (${status || 'unknown'}).`,
      retryable
    );
  }

  const uploadToken = typeof registration.upload_token === 'string' ? registration.upload_token : '';
  if (!uploadToken) {
    throw new AssetTrustError('registration_failed', 'Registration returned no upload token.', true);
  }

  try {
    const verified = await verifyStoredAsset(storage, {
      ownerId: owner,
      key: params.key,
      expectedSha256: hash,
      maxBytes,
    });
    // The hash proves the bytes; the size check keeps the persisted metadata
    // honest, so `ready` rows never describe a size the object does not have.
    if (verified.bytes !== params.byteSize) {
      throw new AssetTrustError(
        'size_mismatch',
        'Stored object size does not match the declared byte size.'
      );
    }
  } catch (error) {
    const note = error instanceof AssetTrustError ? error.code : 'verification_failed';
    await attestFailure(client, hash, uploadToken, note);
    throw error;
  }

  const confirmation = await callRpc(client, 'asset_confirm', {
    p_content_hash: hash,
    p_upload_token: uploadToken,
    p_integrity_ok: true,
    p_integrity_note: null,
  });

  if (String(confirmation.status ?? '') !== 'ready') {
    throw new AssetTrustError(
      'not_ready',
      `Confirmation did not reach ready (${String(confirmation.status ?? 'unknown')}).`,
      Boolean(confirmation.retryable)
    );
  }

  return {
    status: 'ready',
    contentHash: hash,
    byteSize: params.byteSize,
    mimeType: mime,
    already: Boolean(confirmation.already),
  };
}