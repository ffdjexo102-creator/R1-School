import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { deriveLaunchState } from '@/lib/launch-access/status';
import {
  countActiveLaunchUsers,
  listLaunchAccessAudit,
  readLaunchAccessConfig,
  saveLaunchAccessConfig,
} from '@/lib/launch-access/service';
import { validateLaunchAccessUpdate } from '@/lib/launch-access/validate';

export const runtime = 'nodejs';

/**
 * Admin-only Global Free Launch Access configuration.
 *
 *   GET  /api/admin/launch-access -> derived status + active user count + audit
 *   PUT  /api/admin/launch-access -> validate, persist, audit
 *
 * Authorization lives here (`requireAdmin()`), and the rows themselves are
 * written with the cookie client so `launch_access_config`'s `is_admin()` RLS
 * policies are genuinely exercised: a student calling this endpoint directly
 * gets 403 from the guard and would get zero rows / denied writes underneath
 * it. The admin identity recorded in `updated_by` and the audit trail always
 * comes from the server session, never from the body.
 */

const RATE_LIMIT = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

async function readView() {
  const supabase = createServerSupabaseClient();
  const read = await readLaunchAccessConfig(supabase);
  if (!read.available) return null;

  const now = new Date();
  const [activeUsers, audit] = await Promise.all([
    countActiveLaunchUsers(now),
    listLaunchAccessAudit(5),
  ]);

  return {
    launchAccess: deriveLaunchState(read.config, now),
    activeUsers,
    audit,
  };
}

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const view = await readView();
    if (!view) {
      return NextResponse.json(
        {
          error: 'The launch access system has not been deployed on this database yet.',
          code: 'launch_access_unavailable',
        },
        { status: 503 }
      );
    }
    return NextResponse.json(view);
  } catch (e) {
    console.error('[admin/launch-access] GET failed:', (e as Error)?.message);
    return NextResponse.json({ error: 'Failed to load launch access.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'admin-launch-access-write',
    limit: RATE_LIMIT,
    windowMs: RATE_LIMIT_WINDOW_MS,
    userId: guard.user?.id ?? null,
  });
  if (limited.response) return limited.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = validateLaunchAccessUpdate(body);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: 'Validation failed.', details: parsed.errors },
      { status: 400 }
    );
  }

  try {
    const supabase = createServerSupabaseClient();
    const current = await readLaunchAccessConfig(supabase);
    const saved = await saveLaunchAccessConfig(
      parsed.value,
      guard.user?.id ?? null,
      current.available ? current.config : null,
      supabase
    );

    if (!saved.available) {
      return NextResponse.json(
        {
          error: 'The launch access system has not been deployed on this database yet.',
          code: 'launch_access_unavailable',
        },
        { status: 503 }
      );
    }

    const view = await readView();
    return NextResponse.json(
      view ?? {
        launchAccess: deriveLaunchState(saved.config, new Date()),
        activeUsers: null,
        audit: [],
      }
    );
  } catch (e) {
    console.error('[admin/launch-access] PUT failed:', (e as Error)?.message);
    return NextResponse.json({ error: 'Failed to save launch access.' }, { status: 500 });
  }
}
