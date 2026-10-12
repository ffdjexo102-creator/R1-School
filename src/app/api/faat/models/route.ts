import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { hasMyFaatKey } from '@/lib/faat/key-store';
import { canAccessWorkBeta, WORK_BETA_FORBIDDEN } from '@/lib/beta/beta-access';

export const runtime = 'nodejs';

/**
 * GET /api/faat/models — real OpenCode Zen model catalog (proxied)
 * Requires authenticated user with connected Zen key. Returns the live catalog
 * from https://opencode.ai/zen/v1/models — no hard-coded list.
 */
export async function GET() {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  // Work Mode private Beta — admin-only (403 for students/teachers).
  if (!canAccessWorkBeta(auth.roles)) {
    return NextResponse.json({ error: WORK_BETA_FORBIDDEN.error, code: WORK_BETA_FORBIDDEN.code }, { status: 403 });
  }

  const connected = await hasMyFaatKey();
  if (!connected) {
    return NextResponse.json({ error: 'Not connected. Please connect OpenCode Zen first.', code: 'not_connected' }, { status: 401 });
  }

  try {
    const res = await fetch('https://opencode.ai/zen/v1/models', {
      headers: { Accept: 'application/json' },
      // Cache for 5 minutes to avoid hammering Zen
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.error('[faat/models] Zen fetch failed', res.status, text.slice(0, 200));
      return NextResponse.json({ error: 'Unable to load models from OpenCode Zen.', code: 'upstream_error', status: res.status }, { status: 502 });
    }

    const data = await res.json().catch(() => null);
    // Zen returns { models: [...] } or { data: [...] } — normalize to { models }
    let models: unknown[] = [];
    if (Array.isArray(data)) models = data;
    else if (Array.isArray((data as Record<string, unknown>)?.models)) models = (data as Record<string, unknown>).models as unknown[];
    else if (Array.isArray((data as Record<string, unknown>)?.data)) models = (data as Record<string, unknown>).data as unknown[];
    else if (data && typeof data === 'object') {
      // Fallback: if Zen returns a map, convert to array
      const maybe = data as Record<string, unknown>;
      if (maybe && typeof maybe === 'object') models = Object.values(maybe).flat() as unknown[];
    }

    // Ensure we always return an array, even if upstream shape changes
    if (!Array.isArray(models)) models = [];

    return NextResponse.json({ models, raw: data });
  } catch (err) {
    console.error('[faat/models] error', err);
    return NextResponse.json({ error: 'Unable to load models. Please try again.', code: 'fetch_error' }, { status: 500 });
  }
}
