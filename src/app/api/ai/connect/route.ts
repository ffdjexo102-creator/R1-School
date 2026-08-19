import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { apiError } from '@/lib/api-error';
import { probeOpenRouterKey } from '@/lib/ai/openrouter-probe';
import { isValidApiKeyFormat } from '@/lib/ai/onboarding';
import { hasMyAiKey, saveMyAiKey, clearMyAiKey } from '@/lib/ai/key-store';
import { resolveWelcomeCompleted } from '@/lib/r1/guard';
import { createServerSupabaseClient } from '@/lib/supabase/server';

// Shown on every failure path — upstream provider errors are NEVER surfaced.
const CONNECT_ERROR =
  'Unable to connect. Please check your API key and try again.';

/**
 * Connect AI onboarding endpoint (authenticated students).
 *
 *   POST { apiKey }     → probe OpenRouter, on success store the key server-side
 *                         (user_ai_keys via SECURITY DEFINER RPC keyed to the
 *                         authenticated session) and return the user's R1
 *                         welcome state so the UI can route onward.
 *   POST { check: true } → { connected } — presence only, never the key.
 *   POST { clear: true } → disconnect (delete the caller's own key).
 *
 * The key never appears in URLs, logs, analytics or client bundles; the route
 * returns no key material and never echoes upstream error bodies.
 */
export async function POST(req: NextRequest) {
  // CSRF: reject cross-site requests before any work happens.
  const csrf = originGuard(req);
  if (csrf) return csrf;

  // Server-side identity: the key is owned by the AUTHENTICATED user only —
  // a client-supplied user_id is never accepted.
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  // Bounded probe throughput: prevents quota burn / oracle abuse.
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
      return NextResponse.json({ connected: await hasMyAiKey() });
    }

    if (body?.clear === true) {
      const cleared = await clearMyAiKey();
      if (!cleared) {
        return NextResponse.json({ error: CONNECT_ERROR }, { status: 500 });
      }
      return NextResponse.json({ connected: false, cleared: true });
    }

    const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
    if (!isValidApiKeyFormat(apiKey)) {
      return NextResponse.json({ error: CONNECT_ERROR }, { status: 400 });
    }

    // Probe OpenRouter (sanitized — upstream detail never reaches the client).
    const { ok } = await probeOpenRouterKey(apiKey);
    if (!ok) {
      return NextResponse.json({ error: CONNECT_ERROR }, { status: 400 });
    }

    const saved = await saveMyAiKey(apiKey);
    if (!saved) {
      // The real RPC failure is logged by saveMyAiKey (server-side only);
      // the client still gets the generic, key-free message.
      console.error('[ai-connect] saveMyAiKey failed — connect rejected.');
      return NextResponse.json({ error: CONNECT_ERROR }, { status: 500 });
    }
    console.log(`[ai-connect] key saved for user ${auth.user.id} (no key material logged).`);

    // R1 welcome state lets the UI route to the Welcome Experience for
    // first-time students or straight back into the app for returning ones.
    const onboarded =
      (await resolveWelcomeCompleted(auth.user.id, createServerSupabaseClient())) === true;

    return NextResponse.json({ connected: true, onboarded });
  } catch (err) {
    return apiError(err, CONNECT_ERROR);
  }
}