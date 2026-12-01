import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getVerifiedUser } from '@/lib/auth/rbac';
import {
  resolveWelcomeCompleted,
  WELCOME_REQUIRED_MESSAGE,
} from '@/lib/r1/guard';

/**
 * Server-only helpers for the mandatory R1 Welcome gate.
 *
 * `requireWelcomeCompleted` is the API-route guard: normal application APIs
 * must reject requests from users who have not completed the Welcome
 * Experience (defence in depth — even if the client-side gate and the
 * middleware are bypassed, the APIs refuse to serve un-onboarded users).
 * Welcome/assessment APIs deliberately do NOT use this guard so the
 * onboarding flow itself can always finish.
 *
 *   const welcome = await requireWelcomeCompleted(user?.id);
 *   if (!welcome.ok) return welcome.response;
 */

export type WelcomeGuardResult =
  | { ok: true }
  | { ok: false; response: NextResponse };

export async function requireWelcomeCompleted(
  userId?: string
): Promise<WelcomeGuardResult> {
  const supabase = createServerSupabaseClient();
  let uid = userId ?? '';
  if (!uid) {
    // Use the SAME transient-tolerant auth lookup as RBAC routes: a momentary
    // Supabase network blip used to surface as a false "Authentication
    // required." 401 for perfectly authenticated users. A persistent outage
    // is reported honestly as 503 instead.
    const { user, unreachable } = await getVerifiedUser(supabase);
    if (unreachable) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Service temporarily unavailable — please retry' },
          { status: 503 }
        ),
      };
    }
    if (!user) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }),
      };
    }
    uid = user.id;
  }
  const completed = await resolveWelcomeCompleted(uid, supabase);
  if (completed === false) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: WELCOME_REQUIRED_MESSAGE, code: 'welcome_required' },
        { status: 403 }
      ),
    };
  }
  return { ok: true };
}