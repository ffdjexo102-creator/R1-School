import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/api-error';
import { originGuard } from '@/lib/auth/origin';
import { requireAuth } from '@/lib/auth/rbac';
import { rateLimit } from '@/lib/rate-limit';
import { ProviderError } from '@/lib/ai/providers/errors';
import { deleteCombo, loadMyAiConfig, updateCombo, type AiCombo } from '@/lib/ai/store';

export const runtime = 'nodejs';

/** PATCH /api/ai/combos/[id] (name/enabled/default/items) · DELETE (remove). */

interface Params {
  params: Promise<{ id: string }>;
}

function publicCombo(combo: AiCombo) {
  return {
    id: combo.id,
    name: combo.name,
    enabled: combo.enabled,
    isDefault: combo.is_default,
    items: combo.items.map((item) => ({
      id: item.id ?? null,
      connectionId: item.connection_id,
      providerId: item.provider_id,
      modelId: item.model_id,
      position: item.position,
    })),
    createdAt: combo.created_at ?? null,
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
      namespace: 'ai-combos-write',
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

    const config = await loadMyAiConfig();
    if (!config.combos.some((row) => row.id === params.id)) {
      return NextResponse.json({ error: 'Combo not found.' }, { status: 404 });
    }

    const items = Array.isArray(body.items)
      ? body.items.map((item: any) => ({
          connectionId: typeof item?.connectionId === 'string' ? item.connectionId : null,
          providerId: typeof item?.providerId === 'string' ? item.providerId : '',
          modelId: typeof item?.modelId === 'string' ? item.modelId : '',
        }))
      : undefined;

    const updated = await updateCombo(params.id, {
      name: typeof body.name === 'string' ? body.name : undefined,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      isDefault: typeof body.isDefault === 'boolean' ? body.isDefault : undefined,
      items,
    });
    if (!updated) return NextResponse.json({ error: 'Combo not found.' }, { status: 404 });

    return NextResponse.json({ combo: publicCombo(updated) });
  } catch (err) {
    if (err instanceof ProviderError && err.category === 'invalid_request') {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return apiError(err, 'Failed to update the combo.', 'ai/combos PATCH');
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
      namespace: 'ai-combos-write',
      limit: 12,
      windowMs: 60_000,
      userId: auth.user.id,
    });
    if (limited.response) return limited.response;

    const config = await loadMyAiConfig();
    if (!config.combos.some((row) => row.id === params.id)) {
      return NextResponse.json({ error: 'Combo not found.' }, { status: 404 });
    }

    const removed = await deleteCombo(params.id);
    if (!removed) return apiError(new Error('delete failed'), 'Failed to delete the combo.', 'ai/combos DELETE');
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return apiError(err, 'Failed to delete the combo.', 'ai/combos DELETE');
  }
}
