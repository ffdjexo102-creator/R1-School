import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import {
  buildBlueprintPrompt,
  generateJson,
  mapLessonGenerationError,
  resolveApiKey,
  validateBlueprint,
} from '@/lib/lessons/llm';
import { AiLesson } from '@/lib/lessons/types';
import { resolveWelcomeCompleted, WELCOME_REQUIRED_MESSAGE } from '@/lib/r1/guard';
import { buildLessonPolicyContext } from '@/lib/r1/learning-policy/db';
import { rateLimit } from '@/lib/rate-limit';
import { resolveRequestModel } from '@/lib/ai/model-selection.server';
import { buildCandidates } from '@/lib/ai/runtime';

export const runtime = 'nodejs';

const LESSON_SELECT =
  'id, creator_id, title, subject, stage, level, language, blueprint, status, created_at, updated_at, education_level, specialization, academic_year';

/**
 * POST /api/lessons/blueprint — generate the lesson blueprint for an
 * EXISTING lesson (created instantly by POST /api/lessons).
 *
 * Idempotent: if the lesson already has a blueprint it is returned as-is —
 * the plan is NEVER regenerated (cost control / never redo work).
 */
export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const supabase = createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const welcome = await resolveWelcomeCompleted(user.id, supabase);
    if (welcome === false) {
      return NextResponse.json({ error: WELCOME_REQUIRED_MESSAGE }, { status: 403 });
    }

    const limited = await rateLimit({
      request: req,
      namespace: 'lessons-blueprint',
      limit: 10,
      windowMs: 60_000,
      userId: user.id,
    });
    if (limited.response) return limited.response;

    const body = await req.json();
    const lessonId = String(body.lessonId || '').trim();
    if (!lessonId) {
      return NextResponse.json({ error: 'Missing lesson id.' }, { status: 400 });
    }

    let lessonRow: any = null;
    {
      const { data, error } = await supabase.from('ai_lessons').select(LESSON_SELECT).eq('id', lessonId).maybeSingle();
      if (error && ['42703','PGRST204','PGRST205'].includes(String((error as any).code))) {
        const fallback = await supabase.from('ai_lessons').select('id, creator_id, title, subject, stage, level, language, blueprint, status, created_at, updated_at').eq('id', lessonId).maybeSingle();
        if (fallback.error) throw fallback.error;
        lessonRow = fallback.data;
      } else {
        if (error) throw error;
        lessonRow = data;
      }
    }
    if (!lessonRow) {
      return NextResponse.json({ error: 'Lesson not found.' }, { status: 404 });
    }

    // Idempotency: an existing blueprint is returned, never regenerated.
    if (Array.isArray(lessonRow.blueprint) && lessonRow.blueprint.length > 0) {
      return NextResponse.json({ lesson: lessonRow as AiLesson, cached: true });
    }

    // Model selection: explicit body.model validated against the caller's
    // available models, else the saved "lesson" preference, else global default.
    const selection = await resolveRequestModel({ feature: 'lesson', requested: body.model });
    if (selection.error) {
      return NextResponse.json({ error: selection.error.message, code: selection.error.code }, { status: selection.error.status });
    }

    const apiKey = await resolveApiKey(body.apiKey);
    const hasGeminiKey = Boolean(apiKey && apiKey.trim().length >= 15 && apiKey.trim().length <= 200);
    if (!hasGeminiKey) {
      // A configured provider connection can run the selected model without a
      // Gemini key — only show the key prompt when nothing is usable at all.
      const plan = await buildCandidates({ modelOverride: selection.model }).catch(() => null);
      const providerReady = Boolean(plan?.configured && plan.candidates.length > 0);
      if (!providerReady) {
        return NextResponse.json(
          { error: 'Please enter your Gemini API key. Get a free key at aistudio.google.com' },
          { status: 401 },
        );
      }
    }

    // Deterministic R1 instructional policy for this learner (never breaks
    // lesson generation if unavailable — the block is simply omitted).
    const policy = await buildLessonPolicyContext(user.id);

    // Enrich with personalization from the lesson row and Welcome profile
    let welcomeFocus: { strong: string[]; weak: string[] } | undefined;
    try {
      const { data: prof } = await supabase.from('profiles').select('welcome_assessment').eq('id', user.id).maybeSingle();
      const wa: any = (prof as any)?.welcome_assessment;
      if (wa && wa.strongSubjects && wa.weakSubjects) {
        welcomeFocus = { strong: (wa.strongSubjects as string[]).slice(0, 3), weak: (wa.weakSubjects as string[]).slice(0, 3) };
      }
    } catch {}

    const ctx = {
      topic: lessonRow.title,
      subject: lessonRow.subject && lessonRow.subject !== 'General' ? lessonRow.subject : undefined,
      stage: lessonRow.stage,
      level: lessonRow.level,
      language: lessonRow.language,
      policy: policy ?? undefined,
      educationLevel: (lessonRow as any).education_level ?? undefined,
      specialization: (lessonRow as any).specialization ?? undefined,
      academicYear: (lessonRow as any).academic_year ?? undefined,
      r1DomainSlug: lessonRow.subject ? lessonRow.subject.toLowerCase().replace(/\s+/g, '-') : undefined,
      welcomeFocus,
    };

    const { systemPrompt, userPrompt } = buildBlueprintPrompt(ctx);
    const raw = await generateJson<unknown>({
      systemPrompt,
      userPrompt,
      apiKey,
      temperature: 0.35,
      maxTokens: 2000,
      ...(selection.model ? { model: selection.model } : {}),
    });
    const blueprint = validateBlueprint(raw);

    const { data: lesson, error: updateError } = await supabase
      .from('ai_lessons')
      .update({
        title: blueprint.title,
        subject: blueprint.subject,
        blueprint: blueprint.parts,
        status: 'new',
      })
      .eq('id', lessonId)
      .select(LESSON_SELECT)
      .single();
    if (updateError) throw updateError;

    return NextResponse.json({ lesson: lesson as AiLesson, cached: false });
  } catch (err: unknown) {
    // Classify and log server-side only (stack stays out of the response).
    // Status + code distinguish provider auth/rate-limit, malformed model
    // output, validation failures and persistence errors for the reader UI.
    const mapped = mapLessonGenerationError(err);
    console.error(`[lessons:blueprint] ${mapped.code} (status ${mapped.status})`, err);
    return NextResponse.json({ error: mapped.message, code: mapped.code }, { status: mapped.status });
  }
}