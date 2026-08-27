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
    limit: 5,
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
        return NextResponse.json({ error: CONNECT_ERROR }, { status: 500 });
      }
      return NextResponse.json({ connected: false, cleared: true });
    }

    const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
    if (!isValidApiKeyFormat(apiKey)) {
      return NextResponse.json({ error: CONNECT_ERROR }, { status: 400 });
    }

    // Probe Gemini (sanitized — upstream detail never reaches client)
    const { ok } = await probeGeminiKey(apiKey);
    if (!ok) {
      return NextResponse.json({ error: CONNECT_ERROR }, { status: 400 });
    }

    const saved = await saveMyGeminiKey(apiKey);
    if (!saved) {
      console.error('[ai-connect] saveMyGeminiKey failed — connect rejected.');
      return NextResponse.json({ error: CONNECT_ERROR }, { status: 500 });
    }
    console.log(`[ai-connect] Gemini key saved for user ${auth.user.id} (no key material logged).`);

    const onboarded =
      (await resolveWelcomeCompleted(auth.user.id, createServerSupabaseClient())) === true;

    return NextResponse.json({ connected: true, onboarded });
  } catch (err) {
    return apiError(err, CONNECT_ERROR);
  }
}
