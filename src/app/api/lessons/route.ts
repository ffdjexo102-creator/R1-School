import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { AiLesson } from '@/lib/lessons/types';
import { resolveWelcomeCompleted, WELCOME_REQUIRED_MESSAGE } from '@/lib/r1/guard';
import { getUserEntitlement } from '@/lib/plans/entitlements';
import { PLANS } from '@/lib/plans/config';

export const runtime = 'nodejs';

/**
 * Instant lesson creation — NO LLM call. The blueprint (and therefore the
 * actual plan) is created later, when the student OPENS the lesson, so the
 * search result card appears immediately.
 */
const MAX_TOPIC_CHARS = 120;
const MAX_SUBJECT_CHARS = 60;

export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const supabase = createServerSupabaseClient();
    const getUserResult = await supabase.auth.getUser();
    const gErr: any = (getUserResult as any).error;
    if (gErr && gErr.name === 'AuthRetryableFetchError' && gErr.status === 0) {
      console.warn('[lessons] Supabase Auth endpoint temporarily unreachable — returning 503');
      return NextResponse.json({ error: 'Service temporarily unavailable — please retry' }, { status: 503 });
    }
    const user = getUserResult.data.user;
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const welcome = await resolveWelcomeCompleted(user.id, supabase);
    if (welcome === false) {
      return NextResponse.json({ error: WELCOME_REQUIRED_MESSAGE }, { status: 403 });
    }

    // Entitlement check — server-side source of truth, launch trial overlay included
    const entitlement = await getUserEntitlement(user.id, supabase);
    const planLimits = PLANS[entitlement.effectivePlan].limits;
    if (planLimits.lessonsPerMonth !== null) {
      try {
        const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
        const { count, error } = await supabase
          .from('ai_lessons')
          .select('id', { count: 'exact', head: true })
          .eq('creator_id', user.id)
          .gte('created_at', monthStart);
        if (!error && typeof count === 'number' && count >= planLimits.lessonsPerMonth) {
          return NextResponse.json(
            { error: `Plan limit reached: ${planLimits.lessonsPerMonth} lessons per month for ${entitlement.effectivePlan}. Upgrade to create more.` },
            { status: 403 }
          );
        }
      } catch {
        // Non-blocking on count failure
      }
    }

    const body = await req.json();
    const topic = String(body.topic || '').trim();
    if (!topic) {
      return NextResponse.json({ error: 'Please enter a topic to search.' }, { status: 400 });
    }
    if (topic.length > MAX_TOPIC_CHARS) {
      return NextResponse.json(
        { error: `Topic is too long (max ${MAX_TOPIC_CHARS} characters).` },
        { status: 400 },
      );
    }

    const title = topic
      .split(/\s+/)
      .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
      .join(' ');

    // Coerce + bound every field BEFORE the DB; NaN levels must never reach
    // the row (PostgREST would turn them into storaged JSON anyway).
    const rawLevel = Math.floor(Number(body.level ?? 1));
    const level = Number.isFinite(rawLevel) ? Math.max(1, Math.min(16, rawLevel)) : 1;
    const subject = String(body.subject || '')
      .trim()
      .slice(0, MAX_SUBJECT_CHARS) || 'General';
    const stage = /^Stage [1-4]$/.test(String(body.stage || ''))
      ? String(body.stage)
      : 'Stage 1';
    const language = /^(en|ar|fr)$/.test(String(body.language || ''))
      ? String(body.language)
      : 'en';

    // Personalization: prefer explicit request fields, otherwise fall back to
    // the learner's Welcome profile (education_level etc.) if available.
    let education_level: string | null = null;
    let specialization: string | null = null;
    let academic_year: string | null = null;
    const eduRaw = String(body.educationLevel || body.education_level || '').trim();
    if (['primary','middle','secondary','baccalaureate','university','other'].includes(eduRaw)) education_level = eduRaw;
    const specRaw = String(body.specialization || '').trim().slice(0, 80);
    if (specRaw) specialization = specRaw;
    const yearRaw = String(body.academicYear || body.academic_year || '').trim();
    if (['1','2','3','4','5','6','master','phd'].includes(yearRaw)) academic_year = yearRaw;

    // Welcome snapshot enrichment: education_* columns revoked from
    // anon/authenticated (20260902000001/00000002). When SUPABASE_SERVICE_ROLE_KEY
    // is present, read directly via service role; otherwise use the self-scoped
    // SECURITY DEFINER RPC `get_my_welcome_profile` (20261110000001).
    if (!education_level || !specialization || !academic_year) {
      try {
        let prof: Record<string, unknown> | null = null;
        if (!process.env.SUPABASE_SERVICE_ROLE_KEY && typeof (supabase as any).rpc === 'function') {
          const { data: rpcRows, error: rpcError } = await (supabase as any).rpc('get_my_welcome_profile');
          if (rpcError) {
            console.warn('[lessons] Welcome profile RPC enrichment failed', rpcError.code ?? rpcError.message);
          } else if (Array.isArray(rpcRows) && rpcRows[0]) {
            prof = rpcRows[0];
          } else if (rpcRows && !Array.isArray(rpcRows)) {
            prof = rpcRows;
          }
        } else {
          const svc = createServiceSupabaseClient();
          const { data: svcProf, error: profError } = await (svc as any)
            .from('profiles')
            .select('education_level, education_specialization, academic_year')
            .eq('id', user.id)
            .maybeSingle();
          if (profError) {
            console.warn('[lessons] Welcome profile enrichment failed', profError.code ?? profError.message);
          } else {
            prof = svcProf;
          }
        }
        if (prof) {
          if (!education_level && prof.education_level) education_level = prof.education_level as string;
          if (!specialization && (prof as any).education_specialization) specialization = (prof as any).education_specialization as string;
          if (!academic_year && (prof as any).academic_year) academic_year = (prof as any).academic_year as string;
        }
      } catch (err) {
        console.warn('[lessons] Welcome profile enrichment threw', err instanceof Error ? err.message : err);
      }
    }

    const baseRow: Record<string, unknown> = {
      creator_id: user.id,
      title,
      subject,
      stage,
      level,
      language,
      blueprint: [],
      status: 'planning',
    };
    // Only include new columns if we have values (keeps old DBs compatible)
    if (education_level) (baseRow as any).education_level = education_level;
    if (specialization) (baseRow as any).specialization = specialization;
    if (academic_year) (baseRow as any).academic_year = academic_year;

    let lesson: any = null;
    let insertError: any = null;
    {
      const res = await supabase.from('ai_lessons').insert(baseRow as any).select().single();
      lesson = res.data; insertError = res.error;
      // Graceful fallback if columns not yet migrated (42703 / PGRST204)
      if (insertError && ['42703','PGRST204','PGRST205'].includes(String(insertError.code))) {
        const fallback = await supabase.from('ai_lessons').insert({
          creator_id: user.id, title, subject, stage, level, language, blueprint: [], status: 'planning',
        } as any).select().single();
        lesson = fallback.data; insertError = fallback.error;
      }
    }
    if (insertError) throw insertError;

    return NextResponse.json({ lesson: lesson as AiLesson });
  } catch (err: any) {
    console.error('[lessons:create]', err);
    return NextResponse.json(
      { error: 'Could not create the lesson. Please try again.' },
      { status: 500 },
    );
  }
}