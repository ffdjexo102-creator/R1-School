import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/api-error';
import { originGuard } from '@/lib/auth/origin';
import { requireAuth } from '@/lib/auth/rbac';
import { rateLimit } from '@/lib/rate-limit';
import { ProviderError } from '@/lib/ai/providers/errors';
import { createCombo, loadMyAiConfig, type AiCombo } from '@/lib/ai/store';

export const runtime = 'nodejs';

/**
 * Fallback chains (combos) for the Settings UI.
 *   GET  /api/ai/combos → the caller's combos with ordered items
 *   POST /api/ai/combos → create (max 5 items enforced server-side)
 */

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

export async function GET(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const auth = await requireAuth();
    if (!auth.ok) return auth.response;

    const limited = await rateLimit({
      request: req,
      namespace: 'ai-combos-read',
      limit: 60,
      windowMs: 60_000,
      userId: auth.user.id,
    });
    if (limited.response) return limited.response;

    const config = await loadMyAiConfig();
    return NextResponse.json({
      combos: config.combos.map(publicCombo),
      activeComboId: config.preferences?.active_combo_id ?? null,
      maxItems: 5,
    });
  } catch (err) {
    return apiError(err, 'Failed to load combos.', 'ai/combos GET');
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

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const created = await createCombo({
      name: typeof body.name === 'string' ? body.name : '',
      enabled: body.enabled !== false,
      isDefault: body.isDefault === true,
      items: rawItems.map((item: any) => ({
        connectionId: typeof item?.connectionId === 'string' ? item.connectionId : null,
        providerId: typeof item?.providerId === 'string' ? item.providerId : '',
        modelId: typeof item?.modelId === 'string' ? item.modelId : '',
      })),
    });

    return NextResponse.json({ combo: publicCombo(created) }, { status: 201 });
  } catch (err) {
    if (err instanceof ProviderError && err.category === 'invalid_request') {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return apiError(err, 'Failed to save the combo.', 'ai/combos POST');
  }
}
