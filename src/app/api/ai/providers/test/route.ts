import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/api-error';
import { originGuard } from '@/lib/auth/origin';
import { requireAuth } from '@/lib/auth/rbac';
import { rateLimit } from '@/lib/rate-limit';
import { ProviderError } from '@/lib/ai/providers/errors';
import { getProviderDefinition } from '@/lib/ai/providers/registry';
import { validateCustomProviderInput } from '@/lib/ai/providers/custom';
import { clientForDefinition, definitionFromConnection } from '@/lib/ai/runtime';
import { loadConnectionKeys, loadMyAiConfig } from '@/lib/ai/store';
import type { ProviderDefinition, ResolvedConnection } from '@/lib/ai/providers/types';

export const runtime = 'nodejs';

/**
 * Test a provider connection (a live reachability + auth probe).
 *   POST /api/ai/providers/test
 *   body: { connectionId, modelId? }                       → saved connection
 *   body: { providerId, baseUrl?, protocol?, auth?, apiKey?, modelId? } → ad-hoc
 *
 * The response carries only ok/latency/category/message — never upstream
 * bodies and never key material.
 */

function sanitizeMessage(message: string): string {
  return message.replace(/sk-[A-Za-z0-9_-]+/g, '***').slice(0, 300);
}

export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const auth = await requireAuth();
    if (!auth.ok) return auth.response;

    const limited = await rateLimit({
      request: req,
      namespace: 'ai-provider-test',
      limit: 10,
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

    const modelId = typeof body.modelId === 'string' && body.modelId.trim() ? body.modelId.trim() : undefined;
    let definition: ProviderDefinition;
    let connection: ResolvedConnection;

    if (typeof body.connectionId === 'string' && body.connectionId) {
      const config = await loadMyAiConfig();
      const stored = config.connections.find((row) => row.id === body.connectionId);
      if (!stored) {
        return NextResponse.json({ error: 'Connection not found.' }, { status: 404 });
      }
      const def = definitionFromConnection(stored);
      if (!def) return NextResponse.json({ error: 'Unknown provider.' }, { status: 400 });
      const keys = await loadConnectionKeys();
      const apiKey = keys.get(stored.id) ?? '';
      if (def.auth !== 'none' && !apiKey) {
        return NextResponse.json(
          { error: 'No API key is saved for this connection yet.' },
          { status: 400 },
        );
      }
      definition = def;
      connection = {
        id: stored.id,
        providerId: stored.provider_id,
        label: stored.label,
        baseUrl: stored.base_url,
        protocol: stored.protocol,
        apiKey,
      };
    } else {
      const providerId = String(body.providerId ?? body.provider_id ?? '').trim();
      if (!providerId) {
        return NextResponse.json({ error: 'providerId or connectionId is required.' }, { status: 400 });
      }
      const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
      const builtin = getProviderDefinition(providerId);
      if (builtin && builtin.builtin) {
        definition = builtin;
        const baseUrl =
          typeof body.baseUrl === 'string' && body.baseUrl.trim()
            ? body.baseUrl.trim().replace(/\/+$/, '')
            : builtin.baseUrl;
        if (builtin.auth !== 'none' && !apiKey) {
          return NextResponse.json({ error: 'apiKey is required to test this provider.' }, { status: 400 });
        }
        connection = {
          id: 'adhoc',
          providerId: builtin.id,
          label: builtin.name,
          baseUrl,
          protocol: builtin.protocol,
          apiKey,
        };
      } else {
        const { definition: customDef, apiKey: customKey } = validateCustomProviderInput({
          label: typeof body.label === 'string' && body.label.trim() ? body.label.trim() : providerId,
          baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : '',
          protocol: typeof body.protocol === 'string' ? body.protocol : undefined,
          auth: typeof body.auth === 'string' ? body.auth : undefined,
          apiKey,
        });
        definition = customDef;
        connection = {
          id: 'adhoc',
          providerId: customDef.id,
          label: customDef.name,
          baseUrl: customDef.baseUrl,
          protocol: customDef.protocol,
          apiKey: customKey ?? '',
        };
      }
    }

    const client = clientForDefinition(definition);
    const result = await client.testConnection(connection, { modelId, timeoutMs: 20_000 });

    return NextResponse.json({
      ok: result.ok,
      providerId: result.providerId,
      latencyMs: result.latencyMs,
      message: sanitizeMessage(result.message),
      category: result.category ?? null,
      modelsAvailable: result.modelsAvailable ?? null,
      modelTested: result.modelTested ?? modelId ?? null,
    });
  } catch (err) {
    if (err instanceof ProviderError) {
      return NextResponse.json(
        { ok: false, error: sanitizeMessage(err.toClientMessage()), category: err.category },
        { status: err.category === 'invalid_request' ? 400 : 502 },
      );
    }
    return apiError(err, 'Connection test failed.', 'ai/providers/test POST');
  }
}
