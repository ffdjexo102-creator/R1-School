import { NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { apiError } from '@/lib/api-error';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/r1/welcome/status — welcome profile snapshot for the dashboard.
 * Authoritative read path for the Dashboard. Uses the authenticated session
 * to verify identity (via createServerSupabaseClient auth), then reads ONLY
 * the current user's row via a service-role client scoped to auth.uid().
 * No client-supplied user ID is trusted, no data is placed in URLs/storage,
 * and broad anon/authenticated SELECT grants on welcome columns are not
 * required (and must remain revoked).
 */
export async function GET() {
  try {
    const supabase = createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // Privileged read — service role bypasses column-level grants but is still
    // scoped to the verified user.id (never a client-supplied ID).
    const service = createServiceSupabaseClient();
    const { data, error } = await service
      .from('profiles')
      .select('first_name, last_name, education_level, education_specialization, academic_year, welcome_assessment, display_name, r1_onboarded')
      .eq('id', user.id)
      .maybeSingle();

    if (error) {
      // Graceful degradation if columns missing (pre-migration). PH25: the
      // raw PostgREST message stays server-side — the client only learns
      // that no welcome snapshot is available.
      console.error('[r1:welcome:status] profiles read failed:', error);
      return NextResponse.json({ welcome: null }, { status: 200 });
    }

    if (!data) return NextResponse.json({ welcome: null });

    const wa = (data as any).welcome_assessment as Record<string, unknown> | null;
    const hasAssessment = wa && typeof wa === 'object' && Object.keys(wa).length > 0 && (wa as any).score != null;

    return NextResponse.json({
      welcome: {
        firstName: (data as any).first_name ?? null,
        lastName: (data as any).last_name ?? null,
        displayName: (data as any).display_name ?? null,
        educationLevel: (data as any).education_level ?? null,
        specialization: (data as any).education_specialization ?? null,
        academicYear: (data as any).academic_year ?? null,
        assessment: hasAssessment ? wa : null,
        onboarded: (data as any).r1_onboarded === true,
      },
    });
  } catch (err) {
    return apiError(err, 'Failed to load welcome status');
  }
}
