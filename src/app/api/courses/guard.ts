// ─── R1 Course Generator: shared route guard ─────────────────────────────────
// Every generation route uses the same preamble as the existing Lessons
// routes: same-origin CSRF check, a verified Supabase user (never the cookie
// contents), the Welcome-completion gate, and a per-user rate limit. No new
// security posture is introduced for the new modes.

import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { resolveWelcomeCompleted, WELCOME_REQUIRED_MESSAGE } from '@/lib/r1/guard';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

export interface Guarded {
  apiKey: string;
}

export async function guard(req: NextRequest, bucket: string, limit: number): Promise<
  { ok: true; value: Guarded } | { ok: false; response: NextResponse }
> {
  const csrf = originGuard(req);
  if (csrf) return { ok: false, response: csrf };

  const supabase = createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  const welcome = await resolveWelcomeCompleted(user.id, supabase);
  if (welcome === false) {
    return {
      ok: false,
      response: NextResponse.json({ error: WELCOME_REQUIRED_MESSAGE }, { status: 403 }),
    };
  }
  const limited = await rateLimit({
    request: req,
    namespace: bucket,
    limit,
    windowMs: 60_000,
    userId: user.id,
  });
  if (limited.response) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Too many requests. Please wait a moment.' },
        { status: 429 },
      ),
    };
  }
  return { ok: true, value: { apiKey: '' } };
}

export function readString(v: unknown, max: number): string {
  return String(v ?? '').trim().slice(0, max);
}

export function fail(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status });
}