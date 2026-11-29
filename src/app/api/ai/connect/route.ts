import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { apiError } from '@/lib/api-error';
import { probeGeminiKey } from '@/lib/ai/gemini';
import { isValidApiKeyFormat } from '@/lib/ai/onboarding';
import { hasMyGeminiKey, saveMyGeminiKey, clearMyGeminiKey } from '@/lib/ai/key-store';
import { getProviderDefinition } from '@/lib/ai/providers/registry';
import { clientForDefinition, registerAiProviders } from '@/lib/ai/runtime';
import {
  hasUsableProviderConnection,
  loadMyAiConfig,
  syncProviderConnectionKey,
} from '@/lib/ai/store';
import { resolveWelcomeCompleted } from '@/lib/r1/guard';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const CONNECT_ERROR =
  'Unable to connect. Please check your API key and try again.';

/**
 * Connect AI onboarding endpoint (authenticated students) — Gemini & built-in providers.
 *
 *   POST { apiKey, providerId?, modelId? } → probe provider, store key server-side
 *   POST { check: true }                    → { connected } — presence only, never the key.
 *   POST { clear: true }                    → disconnect (delete the caller's own key).
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'ai-connect',
    limit: 12,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  try {
    const body = await req.json();

    if (body?.check === true) {
      if (await hasUsableProviderConnection().catch(() => false)) {
        return NextResponse.json({ connected: true });
      }
      return NextResponse.json({ connected: await hasMyGeminiKey() });
    }

    if (body?.clear === true) {
      const cleared = await clearMyGeminiKey();
      if (!cleared) {
        return NextResponse.json({ error: 'Server-side connection problem. Please try again shortly.', code: 'DATABASE_RPC_ERROR' }, { status: 500 });
      }
      return NextResponse.json({ connected: false, cleared: true });
    }

    const rawProvider =
      typeof body?.providerId === 'string' && body.providerId.trim()
        ? body.providerId.trim().toLowerCase()
        : 'gemini';
    const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';

    if (rawProvider === 'gemini') {
      if (!isValidApiKeyFormat(apiKey)) {
        return NextResponse.json({ error: CONNECT_ERROR }, { status: 400 });
      }

      // Probe Gemini — key-only list-models check (no model/params involved).
      // NOTE: an invalid Gemini key must NEVER surface as HTTP 401: 401 is
      // reserved for R1 session authentication (requireAuth above).
      const { ok, status, reason } = await probeGeminiKey(apiKey);
      if (!ok) {
        if (reason === 'invalid_key') {
          return NextResponse.json({ error: 'Invalid Gemini API key. Please check your key and try again.', code: 'invalid_key' }, { status: 400 });
        }
        if (status === 404 || reason === 'not_found') {
          return NextResponse.json({ error: 'Gemini model unavailable. Please try again or contact support.', code: 'model_not_found' }, { status: 404 });
        }
        if (status === 429 || reason === 'rate_limited') {
          return NextResponse.json({ error: 'AI rate limit exceeded. Please wait a moment and try again.', code: 'rate_limited' }, { status: 429 });
        }
        return NextResponse.json({ error: CONNECT_ERROR, code: 'probe_failed', probeStatus: status }, { status: 400 });
      }

      const saved = await saveMyGeminiKey(apiKey);
      if (!saved) {
        console.error('[ai-connect] saveMyGeminiKey failed — database RPC error (PGRST202 or connection issue).');
        return NextResponse.json({ error: 'Server-side connection problem. Please try again shortly.', code: 'DATABASE_RPC_ERROR' }, { status: 500 });
      }
      // Best-effort sync into user_ai_connections if a Gemini connection row already exists
      // so a stale connection row never shadows the newly saved Welcome key.
      await syncProviderConnectionKey('gemini', apiKey, {
        createIfMissing: false,
        setAsDefault: false,
      }).catch(() => null);
      console.log(`[ai-connect] Gemini key saved for user ${auth.user.id} (no key material logged).`);

      const onboarded =
        (await resolveWelcomeCompleted(auth.user.id, createServerSupabaseClient())) === true;

      return NextResponse.json({ connected: true, providerId: 'gemini', onboarded });
    }

    // Non-Gemini built-in provider configured during Welcome / Connect AI
    registerAiProviders();
    const def = getProviderDefinition(rawProvider);
    if (!def || !def.builtin) {
      return NextResponse.json(
        { error: 'Unsupported AI provider.', code: 'invalid_provider' },
        { status: 400 },
      );
    }
    if (apiKey.length < 8 || apiKey.length > 1000) {
      return NextResponse.json({ error: CONNECT_ERROR }, { status: 400 });
    }

    const client = clientForDefinition(def);
    const requestedModel =
      typeof body?.modelId === 'string' && body.modelId.trim() ? body.modelId.trim() : undefined;
    const probeConnection = {
      id: 'welcome-probe',
      providerId: def.id,
      label: def.name,
      baseUrl: def.baseUrl,
      protocol: def.protocol,
      apiKey,
    };
    const testResult = await client.testConnection(probeConnection, {
      modelId: requestedModel,
      timeoutMs: 15_000,
    });
    if (!testResult.ok) {
      if (testResult.category === 'authentication_error') {
        return NextResponse.json(
          { error: 'Invalid API key for this provider. Please check your key and try again.', code: 'invalid_key' },
          { status: 400 },
        );
      }
      if (testResult.category === 'rate_limited') {
        return NextResponse.json(
          { error: 'AI rate limit exceeded. Please wait a moment and try again.', code: 'rate_limited' },
          { status: 429 },
        );
      }
      return NextResponse.json(
        { error: CONNECT_ERROR, code: 'probe_failed' },
        { status: 400 },
      );
    }

    let modelToRegister = requestedModel ?? def.builtinModels[0]?.id;
    if (!modelToRegister && client.listModels) {
      const remoteModels = await client.listModels(probeConnection, { timeoutMs: 8_000 }).catch(() => []);
      modelToRegister = remoteModels[0]?.id;
    }
    if (!modelToRegister) {
      const cfg = await loadMyAiConfig().catch(() => null);
      modelToRegister = cfg?.models.find((m) => m.enabled && m.provider_id === def.id)?.model_id;
    }

    const synced = await syncProviderConnectionKey(def.id, apiKey, {
      createIfMissing: true,
      modelId: modelToRegister,
      setAsDefault: true,
    });
    if (!synced) {
      return NextResponse.json(
        { error: 'Server-side connection problem. Please try again shortly.', code: 'DATABASE_RPC_ERROR' },
        { status: 500 },
      );
    }

    const onboarded =
      (await resolveWelcomeCompleted(auth.user.id, createServerSupabaseClient())) === true;

    return NextResponse.json({
      connected: true,
      providerId: def.id,
      modelId: synced.modelId ?? modelToRegister ?? null,
      onboarded,
    });
  } catch (err) {
    return apiError(err, CONNECT_ERROR);
  }
}
