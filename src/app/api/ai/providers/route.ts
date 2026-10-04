import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/api-error';
import { originGuard } from '@/lib/auth/origin';
import { requireAuth } from '@/lib/auth/rbac';
import { rateLimit } from '@/lib/rate-limit';
import { ProviderError } from '@/lib/ai/providers/errors';
import {
  createConnection,
  loadMyAiConfig,
  type AiConnection,
} from '@/lib/ai/store';
import { listBuiltinProviderDefinitions } from '@/lib/ai/runtime';

export const runtime = 'nodejs';

/**
 * AI provider settings (per user).
 *   GET  /api/ai/providers → built-in definitions + the caller's connections
 *   POST /api/ai/providers → create a connection (built-in or custom)
 *
 * Contract for Settings UI (Agent 2): keys are write-only — responses only
 * ever contain `has_key`, never key material.
 */

function publicDefinition(def: ReturnType<typeof listBuiltinProviderDefinitions>[number]) {
  return {
    id: def.id,
    name: def.name,
    protocol: def.protocol,
    auth: def.auth,
    baseUrl: def.baseUrl,
    verified: def.verified,
    builtin: def.builtin,
    capabilities: def.capabilities,
    docs: def.docs,
    notes: def.notes,
    keyEnvVars: def.keyEnvVars,
    models: def.builtinModels.map((model) => ({
      id: model.id,
      label: model.displayName,
      contextWindow: model.contextWindow ?? null,
    })),
  };
}

function publicConnection(conn: AiConnection) {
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

export async function GET(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const auth = await requireAuth();
    if (!auth.ok) return auth.response;

    const limited = await rateLimit({
      request: req,
      namespace: 'ai-providers-read',
      limit: 60,
      windowMs: 60_000,
      userId: auth.user.id,
    });
    if (limited.response) return limited.response;

    const config = await loadMyAiConfig();
    return NextResponse.json({
      providers: listBuiltinProviderDefinitions().map(publicDefinition),
      connections: config.connections.map(publicConnection),
      hasConfiguredProviders:
        config.connections.length > 0 || config.models.length > 0 || config.combos.length > 0,
    });
  } catch (err) {
    return apiError(err, 'Failed to load providers.', 'ai/providers GET');
  }
}

export async function POST(req: NextRequest) {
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

    const providerId = String(body.providerId ?? body.provider_id ?? '').trim();
    const connection = await createConnection({
      providerId,
      label: typeof body.label === 'string' ? body.label : undefined,
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
      protocol: typeof body.protocol === 'string' ? body.protocol : undefined,
      auth: typeof body.auth === 'string' ? body.auth : undefined,
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
    });

    return NextResponse.json(
      {
        connection: publicConnection(connection),
        // key material is intentionally omitted — hasKey is the only signal
      },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof ProviderError && err.category === 'invalid_request') {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return apiError(err, 'Failed to save the connection.', 'ai/providers POST');
  }
}
