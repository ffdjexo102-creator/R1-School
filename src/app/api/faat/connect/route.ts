import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { hasMyFaatKey, saveMyFaatKey, clearMyFaatKey } from '@/lib/faat/key-store';
import { verifyZenKey } from '@/lib/work/zen-client';
import { canAccessWorkBeta, WORK_BETA_FORBIDDEN } from '@/lib/beta/beta-access';

export const runtime = 'nodejs';

const INVALID_KEY_MSG = 'Invalid API key format.';

function isValidFaatKeyFormat(key: string): boolean {
  const t = key.trim();
  return t.length >= 15 && t.length <= 500;
}

/**
 * FAAT connect — OpenCode Zen per-user credential (native R1 Work BYOK).
 *   POST { check: true } → { connected }            (server-side presence only)
 *   POST { clear: true } → disconnect
 *   POST { apiKey }      → format check → REAL server-side Zen verification →
 *                          save server-side → { connected: true }
 *
 * Security: auth required, per-user isolation via SECURITY DEFINER RPCs, no
 * key logging, no key in URLs, no key in client responses, fail-closed.
 * A key is stored ONLY after Zen itself accepts it. Network/upstream
 * failures never unlock Work and never store an unverified key.
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  // Work Mode private Beta — the Zen key unlocks Work only, so the
  // connect endpoint is admin-only too (403 for students/teachers).
  if (!canAccessWorkBeta(auth.roles)) {
    return NextResponse.json({ error: WORK_BETA_FORBIDDEN.error, code: WORK_BETA_FORBIDDEN.code }, { status: 403 });
  }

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

    // REAL server-side Zen verification with the candidate key. The key is
    // sent ONLY server → Zen (never echoed back). Invalid → 401. Upstream
    // failure → 502 and nothing is stored (fail closed).
    const verdict = await verifyZenKey(apiKey);
    if (!verdict.ok) {
      if (verdict.code === 'invalid_key') {
        return NextResponse.json({ error: 'Invalid OpenCode Zen API key.', code: 'unauthorized' }, { status: 401 });
      }
      return NextResponse.json({ error: verdict.error, code: 'upstream_error' }, { status: 502 });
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
