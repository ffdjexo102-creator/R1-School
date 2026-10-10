import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/api-error';
import { originGuard } from '@/lib/auth/origin';
import { requireAuth } from '@/lib/auth/rbac';
import { rateLimit } from '@/lib/rate-limit';
import { saveFeatureModelSelection } from '@/lib/ai/store';
import { isModelSelectionFeature } from '@/lib/ai/model-selection';
import { loadModelSelection } from '@/lib/ai/model-selection.server';

export const runtime = 'nodejs';

/**
 * Per-feature model selection for the shared ModelSelector.
 *   GET  /api/ai/selection?feature=tutor → available options + effective selection
 *   PUT  /api/ai/selection { feature, optionKey } → persist this feature's model
 *        (optionKey: null clears it → feature falls back to the global default)
 *
 * Only models the caller can actually run are ever returned or accepted, and
 * the write is validated against that same set server-side.
 */

export async function GET(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const auth = await requireAuth();
    if (!auth.ok) return auth.response;

    const limited = await rateLimit({
      request: req,
      namespace: 'ai-selection-read',
      limit: 60,
      windowMs: 60_000,
      userId: auth.user.id,
    });
    if (limited.response) return limited.response;

    const feature = req.nextUrl.searchParams.get('feature');
    if (!isModelSelectionFeature(feature)) {
      return NextResponse.json({ error: 'Unknown AI feature.', code: 'invalid_feature' }, { status: 400 });
    }

    const state = await loadModelSelection(feature);
    return NextResponse.json(state);
  } catch (err) {
    return apiError(err, 'Failed to load model selection.', 'ai/selection GET');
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
      namespace: 'ai-selection-write',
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

    const feature = body.feature;
    if (!isModelSelectionFeature(feature)) {
      return NextResponse.json({ error: 'Unknown AI feature.', code: 'invalid_feature' }, { status: 400 });
    }

    // Resolve the requested option against the caller's AVAILABLE models first:
    // an option that is not available right now is rejected, not stored.
    const state = await loadModelSelection(feature);
    const optionKey = body.optionKey;
    const clearing = optionKey === null || optionKey === undefined || optionKey === '';

    if (!clearing) {
      if (typeof optionKey !== 'string') {
        return NextResponse.json({ error: 'Invalid model selection.' }, { status: 400 });
      }
      const match = state.options.find((option) => option.key === optionKey);
      if (!match) {
        return NextResponse.json(
          { error: 'The selected model is not available for your account.', code: 'invalid_model' },
          { status: 400 },
        );
      }
      const saved = await saveFeatureModelSelection(feature, match.modelId, match.connectionId);
      if (!saved) {
        return NextResponse.json({ error: 'Failed to save model selection.' }, { status: 500 });
      }
      return NextResponse.json(await loadModelSelection(feature));
    }

    const saved = await saveFeatureModelSelection(feature, null, null);
    if (!saved) {
      return NextResponse.json({ error: 'Failed to save model selection.' }, { status: 500 });
    }
    return NextResponse.json(await loadModelSelection(feature));
  } catch (err) {
    return apiError(err, 'Failed to save model selection.', 'ai/selection PUT');
  }
}
