import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/api-error';
import { originGuard } from '@/lib/auth/origin';
import { requireAuth } from '@/lib/auth/rbac';
import { rateLimit } from '@/lib/rate-limit';
import { ProviderError } from '@/lib/ai/providers/errors';
import {
  clearConnectionKey,
  deleteConnection,
  loadMyAiConfig,
  setConnectionKey,
  updateConnection,
} from '@/lib/ai/store';

export const runtime = 'nodejs';

/**
 * Connection management.
 *   PATCH  /api/ai/providers/[id] → label / base URL / enabled (+ optional new key)
 *   DELETE /api/ai/providers/[id] → remove connection, key and its model rows
 */

interface Params {
  params: Promise<{ id: string }>;
}

function toPublic(conn: {
  id: string;
  provider_id: string;
  label: string;
  base_url: string;
  protocol: string;
  auth_scheme: string;
  enabled: boolean;
  has_key: boolean;
  created_at?: string;
  updated_at?: string;
}) {
  return {
    id: conn.id,
    providerId: conn.provider_id,
    label: conn.label,
    baseUrl: conn.base_url,
    protocol: conn.protocol,
    auth: conn.auth_scheme,
    enabled: conn.enabled,
    hasKey: conn.has_key,
    createdAt: conn.created_at ?? null,
    updatedAt: conn.updated_at ?? null,
  };
}

export async function PATCH(req: NextRequest, props: Params) {
  const params = await props.params;
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const auth = await requireAuth();
    if (!auth.ok) return auth.response;

    const limited = await rateLimit({
      request: req,
      namespace: 'ai-providers-write',
      limit: 12,
      windowMs: 60_000,
      userId: auth.user.id,
    });
    if (limited.response) return limited.response;

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    await updateConnection(params.id, {
      label: typeof body.label === 'string' ? body.label : undefined,
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
    });

    let keySet = false;
    let keyCleared = false;
    if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
      keySet = await setConnectionKey(params.id, body.apiKey.trim());
      if (!keySet) {
        return NextResponse.json({ error: 'Could not save the API key.' }, { status: 500 });
      }
    } else if (body.apiKey === null) {
      keyCleared = await clearConnectionKey(params.id);
    }

    const config = await loadMyAiConfig();
    const conn = config.connections.find((row) => row.id === params.id);
    if (!conn) {
      return NextResponse.json({ error: 'Connection not found.' }, { status: 404 });
    }

    return NextResponse.json({
      connection: toPublic(conn),
      keySet,
      keyCleared,
    });
  } catch (err) {
    if (err instanceof ProviderError && err.category === 'invalid_request') {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return apiError(err, 'Failed to update the connection.', 'ai/providers PATCH');
  }
}

export async function DELETE(req: NextRequest, props: Params) {
  const params = await props.params;
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const auth = await requireAuth();
    if (!auth.ok) return auth.response;

    const limited = await rateLimit({
      request: req,
      namespace: 'ai-providers-write',
      limit: 12,
      windowMs: 60_000,
      userId: auth.user.id,
    });
    if (limited.response) return limited.response;

    const config = await loadMyAiConfig();
    const conn = config.connections.find((row) => row.id === params.id);
    if (!conn) return NextResponse.json({ error: 'Connection not found.' }, { status: 404 });

    const removed = await deleteConnection(params.id);
    if (!removed) return apiError(new Error('delete failed'), 'Failed to delete the connection.', 'ai/providers DELETE');
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return apiError(err, 'Failed to delete the connection.', 'ai/providers DELETE');
  }
}
