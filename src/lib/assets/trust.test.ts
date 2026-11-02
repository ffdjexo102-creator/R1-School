import { describe, it, expect, vi } from 'vitest';
import {
  ASSET_MAX_BYTES,
  AssetTrustError,
  assetObjectKey,
  isOwnerScopedKey,
  normalizeContentHash,
  prepareAsset,
  registerAndVerifyAsset,
  sha256Hex,
  verifyStoredAsset,
  type AssetStorage,
  type DownloadedBlob,
  type TrustedAssetClient,
} from './trust';

const OWNER = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';
const TOKEN = '99999999-9999-4999-8999-999999999999';

const enc = (text: string): Uint8Array => new TextEncoder().encode(text);

function blobOf(bytes: Uint8Array, type = 'image/png'): DownloadedBlob {
  return {
    type,
    size: bytes.byteLength,
    async arrayBuffer() {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return copy.buffer;
    },
  };
}

function storageReturning(
  data: DownloadedBlob | null,
  error: { message?: string } | null = null
): AssetStorage & { download: ReturnType<typeof vi.fn> } {
  const download = vi.fn(async () => ({ data, error }));
  return { download } as AssetStorage & { download: ReturnType<typeof vi.fn> };
}

function rpcClient(plan: {
  register?: Record<string, unknown>;
  confirm?: Record<string, unknown>;
} = {}) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args });
    if (fn === 'asset_register') {
      return {
        data: plan.register ?? { status: 'elected', upload_token: TOKEN },
        error: null,
      };
    }
    if (fn === 'asset_confirm') {
      return { data: plan.confirm ?? { status: 'ready', verified: true }, error: null };
    }
    return { data: {}, error: null };
  });
  return { rpc, calls } as TrustedAssetClient & { calls: typeof calls };
}

function expectTrustError(fn: () => unknown, code: string) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AssetTrustError);
    expect((error as AssetTrustError).code).toBe(code);
    return;
  }
  throw new Error(`expected AssetTrustError(${code})`);
}

async function expectRejects(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: 'AssetTrustError', code });
}

