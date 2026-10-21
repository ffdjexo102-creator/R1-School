import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { apiError } from '@/lib/api-error';
import { stripQuestionForClient } from '@/lib/r1/assessment/integrity';
import {
  fetchDomainBySlug,
  fetchDomainLevels,
  fetchDomainQuestions,
  fetchDomainSkills,
  fetchDomainStages,
  r1TablesAvailable,
} from '@/lib/r1/engine';

export const runtime = 'nodejs';

/**
 * GET /api/r1/domains/[slug] — full diagnostic package for one domain.
 * Questions are stripped of the canonical answer/explanation: the client
 * never sees the answer key.
 */
export async function GET(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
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

    const domain = await fetchDomainBySlug(params.slug);
    if (!domain) return NextResponse.json({ error: 'Domain not found' }, { status: 404 });

    const [questions, skills, stages, levels] = await Promise.all([
      fetchDomainQuestions(domain.id),
      fetchDomainSkills(domain.id),
      fetchDomainStages(domain.id),
      fetchDomainLevels(domain.id),
    ]);

    return NextResponse.json({
      domain,
      questions: questions.map(stripQuestionForClient),
      skills,
      stages,
      levels,
    });
  } catch (err) {
    return apiError(err, 'Failed to load domain');
  }
}