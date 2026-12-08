import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { isRetryableSupabaseError, SUPABASE_RETRY_DELAY_MS, sleep } from '@/lib/supabase/retry';
import { getVerifiedUser } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { apiError } from '@/lib/api-error';
import { r1TablesAvailable } from '@/lib/r1/engine';

export const runtime = 'nodejs';

const AnswerSchema = z.object({
  questionId: z.string(),
  // P2 F-10: strict answer types — replaces previous z.any()
  // multiple_choice/passage: number 0..3 | ordering: string[] ids | matching: {leftId,rightId}[]
  selected: z.union([
    z.number().int().min(0).max(10),
    z.array(z.string().trim().min(1).max(20)).min(2).max(6),
    z.array(z.object({ leftId: z.string().trim().min(1).max(20), rightId: z.string().trim().min(1).max(20) })).min(2).max(10),
    z.string().trim().min(1).max(500), // fallback for text/numeric answer_key types
  ]),
  correct: z.boolean(),
  subject: z.string(),
});

const MCQuestionPersistSchema = z.object({
  id: z.string(),
  subject: z.string(),
  topic: z.string().optional(),
  difficulty: z.number().int().min(1).max(5),
  question_type: z.enum(['multiple_choice', 'passage']),
  prompt: z.string(),
  passage: z.string().optional().nullable(),
  options: z.array(z.string()).length(4),
  correct_answer: z.number().int().min(0).max(3),
  explanation: z.string(),
});

const OrderingQuestionPersistSchema = z.object({
  id: z.string(),
  subject: z.string(),
  topic: z.string().optional(),
  difficulty: z.number().int().min(1).max(5),
  question_type: z.literal('ordering'),
  prompt: z.string(),
  items: z.array(z.object({ id: z.string(), text: z.string() })).min(3).max(6),
  correct_order: z.array(z.string()).min(3).max(6),
  explanation: z.string(),
});

const MatchingQuestionPersistSchema = z.object({
  id: z.string(),
  subject: z.string(),
  topic: z.string().optional(),
  difficulty: z.number().int().min(1).max(5),
  question_type: z.literal('matching'),
  prompt: z.string(),
  left_items: z.array(z.object({ id: z.string(), text: z.string() })).min(2).max(5),
  right_items: z.array(z.object({ id: z.string(), text: z.string() })).min(2).max(5),
  correct_pairs: z.array(z.object({ leftId: z.string(), rightId: z.string() })).min(2).max(5),
  explanation: z.string(),
});

const PersistedQuestionSchema = z.discriminatedUnion('question_type', [
  MCQuestionPersistSchema,
  OrderingQuestionPersistSchema,
  MatchingQuestionPersistSchema,
]);

