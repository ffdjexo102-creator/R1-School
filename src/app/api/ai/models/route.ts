import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/api-error';
import { originGuard } from '@/lib/auth/origin';
import { requireAuth } from '@/lib/auth/rbac';
import { rateLimit } from '@/lib/rate-limit';
import { ProviderError } from '@/lib/ai/providers/errors';
import {
  clientForDefinition,
  definitionFromConnection,
  listBuiltinProviderDefinitions,
} from '@/lib/ai/runtime';
import { createModel, loadConnectionKeys, loadMyAiConfig, type AiModel } from '@/lib/ai/store';

export const runtime = 'nodejs';

/**
 * Model catalogue for the Settings UI.
 *   GET  /api/ai/models[?connectionId=...] → user models (+ remote models for
 *        a connection when the provider exposes a list endpoint, + built-ins)
 *   POST /api/ai/models → save a model for the caller
 * Responses never include key material.
 */

function publicModel(model: AiModel) {
  return {
    id: model.id,
    connectionId: model.connection_id,
    providerId: model.provider_id,
    modelId: model.model_id,
    label: model.label,
    contextWindow: model.context_window,
    enabled: model.enabled,
    isDefault: model.is_default,
    sortOrder: model.sort_order,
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
      namespace: 'ai-models-read',
      limit: 60,
      windowMs: 60_000,
      userId: auth.user.id,
    });
    if (limited.response) return limited.response;

    const connectionId = req.nextUrl.searchParams.get('connectionId');
    const config = await loadMyAiConfig();
    const builtinModels = listBuiltinProviderDefinitions().flatMap((def) =>
      def.builtinModels.map((model) => ({
        id: model.id,
        label: model.displayName,
        providerId: model.providerId,
        connectionId: null,
        source: 'builtin' as const,
        contextWindow: model.contextWindow ?? null,
      })),
    );

    if (!connectionId) {
      return NextResponse.json({
        models: config.models.map(publicModel),
        catalog: builtinModels,
        remoteError: null,
      });
    }

    const stored = config.connections.find((row) => row.id === connectionId);
    if (!stored) return NextResponse.json({ error: 'Connection not found.' }, { status: 404 });

    const definition = definitionFromConnection(stored);
    if (!definition) return NextResponse.json({ error: 'Unknown provider.' }, { status: 400 });

    const keys = await loadConnectionKeys();
    let remote: Awaited<ReturnType<ReturnType<typeof clientForDefinition>['listModels']>> = [];
    let remoteError: string | null = null;
    if (definition.capabilities.listModels) {
      try {
        const client = clientForDefinition(definition);
        remote = await client.listModels(
          {
            id: stored.id,
            providerId: stored.provider_id,
            label: stored.label,
            baseUrl: stored.base_url,
            protocol: stored.protocol,
            apiKey: keys.get(stored.id) ?? '',
          },
          { timeoutMs: 20_000 },
        );
      } catch (err) {
        remoteError =
          err instanceof ProviderError
            ? err.toClientMessage()
            : 'Could not fetch the model list from this provider.';
      }
    }

    return NextResponse.json({
      models: config.models.filter((row) => row.connection_id === connectionId).map(publicModel),
      catalog: [
        ...definition.builtinModels.map((model) => ({
          id: model.id,
          label: model.displayName,
          providerId: model.providerId,
          connectionId: null,
          source: 'builtin' as const,
          contextWindow: model.contextWindow ?? null,
        })),
        ...remote.map((model) => ({
          id: model.id,
          label: model.displayName,
          providerId: model.providerId,
          connectionId,
          source: 'remote' as const,
          contextWindow: model.contextWindow ?? null,
        })),
      ],
      remoteError,
    });
  } catch (err) {
    return apiError(err, 'Failed to load models.', 'ai/models GET');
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
      namespace: 'ai-models-write',
      limit: 30,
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

    const config = await loadMyAiConfig();
    const connectionId = typeof body.connectionId === 'string' && body.connectionId ? body.connectionId : null;
    if (connectionId && !config.connections.some((row) => row.id === connectionId)) {
      return NextResponse.json({ error: 'Connection not found.' }, { status: 404 });
    }
    const providerId =
      typeof body.providerId === 'string' && body.providerId.trim()
        ? body.providerId.trim()
        : (config.connections.find((row) => row.id === connectionId)?.provider_id ?? '');

    const created = await createModel({
      connectionId,
      providerId,
      modelId: typeof body.modelId === 'string' ? body.modelId : '',
      label: typeof body.label === 'string' ? body.label : undefined,
      contextWindow: typeof body.contextWindow === 'number' ? body.contextWindow : undefined,
      isDefault: body.isDefault === true,
      sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : undefined,
    });

    return NextResponse.json({ model: publicModel(created) }, { status: 201 });
  } catch (err) {
    if (err instanceof ProviderError && err.category === 'invalid_request') {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return apiError(err, 'Failed to save the model.', 'ai/models POST');
  }
}
