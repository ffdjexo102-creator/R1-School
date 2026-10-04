import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/api-error';
import { originGuard } from '@/lib/auth/origin';
import { requireAuth } from '@/lib/auth/rbac';
import { rateLimit } from '@/lib/rate-limit';
import { loadMyAiConfig, savePreferences } from '@/lib/ai/store';

export const runtime = 'nodejs';

/**
 * AI preferences (which combo / model the runtime should lead with).
 *   GET /api/ai/preferences → current selection
 *   PUT /api/ai/preferences → { activeComboId?, defaultConnectionId?, defaultModelId? }
 *                              (null clears a value; omitted keeps current)
 */

function normalizeOptionalId(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value === 'string') return value.trim() ? value.trim() : null;
  return undefined;
}

export async function GET(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const auth = await requireAuth();
    if (!auth.ok) return auth.response;

    const limited = await rateLimit({
      request: req,
      namespace: 'ai-preferences-read',
      limit: 60,
      windowMs: 60_000,
      userId: auth.user.id,
    });
    if (limited.response) return limited.response;

    const config = await loadMyAiConfig();
    return NextResponse.json({
      preferences: config.preferences ?? {
        active_combo_id: null,
        default_connection_id: null,
        default_model_id: null,
      },
    });
  } catch (err) {
    return apiError(err, 'Failed to load preferences.', 'ai/preferences GET');
  }
}

export async function PUT(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const auth = await requireAuth();
    if (!auth.ok) return auth.response;

    const limited = await rateLimit({
      request: req,
      namespace: 'ai-preferences-write',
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

    const preferences = await savePreferences({
      activeComboId: normalizeOptionalId(body.activeComboId),
      defaultConnectionId: normalizeOptionalId(body.defaultConnectionId),
      defaultModelId: normalizeOptionalId(body.defaultModelId),
    });
    if (!preferences) {
      return NextResponse.json({ error: 'Failed to save preferences.' }, { status: 500 });
    }
    return NextResponse.json({ preferences });
  } catch (err) {
    return apiError(err, 'Failed to save preferences.', 'ai/preferences PUT');
  }
}
