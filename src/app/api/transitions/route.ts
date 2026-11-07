import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { getTransition, listTransitions, planTransitionCommands, previewTransition } from '@/lib/transitions/transitions';

export const runtime = 'nodejs';

/** GET /api/transitions?category=&compat= — discovery. */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const url = new URL(req.url);
  const category = url.searchParams.get('category') as 'subtle' | 'exciting' | 'dynamic' | null;
  const compat = (['native', 'approximated'] as const).includes(url.searchParams.get('compat') as never)
    ? (url.searchParams.get('compat') as 'native' | 'approximated')
    : null;
  const items = listTransitions({
    ...(category ? { category } : {}),
    ...(compat ? { compat } : {}),
  });
  return NextResponse.json({ transitions: items, count: items.length });
}

/** GET /api/transitions/[id] — single effect info (via ?id= for simplicity). */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'r1-transitions', limit: 60, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const action = body?.action as 'info' | 'preview' | 'plan' | undefined;

  if (action === 'info') {
    const def = getTransition(String(body?.id ?? ''));
    if (!def) return NextResponse.json({ error: 'Unknown transition.' }, { status: 404 });
    return NextResponse.json(def);
  }

  if (action === 'preview') {
    return NextResponse.json(previewTransition(String(body?.id ?? ''), body?.direction));
  }

  if (action === 'plan') {
    const slideIds = Array.isArray(body?.slideIds) ? body.slideIds.filter((x: unknown) => typeof x === 'string') : [];
    if (!slideIds.length) return NextResponse.json({ error: 'slideIds is required.' }, { status: 400 });
    const planned = planTransitionCommands(slideIds, String(body?.id ?? ''), {
      duration: body?.duration,
      direction: body?.direction,
      option: body?.option,
    });
    if (!planned.ok) return NextResponse.json({ error: planned.error }, { status: 422 });
    return NextResponse.json({ commands: planned.commands });
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
}
