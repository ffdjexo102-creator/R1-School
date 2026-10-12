import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { apiError } from '@/lib/api-error';
import { probeGeminiKey } from '@/lib/ai/gemini';
import { isValidApiKeyFormat } from '@/lib/ai/onboarding';
import { hasMyGeminiKey, saveMyGeminiKey, clearMyGeminiKey } from '@/lib/ai/key-store';
import { resolveWelcomeCompleted } from '@/lib/r1/guard';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const CONNECT_ERROR =
  'Unable to connect. Please check your API key and try again.';

/**
 * Connect AI onboarding endpoint (authenticated students) — Gemini.
 *
 *   POST { apiKey }     → probe Gemini, on success store the key server-side
 *                         (user_ai_keys.gemini_api_key via SECURITY DEFINER RPC) and
 *                         return the user's R1 welcome state.
 *   POST { check: true } → { connected } — presence only, never the key.
 *   POST { clear: true } → disconnect (delete the caller's own key).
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
      return NextResponse.json({ connected: await hasMyGeminiKey() });
    }

    if (body?.clear === true) {
      const cleared = await clearMyGeminiKey();
      if (!cleared) {
        return NextResponse.json({ error: 'Server-side connection problem. Please try again shortly.', code: 'DATABASE_RPC_ERROR' }, { status: 500 });
      }
      return NextResponse.json({ connected: false, cleared: true });
    }

    const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
    if (!isValidApiKeyFormat(apiKey)) {
      return NextResponse.json({ error: CONNECT_ERROR }, { status: 400 });
    }

    // Probe Gemini — key-only list-models check (no model/params involved).
    // NOTE: an invalid Gemini key must NEVER surface as HTTP 401: 401 is
    // reserved for R1 session authentication (requireAuth above). Probe
    // failures use reason (not status alone): only a definitive key error
    // maps to invalid_key; anything else stays a generic probe failure so a
    // valid key is never misreported as invalid.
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
    console.log(`[ai-connect] Gemini key saved for user ${auth.user.id} (no key material logged).`);

    const onboarded =
      (await resolveWelcomeCompleted(auth.user.id, createServerSupabaseClient())) === true;

    return NextResponse.json({ connected: true, onboarded });
  } catch (err) {
    return apiError(err, CONNECT_ERROR);
  }
}
