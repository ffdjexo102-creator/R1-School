import { NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { getVerifiedUser } from '@/lib/auth/rbac';
import { isRetryableSupabaseError, SUPABASE_RETRY_DELAY_MS, sleep } from '@/lib/supabase/retry';
import { apiError } from '@/lib/api-error';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/r1/welcome/status — welcome profile snapshot for the dashboard.
 *
 * Authoritative read path. The session is verified first; the row is then read
 * through the self-scoped SECURITY DEFINER RPC `get_my_welcome_profile()`,
 * which derives the owner from auth.uid() and returns only the caller's own
 * welcome columns. No client-supplied user ID is trusted, no data is placed in
 * URLs/storage, and broad anon/authenticated SELECT grants on the private
 * welcome columns remain revoked.
 *
 * Why an RPC instead of the service-role client:
 *   - `createServiceSupabaseClient()` silently falls back to the cookie-
 *     authenticated client when SUPABASE_SERVICE_ROLE_KEY is absent. The
 *     fallback then runs as `authenticated`, which intentionally has no table-
 *     level SELECT on profiles, and PostgreSQL answers 42501.
 *   - The RPC works with the normal authenticated client because the database
 *     enforces the ownership scope itself. It needs no service key and cannot
 *     read another user's row.
 *
 * A service-role read remains only as a rolling-deploy fallback for
 * environments where this migration has not been applied yet. It is used only
 * when the key is actually configured — never as a silent privilege downgrade.
 */

const WELCOME_COLUMNS =
  'first_name, last_name, education_level, education_specialization, academic_year, welcome_assessment, display_name, r1_onboarded';

interface WelcomeRow {
  first_name: string | null;
  last_name: string | null;
  education_level: string | null;
  education_specialization: string | null;
  academic_year: string | null;
  welcome_assessment: Record<string, unknown> | null;
  display_name: string | null;
  r1_onboarded: boolean | null;
}

function errorField(error: unknown, field: 'code' | 'message' | 'status' | 'hint'): unknown {
  if (!error || typeof error !== 'object') return undefined;
  return (error as Record<string, unknown>)[field];
}

function isMissingRpc(error: unknown): boolean {
  const code = String(errorField(error, 'code') ?? '');
  if (code === 'PGRST202' || code === '42883') return true;
  return /could not find the function|function .* does not exist/i.test(
    String(errorField(error, 'message') ?? ''),
  );
}

function isPermissionFailure(error: unknown): boolean {
  return (
    String(errorField(error, 'code') ?? '') === '42501' ||
    Number(errorField(error, 'status')) === 403 ||
    /permission denied/i.test(String(errorField(error, 'message') ?? ''))
  );
}

function logReadFailure(stage: string, error: unknown): void {
  const code = String(errorField(error, 'code') ?? 'unknown');
  const status = errorField(error, 'status');
  const message = String(errorField(error, 'message') ?? 'unknown error');
  const hint = errorField(error, 'hint');
  console.error(
    `[r1:welcome:status] ${stage} failed code=${code} status=${status ?? 'n/a'}: ${message}` +
      (hint ? ` (hint: ${String(hint)})` : ''),
  );
}

function firstRow(data: unknown): WelcomeRow | null {
  if (Array.isArray(data)) return (data[0] as WelcomeRow | undefined) ?? null;
  if (data && typeof data === 'object') return data as WelcomeRow;
  return null;
}

function toWelcome(row: WelcomeRow | null) {
  if (!row) return null;
  const wa = row.welcome_assessment;
  const hasAssessment =
    wa && typeof wa === 'object' && Object.keys(wa).length > 0 && (wa as { score?: unknown }).score != null;

  return {
    firstName: row.first_name ?? null,
    lastName: row.last_name ?? null,
    displayName: row.display_name ?? null,
    educationLevel: row.education_level ?? null,
    specialization: row.education_specialization ?? null,
    academicYear: row.academic_year ?? null,
    assessment: hasAssessment ? wa : null,
    onboarded: row.r1_onboarded === true,
  };
}

/** Retry one transient network blip, mirroring the rest of the codebase. */
async function withOneRetry<T extends { error?: unknown }>(run: () => PromiseLike<T>): Promise<T> {
  const first = await run();
  if (first && isRetryableSupabaseError(first.error)) {
    await sleep(SUPABASE_RETRY_DELAY_MS);
    return run();
  }
  return first;
}

export async function GET() {
  try {
    const supabase = createServerSupabaseClient();
    const { user, unreachable } = await getVerifiedUser(supabase);
    if (unreachable) {
      return NextResponse.json(
        { error: 'Service temporarily unavailable — please retry' },
        { status: 503 },
      );
    }
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // Preferred path: the database scopes the read to auth.uid() itself.
    const rpc = (await withOneRetry(() =>
      supabase.rpc('get_my_welcome_profile' as any),
    )) as unknown as { data: unknown; error: unknown };
    if (!rpc.error) {
      return NextResponse.json({ welcome: toWelcome(firstRow(rpc.data)) });
    }

    // Rolling deploy: only an actually-configured service role may stand in
    // for the not-yet-applied RPC. Never fall back to the authenticated role
    // for columns it is intentionally denied.
    if (isMissingRpc(rpc.error)) {
      if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
        logReadFailure(
          'get_my_welcome_profile RPC missing and SUPABASE_SERVICE_ROLE_KEY is not configured',
          rpc.error,
        );
        return NextResponse.json(
          {
            error: 'Welcome status is temporarily unavailable.',
            code: 'welcome_unavailable',
          },
          { status: 503 },
        );
      }

      const service = createServiceSupabaseClient();
      const fallback = (await withOneRetry(() =>
        service
          .from('profiles')
          .select(WELCOME_COLUMNS)
          .eq('id', user.id)
          .maybeSingle(),
      )) as unknown as { data: unknown; error: unknown };
      if (fallback.error) {
        logReadFailure('profiles fallback read', fallback.error);
        return NextResponse.json(
          { error: 'Failed to load welcome status.', code: 'welcome_read_failed' },
          { status: isPermissionFailure(fallback.error) ? 503 : 500 },
        );
      }
      return NextResponse.json({ welcome: toWelcome((fallback.data as WelcomeRow | null) ?? null) });
    }

    // A real failure is never masked as "no welcome snapshot". The client gets
    // a stable JSON error; the server log keeps the PostgREST code/message.
    logReadFailure('get_my_welcome_profile', rpc.error);
    return NextResponse.json(
      { error: 'Failed to load welcome status.', code: 'welcome_read_failed' },
      { status: isPermissionFailure(rpc.error) ? 503 : 500 },
    );
  } catch (err) {
    return apiError(err, 'Failed to load welcome status');
  }
}
