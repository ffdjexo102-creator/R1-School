import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/api-error';
import { originGuard } from '@/lib/auth/origin';
import { requireAuth } from '@/lib/auth/rbac';
import { rateLimit } from '@/lib/rate-limit';
import { ProviderError } from '@/lib/ai/providers/errors';
import { deleteModel, loadMyAiConfig, updateModel } from '@/lib/ai/store';

export const runtime = 'nodejs';

/** PATCH /api/ai/models/[id] (label/enabled/default/order) · DELETE (remove). */

interface Params {
  params: Promise<{ id: string }>;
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
    if (!config.models.some((row) => row.id === params.id)) {
      return NextResponse.json({ error: 'Model not found.' }, { status: 404 });
    }

    const updated = await updateModel(params.id, {
      label: typeof body.label === 'string' ? body.label : undefined,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      isDefault: typeof body.isDefault === 'boolean' ? body.isDefault : undefined,
      sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : undefined,
      modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
    });
    if (!updated) return NextResponse.json({ error: 'Model not found.' }, { status: 404 });

    return NextResponse.json({
      model: {
        id: updated.id,
        connectionId: updated.connection_id,
        providerId: updated.provider_id,
        modelId: updated.model_id,
        label: updated.label,
        contextWindow: updated.context_window,
        enabled: updated.enabled,
        isDefault: updated.is_default,
        sortOrder: updated.sort_order,
      },
    });
  } catch (err) {
    if (err instanceof ProviderError && err.category === 'invalid_request') {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return apiError(err, 'Failed to update the model.', 'ai/models PATCH');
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
      namespace: 'ai-models-write',
      limit: 30,
      windowMs: 60_000,
      userId: auth.user.id,
    });
    if (limited.response) return limited.response;

    const config = await loadMyAiConfig();
    if (!config.models.some((row) => row.id === params.id)) {
      return NextResponse.json({ error: 'Model not found.' }, { status: 404 });
    }

    const removed = await deleteModel(params.id);
    if (!removed) return apiError(new Error('delete failed'), 'Failed to delete the model.', 'ai/models DELETE');
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return apiError(err, 'Failed to delete the model.', 'ai/models DELETE');
  }
}