const CompleteSchema = z.object({
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60),
  educationLevel: z.enum(['primary', 'middle', 'secondary', 'baccalaureate', 'university', 'other']),
  specialization: z.string().trim().max(80).optional().nullable(),
  academicYear: z.string().trim().max(20).optional().nullable(),
  questions: z.array(PersistedQuestionSchema).min(1).max(20),
  answers: z.array(AnswerSchema).min(1).max(20),
  // P1-04: provenance of the assessment (gemini vs fallback)
  source: z.enum(['gemini', 'fallback']).optional(),
  insufficient_evidence: z.boolean().optional(),
  reason: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const supabase = createServerSupabaseClient();
    // Transient-tolerant auth lookup (same convention as RBAC routes): a
    // momentary Supabase network blip must not read as "Unauthorized".
    const { user, unreachable } = await getVerifiedUser(supabase);
    if (unreachable) {
      console.warn('[welcome/complete] Supabase Auth endpoint temporarily unreachable — returning 503');
      return NextResponse.json({ error: 'Service temporarily unavailable — please retry' }, { status: 503 });
    }
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const limited = await rateLimit({
      request: req,
      namespace: 'welcome-complete',
      limit: 10,
      windowMs: 60_000,
      userId: user.id,
    });
    if (limited.response) return limited.response;

    const body = await req.json().catch(() => ({}));
    const parsed = CompleteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid payload', details: parsed.error.flatten() }, { status: 400 });
    }
    const data = parsed.data;

    // Calculate score per subject for result personalization
    const total = data.answers.length;
    const correct = data.answers.filter((a) => a.correct).length;
    const scorePct = Math.round((correct / total) * 100);

    const bySubject = new Map<string, { total: number; correct: number }>();
    for (const a of data.answers) {
      const entry = bySubject.get(a.subject) ?? { total: 0, correct: 0 };
      entry.total += 1;
      if (a.correct) entry.correct += 1;
      bySubject.set(a.subject, entry);
    }
    const subjectBreakdown = [...bySubject.entries()].map(([subject, v]) => ({
      subject,
      total: v.total,
      correct: v.correct,
      pct: Math.round((v.correct / v.total) * 100),
    }));
    subjectBreakdown.sort((a, b) => b.pct - a.pct);
    const strongSubjects = subjectBreakdown.filter((s) => s.pct >= 70).map((s) => s.subject);
    const weakSubjects = subjectBreakdown.filter((s) => s.pct < 50).map((s) => s.subject);

    // P1-04: honor insufficient_evidence — do not treat fallback as reliable diagnostic
    const source = data.source ?? 'gemini';
    const insufficientEvidence = data.insufficient_evidence === true || source === 'fallback';

    // Build personalized result narrative (deterministic, based on actual answers)
    let recommendation = '';
    if (insufficientEvidence) {
      // Fallback path — generic, no false confidence in domain mastery
      recommendation = `Offline general placement (${scorePct}%). This was not an AI diagnostic — connect your Gemini key and retry for an accurate specialized placement. R1 will use a conservative starting point and refine as you learn.`;
    } else if (scorePct >= 80) {
      recommendation = `Strong performance overall (${scorePct}%). You're ready for accelerated material in ${strongSubjects.slice(0, 2).join(' and ') || 'your strong areas'} while refining ${weakSubjects[0] ?? 'a few review topics'}.`;
    } else if (scorePct >= 55) {
      recommendation = `Solid foundation (${scorePct}%). Focus next on ${weakSubjects.slice(0, 2).join(' and ') || 'practice and review'} — R1 will set your Stage to consolidate those areas first.`;
    } else {
      recommendation = `Foundational level identified (${scorePct}%). R1 will start with core concepts in ${weakSubjects.slice(0, 2).join(' and ') || 'key subjects'} and build progressively.`;
    }

    const welcomeSnapshot = {
      educationLevel: data.educationLevel,
      specialization: data.specialization ?? null,
      academicYear: data.academicYear ?? null,
      questions: data.questions,
      answers: data.answers,
      scoredAt: new Date().toISOString(),
      score: { total, correct, pct: scorePct, breakdown: subjectBreakdown },
      strongSubjects: insufficientEvidence ? [] : strongSubjects,
      weakSubjects: insufficientEvidence ? [] : weakSubjects,
      recommendation,
      source,
      insufficient_evidence: insufficientEvidence,
      reason: data.reason ?? null,
    };

    // Determine declared_stage hint for legacy R1 engine compatibility
    const stageMap: Record<string, number | null> = {
      primary: 1,
      middle: 1,
      secondary: 2,
      baccalaureate: 2,
      university: 3,
      other: null,
    };
    const declaredStage = stageMap[data.educationLevel] ?? null;

    // Persist to profiles — privileged server-side write scoped to the verified
    // user.id (never a client-supplied ID).
    //
    // Why service-role on Web: 20260815000003 (ME-11) revoked direct UPDATE on
    // r1_onboarded / r1_onboarded_at and integrity columns from anon/authenticated.
    // On Web (when SUPABASE_SERVICE_ROLE_KEY is absent outside desktop), fail
    // closed so a misconfigured cloud deployment never writes as authenticated.
    // On R1 University Desktop (`R1_DESKTOP === '1'`), invoke the hardened
    // self-scoped SECURITY DEFINER RPC `submit_my_welcome_onboarding`, which
    // validates non-empty assessment inputs and recomputes the score in SQL.
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      if (process.env.R1_DESKTOP === '1' && typeof (supabase as any).rpc === 'function') {
        const rpcArgs = {
          p_first_name: data.firstName,
          p_last_name: data.lastName,
          p_education_level: data.educationLevel,
          p_specialization: data.specialization ?? null,
          p_academic_year: data.academicYear ?? null,
          p_questions: data.questions,
          p_answers: data.answers,
          p_source: source,
          p_insufficient_evidence: insufficientEvidence,
          p_reason: data.reason ?? null,
          p_recommendation: recommendation,
        };
        const runRpc = async () => {
          try {
            const { error } = await (supabase as any).rpc('submit_my_welcome_onboarding', rpcArgs);
            return error;
          } catch (e) {
            return e;
          }
        };
        let rpcError: any = await runRpc();
        if (rpcError && isRetryableSupabaseError(rpcError)) {
          await sleep(SUPABASE_RETRY_DELAY_MS);
          rpcError = await runRpc();
        }
        if (rpcError) {
          console.error('[welcome/complete] desktop onboarding RPC failed:', rpcError);
          const missingFn = ['PGRST202', '42883'].includes(String(rpcError?.code ?? ''));
          return NextResponse.json(
            {
              error: missingFn
                ? 'Onboarding service update is required on the database. Contact support or retry shortly.'
                : 'Failed to save welcome completion',
            },
            { status: missingFn ? 503 : 500 },
          );
        }
        return NextResponse.json({
          ok: true,
          score: { total, correct, pct: scorePct },
          breakdown: subjectBreakdown,
          strongSubjects,
          weakSubjects,
          recommendation,
        });
      }
      console.error(
        '[welcome/complete] SUPABASE_SERVICE_ROLE_KEY is not configured; refusing to write welcome completion with the authenticated role.',
      );
      return NextResponse.json(
        { error: 'Service temporarily unavailable — please retry' },
        { status: 503 },
      );
    }

    const displayName = `${data.firstName} ${data.lastName}`.trim();

    const fullUpdate: Record<string, unknown> = {
      display_name: displayName,
      first_name: data.firstName,
      last_name: data.lastName,
      education_level: data.educationLevel,
      education_specialization: data.specialization ?? null,
      academic_year: data.academicYear ?? null,
      welcome_assessment: welcomeSnapshot,
      r1_onboarded: true,
      r1_onboarded_at: new Date().toISOString(),
    };
    if (declaredStage !== null) {
      fullUpdate.declared_stage = declaredStage;
      fullUpdate.declared_stage_at = new Date().toISOString();
    }

    // Transient outbound socket blips (fetch failed / UND_ERR_SOCKET) are
    // retried ONCE — a momentary network hiccup must not strand the user on
    // /welcome with no visible error.
    const service = createServiceSupabaseClient();
    const runFullUpdate = async () => {
      try {
        const { error } = await service.from('profiles').update(fullUpdate).eq('id', user.id);
        return error;
      } catch (e) {
        return e;
      }
    };
    let updateError: any = await runFullUpdate();
    if (updateError && isRetryableSupabaseError(updateError)) {
      await sleep(SUPABASE_RETRY_DELAY_MS);
      updateError = await runFullUpdate();
    }

    // If columns missing (42703 / PGRST204 / PGRST205), retry with minimal known-good columns
    if (updateError && ['42703', 'PGRST204', 'PGRST205'].includes(String((updateError as any).code))) {
      const minimal: Record<string, unknown> = {
        r1_onboarded: true,
        r1_onboarded_at: new Date().toISOString(),
        welcome_assessment: welcomeSnapshot,
      };
      const runMinimalUpdate = async () => {
        try {
          const { error } = await service
            .from('profiles')
            .update({ ...minimal, display_name: displayName })
            .eq('id', user.id);
          return error;
        } catch (e) {
          return e;
        }
      };
      let minimalError: any = await runMinimalUpdate();
      if (minimalError && isRetryableSupabaseError(minimalError)) {
        await sleep(SUPABASE_RETRY_DELAY_MS);
        minimalError = await runMinimalUpdate();
      }
      if (minimalError) {
        console.error('[welcome/complete] profile update failed (minimal):', minimalError);
        return NextResponse.json({ error: 'Failed to save welcome completion' }, { status: 500 });
      }
      if (declaredStage !== null) {
        try {
          await service
            .from('profiles')
            .update({ declared_stage: declaredStage, declared_stage_at: new Date().toISOString() })
            .eq('id', user.id);
        } catch {}
      }
    } else if (updateError) {
      console.error('[welcome/complete] profile update failed:', updateError);
      return NextResponse.json({ error: 'Failed to save welcome completion' }, { status: 500 });
    }

    // Optionally also persist to R1 tables if available (create a learner profile entry)
    // This keeps the progression engine aware that onboarding happened, without fabricating placements.
    try {
      if (await r1TablesAvailable()) {
        // No-op for now: R1 deterministic placement will be created on first real diagnostic.
        // We just ensure the diagnostics JSON is not wiped.
      }
    } catch {}

    return NextResponse.json({
      ok: true,
      score: { total, correct, pct: scorePct },
      breakdown: subjectBreakdown,
      strongSubjects,
      weakSubjects,
      recommendation,
    });
  } catch (err) {
    return apiError(err, 'Failed to complete welcome');
  }
}