describe('trust — content addressing', () => {
  it('computes the documented SHA-256 vectors', () => {
    expect(sha256Hex(enc(''))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    );
    expect(sha256Hex(enc('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('derives an owner-scoped, content-addressed key with no client filename', () => {
    const hash = sha256Hex(enc('asset'));
    const key = assetObjectKey(OWNER, hash.toUpperCase(), 'image/png');
    expect(key).toBe(`u/${OWNER}/${hash}.png`);
    expect(key).not.toContain('..');
    expect(assetObjectKey(OWNER, hash, 'application/pdf')).toBe(`u/${OWNER}/${hash}.pdf`);
  });

  it('rejects malformed owners, hashes, and unsupported types', () => {
    const hash = sha256Hex(enc('x'));
    expectTrustError(() => assetObjectKey('not-a-uuid', hash, 'image/png'), 'invalid_owner');
    expectTrustError(() => assetObjectKey(OWNER, 'deadbeef', 'image/png'), 'invalid_hash');
    expectTrustError(() => assetObjectKey(OWNER, hash, 'text/html'), 'invalid_mime');
    expectTrustError(() => normalizeContentHash('  nope '), 'invalid_hash');
  });

  it('treats the owner namespace as a strict prefix', () => {
    const key = `u/${OWNER}/${sha256Hex(enc('a'))}.png`;
    expect(isOwnerScopedKey(key, OWNER)).toBe(true);
    expect(isOwnerScopedKey(`u/${OWNER}/${sha256Hex(enc('a'))}.png`, OWNER.toUpperCase())).toBe(true);
    expect(isOwnerScopedKey(key, OTHER)).toBe(false);
    expect(isOwnerScopedKey(`u/${OTHER}/${sha256Hex(enc('a'))}.png`, OWNER)).toBe(false);
    expect(isOwnerScopedKey(`u/${OWNER}/`, OWNER)).toBe(false);
    expect(isOwnerScopedKey(`u/${OWNER}/../${OTHER}/x.png`, OWNER)).toBe(false);
    expect(isOwnerScopedKey(`${key}/../escape`, OWNER)).toBe(false);
    expect(isOwnerScopedKey(`assets/${OWNER}/x.png`, OWNER)).toBe(false);
  });

  it('prepares bytes into a hash + key and rejects invalid sizes/types', () => {
    const bytes = enc('hello asset');
    const prepared = prepareAsset(OWNER, bytes, 'image/webp');
    expect(prepared.contentHash).toBe(sha256Hex(bytes));
    expect(prepared.key).toBe(`u/${OWNER}/${prepared.contentHash}.webp`);
    expect(prepared.byteSize).toBe(bytes.byteLength);

    expectTrustError(() => prepareAsset(OWNER, new Uint8Array(0), 'image/png'), 'invalid_size');
    expectTrustError(() => prepareAsset(OWNER, bytes, 'text/html'), 'invalid_mime');
    expectTrustError(
      () => prepareAsset(OWNER, bytes, 'image/png', 4),
      'too_large'
    );
  });
});

describe('trust — server-side object verification', () => {
  it('downloads and proves the stored bytes', async () => {
    const bytes = enc('stored bytes');
    const hash = sha256Hex(bytes);
    const storage = storageReturning(blobOf(bytes, 'image/jpeg'));
    const verified = await verifyStoredAsset(storage, {
      ownerId: OWNER,
      key: `u/${OWNER}/${hash}.png`,
      expectedSha256: hash,
    });
    expect(verified).toMatchObject({
      ownerId: OWNER,
      bytes: bytes.byteLength,
      sha256: hash,
      mimeType: 'image/jpeg',
    });
    expect(storage.download).toHaveBeenCalledWith(`u/${OWNER}/${hash}.png`);
  });

  it('rejects a hash that does not describe the stored bytes', async () => {
    const bytes = enc('actual bytes');
    await expectRejects(
      verifyStoredAsset(storageReturning(blobOf(bytes)), {
        ownerId: OWNER,
        key: `u/${OWNER}/${sha256Hex(enc('claimed'))}.png`,
        expectedSha256: sha256Hex(enc('claimed')),
      }),
      'hash_mismatch'
    );
  });

  it('rejects missing objects instead of trusting metadata', async () => {
    await expectRejects(
      verifyStoredAsset(storageReturning(null, { message: 'Object not found' }), {
        ownerId: OWNER,
        key: `u/${OWNER}/${sha256Hex(enc('x'))}.png`,
        expectedSha256: sha256Hex(enc('x')),
      }),
      'not_found'
    );
  });

  it('rejects an object that exceeds the size limit', async () => {
    const bytes = enc('too big for four');
    await expectRejects(
      verifyStoredAsset(storageReturning(blobOf(bytes)), {
        ownerId: OWNER,
        key: `u/${OWNER}/${sha256Hex(bytes)}.png`,
        expectedSha256: sha256Hex(bytes),
        maxBytes: 4,
      }),
      'too_large'
    );
  });

  it('refuses paths in another user namespace', async () => {
    const bytes = enc('x');
    const hash = sha256Hex(bytes);
    const storage = storageReturning(blobOf(bytes));
    await expectRejects(
      verifyStoredAsset(storage, {
        ownerId: OWNER,
        key: `u/${OTHER}/${hash}.png`,
        expectedSha256: hash,
      }),
      'path_not_owned'
    );
    expect(storage.download).not.toHaveBeenCalled();
  });

  it('reports storage failures as retryable, never as integrity success', async () => {
    const storage: AssetStorage = {
      download: async () => {
        throw new Error('network down');
      },
    };
    await expect(
      verifyStoredAsset(storage, {
        ownerId: OWNER,
        key: `u/${OWNER}/${sha256Hex(enc('x'))}.png`,
        expectedSha256: sha256Hex(enc('x')),
      })
    ).rejects.toMatchObject({ name: 'AssetTrustError', code: 'storage_unavailable', retryable: true });
  });
});

describe('trust — registration workflow', () => {
  const bytes = enc('workflow bytes');
  const hash = sha256Hex(bytes);
  const key = `u/${OWNER}/${hash}.png`;

  it('registers, re-hashes the stored object, then confirms ready', async () => {
    const client = rpcClient({ register: { status: 'elected', upload_token: TOKEN } });
    const storage = storageReturning(blobOf(bytes));

    const result = await registerAndVerifyAsset(client, storage, {
      ownerId: OWNER,
      key,
      contentHash: hash,
      mimeType: 'image/png',
      byteSize: bytes.byteLength,
    });

    expect(result).toEqual({
      status: 'ready',
      contentHash: hash,
      byteSize: bytes.byteLength,
      mimeType: 'image/png',
      already: false,
    });
    expect(client.calls.map((c) => c.fn)).toEqual(['asset_register', 'asset_confirm']);
    expect(client.calls[0].args).toMatchObject({
      p_user: OWNER,
      p_content_hash: hash,
      p_storage_path: key,
    });
    expect(client.calls[1].args).toMatchObject({
      p_content_hash: hash,
      p_upload_token: TOKEN,
      p_integrity_ok: true,
    });
    expect(storage.download).toHaveBeenCalledTimes(1);
  });

  it('treats a content-addressed duplicate as an idempotent success without re-verifying', async () => {
    const client = rpcClient({
      register: { status: 'existing', byte_size: bytes.byteLength, mime_type: 'image/png' },
    });
    const storage = storageReturning(blobOf(bytes));

    const result = await registerAndVerifyAsset(client, storage, {
      ownerId: OWNER,
      key,
      contentHash: hash,
      mimeType: 'image/png',
      byteSize: bytes.byteLength,
    });

    expect(result.status).toBe('existing');
    expect(result.already).toBe(true);
    expect(storage.download).not.toHaveBeenCalled();
    expect(client.calls.map((c) => c.fn)).toEqual(['asset_register']);
  });

  it('does not confirm when the lease was lost', async () => {
    const client = rpcClient({ register: { status: 'pending', retryable: true } });
    await expect(
      registerAndVerifyAsset(client, storageReturning(blobOf(bytes)), {
        ownerId: OWNER,
        key,
        contentHash: hash,
        mimeType: 'image/png',
        byteSize: bytes.byteLength,
      })
    ).rejects.toMatchObject({ name: 'AssetTrustError', code: 'not_ready', retryable: true });
    expect(client.calls.map((c) => c.fn)).toEqual(['asset_register']);
  });

  it('marks the upload failed when the stored hash does not match', async () => {
    const client = rpcClient({ register: { status: 'elected', upload_token: TOKEN } });
    const tampered = storageReturning(blobOf(enc('tampered')));

    await expectRejects(
      registerAndVerifyAsset(client, tampered, {
        ownerId: OWNER,
        key,
        contentHash: hash,
        mimeType: 'image/png',
        byteSize: bytes.byteLength,
      }),
      'hash_mismatch'
    );

    expect(client.calls.map((c) => c.fn)).toEqual(['asset_register', 'asset_confirm']);
    expect(client.calls[1].args).toMatchObject({ p_integrity_ok: false, p_integrity_note: 'hash_mismatch' });
  });

  it('marks the upload failed when the stored size disagrees with the declared size', async () => {
    const client = rpcClient({ register: { status: 'elected', upload_token: TOKEN } });
    await expectRejects(
      registerAndVerifyAsset(client, storageReturning(blobOf(bytes)), {
        ownerId: OWNER,
        key,
        contentHash: hash,
        mimeType: 'image/png',
        byteSize: bytes.byteLength + 1,
      }),
      'size_mismatch'
    );
    expect(client.calls[1].args).toMatchObject({ p_integrity_ok: false, p_integrity_note: 'size_mismatch' });
  });

  it('refuses a non-owner path before touching storage or the database', async () => {
    const client = rpcClient();
    const storage = storageReturning(blobOf(bytes));
    await expectRejects(
      registerAndVerifyAsset(client, storage, {
        ownerId: OWNER,
        key: `u/${OTHER}/${hash}.png`,
        contentHash: hash,
        mimeType: 'image/png',
        byteSize: bytes.byteLength,
      }),
      'path_not_owned'
    );
    expect(client.calls).toHaveLength(0);
    expect(storage.download).not.toHaveBeenCalled();
  });

  it('surfaces RPC failures as retryable registration errors', async () => {
    const client: TrustedAssetClient = {
      rpc: async () => ({ data: null, error: { message: 'permission denied' } }),
    };
    await expect(
      registerAndVerifyAsset(client, storageReturning(blobOf(bytes)), {
        ownerId: OWNER,
        key,
        contentHash: hash,
        mimeType: 'image/png',
        byteSize: bytes.byteLength,
      })
    ).rejects.toMatchObject({ name: 'AssetTrustError', code: 'registration_failed', retryable: true });
  });

  it('reports a confirmation that never reaches ready', async () => {
    const client = rpcClient({
      register: { status: 'elected', upload_token: TOKEN },
      confirm: { status: 'not_elected', retryable: true },
    });
    await expect(
      registerAndVerifyAsset(client, storageReturning(blobOf(bytes)), {
        ownerId: OWNER,
        key,
        contentHash: hash,
        mimeType: 'image/png',
        byteSize: bytes.byteLength,
      })
    ).rejects.toMatchObject({ name: 'AssetTrustError', code: 'not_ready', retryable: true });
  });

  it('accepts the documented size ceiling and rejects one byte more', () => {
    const atLimit = new Uint8Array(ASSET_MAX_BYTES);
    expect(prepareAsset(OWNER, atLimit, 'image/png').byteSize).toBe(ASSET_MAX_BYTES);
    expectTrustError(
      () => prepareAsset(OWNER, new Uint8Array(ASSET_MAX_BYTES + 1), 'image/png'),
      'too_large'
    );
  });
});