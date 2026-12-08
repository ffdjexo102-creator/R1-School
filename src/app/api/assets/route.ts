import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import {
  ASSET_ALLOWED_MIME,
  ASSET_BUCKET,
  ASSET_MAX_BYTES,
  AssetTrustError,
  prepareAsset,
  registerAndVerifyAsset,
} from '@/lib/assets/trust';
import { forwardToTrustedCloud, isDesktopCloudProxyActive } from '@/lib/desktop/cloud-proxy';

export const runtime = 'nodejs';

// Trusted asset intake (M2.1). The browser uploads bytes to this server route;
// the server computes the SHA-256, derives an owner-scoped content-addressed
// key, stores the object with the service-role client, re-downloads and
// re-hashes it, and only then asks the service-only RPCs to attest it `ready`.
// The service-role key never leaves the server process.
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'assets',
    limit: 20,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  if (isDesktopCloudProxyActive()) {
    const proxied = await forwardToTrustedCloud(req, { requireAuthToken: true });
    if (proxied) return proxied;
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
  }
  if (!ASSET_ALLOWED_MIME.has(file.type)) {
    return NextResponse.json({ error: 'Unsupported asset type.' }, { status: 415 });
  }
  if (file.size > ASSET_MAX_BYTES) {
    return NextResponse.json({ error: 'Asset is larger than the 25 MB limit.' }, { status: 413 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());

  let prepared;
  try {
    prepared = prepareAsset(auth.user.id, bytes, file.type);
  } catch (error) {
    return trustErrorResponse(error);
  }

  // Server-only client: the private bucket and the registration RPCs have no
  // client-facing grant, so an unconfigured service key fails closed.
  const service = createServiceSupabaseClient();
  const bucket = service.storage.from(ASSET_BUCKET);

  const { error: uploadError } = await bucket.upload(prepared.key, bytes, {
    contentType: prepared.mimeType,
    upsert: true,
  });
  if (uploadError) {
    const unprovisioned = /bucket|not found|does not exist/i.test(uploadError.message ?? '');
    return NextResponse.json(
      { error: unprovisioned ? 'Asset storage is not provisioned.' : 'Upload failed.' },
      { status: unprovisioned ? 503 : 500 }
    );
  }

  try {
    const result = await registerAndVerifyAsset(service, bucket, {
      ownerId: auth.user.id,
      key: prepared.key,
      contentHash: prepared.contentHash,
      mimeType: prepared.mimeType,
      byteSize: prepared.byteSize,
    });
    return NextResponse.json(result, { status: result.status === 'existing' ? 200 : 201 });
  } catch (error) {
    return trustErrorResponse(error);
  }
}

function trustErrorResponse(error: unknown): NextResponse {
  if (!(error instanceof AssetTrustError)) {
    return NextResponse.json({ error: 'Asset registration failed.' }, { status: 500 });
  }

  const status =
    error.code === 'hash_mismatch' || error.code === 'size_mismatch'
      ? 422
      : error.code === 'too_large'
        ? 413
        : error.code === 'invalid_mime'
          ? 415
          : error.code === 'not_found' || error.code === 'not_ready'
            ? 409
            : error.code === 'storage_unavailable' || error.code === 'registration_failed'
              ? 502
              : 400;

  return NextResponse.json(
    { error: error.message, code: error.code, retryable: error.retryable },
    { status }
  );
}