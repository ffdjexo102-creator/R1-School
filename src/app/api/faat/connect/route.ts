import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { hasMyFaatKey, saveMyFaatKey, clearMyFaatKey } from '@/lib/faat/key-store';

export const runtime = 'nodejs';

const INVALID_KEY_MSG = 'Invalid API key format.';

function isValidFaatKeyFormat(key: string): boolean {
  const t = key.trim();
  return t.length >= 15 && t.length <= 500;
}

/**
 * FAAT connect — OpenCode Zen per-user credential
 *   POST { check: true } → { connected }
 *   POST { clear: true } → disconnect
 *   POST { apiKey }      → validate format → save → { connected: true }
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'faat-connect',
    limit: 12,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  try {
    const body = await req.json().catch(() => ({}));

    if (body?.check === true) {
      return NextResponse.json({ connected: await hasMyFaatKey() });
    }

    if (body?.clear === true) {
      const cleared = await clearMyFaatKey();
      if (!cleared) return NextResponse.json({ error: 'Failed to disconnect.' }, { status: 500 });
      return NextResponse.json({ connected: false, cleared: true });
    }

    const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
    if (!isValidFaatKeyFormat(apiKey)) {
      return NextResponse.json({ error: INVALID_KEY_MSG, code: 'invalid_key' }, { status: 400 });
    }

    // Optional: probe Zen endpoint to verify key (best-effort, no hard failure on network)
    // We do a lightweight HEAD to the Zen models endpoint with the key as Bearer.
    // If it returns 401/403 we reject; otherwise we store.
    try {
      const probe = await fetch('https://opencode.ai/zen/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(5000),
      }).catch(() => null);
      if (probe && (probe.status === 401 || probe.status === 403)) {
        return NextResponse.json({ error: 'Invalid OpenCode Zen API key.', code: 'unauthorized' }, { status: 401 });
      }
    } catch {
      // Network probe failure is not fatal — store the key anyway if format is valid
    }

    const saved = await saveMyFaatKey(apiKey);
    if (!saved) {
      console.error('[faat-connect] saveMyFaatKey failed');
      return NextResponse.json({ error: 'Server-side connection problem. Please try again shortly.', code: 'DATABASE_RPC_ERROR' }, { status: 500 });
    }

    return NextResponse.json({ connected: true });
  } catch (err) {
    console.error('[faat-connect] error', err);
    return NextResponse.json({ error: 'Unable to connect. Please try again.' }, { status: 500 });
  }
}
