import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { computeDomainCoverage } from '@/lib/r1/domains/coverage';
import { pickCanonicalDomainRows } from '@/lib/r1/domains/identity';
import { r1TablesAvailable } from '@/lib/r1/engine';
import { apiError } from '@/lib/api-error';

export const runtime = 'nodejs';

/**
 * GET /api/r1/domains — available domains for the diagnostic.
 * `assessment_coverage` is COMPUTED from actual question/skill records
 * (spec §18.x.DOMAIN), never from a manually chosen boolean, so the client
 * can honestly show which domains can run a real diagnostic today.
 *
 * Canonical identity is enforced HERE: duplicate r1_domains rows for the
 * same canonical slug (legacy partial-migration states) are collapsed to ONE
 * entry — the row whose computed coverage is the highest — so the client can
 * never render the same domain twice under different states.
 */
export async function GET() {
  try {
    if (!(await r1TablesAvailable())) {
      return NextResponse.json(
        { error: 'R1 engine not configured yet. Run migration 20260814000001.' },
        { status: 503 }
      );
    }
    const supabase = createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { data, error } = await supabase.from('r1_domains').select('*').order('slug');
    if (error) return apiError(error, 'Failed to list domains');

    const withCoverage = await Promise.all(
      (data ?? []).map(async (d) => {
        const coverage = await computeDomainCoverage(supabase, d.id);
        return { ...d, assessment_coverage: coverage.status, coverage };
      })
    );

    // ONE canonical slug → ONE domain row → ONE state (highest coverage wins).
    const domains = pickCanonicalDomainRows(withCoverage);

    return NextResponse.json({ domains });
  } catch (err) {
    return apiError(err, 'Failed to list domains');
  }
}