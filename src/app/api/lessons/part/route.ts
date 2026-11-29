import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import {
  buildPartPrompt,
  generateJson,
  mapLessonGenerationError,
  resolveApiKey,
  validateLessonPart,
} from '@/lib/lessons/llm';
import {
  AiLesson,
  AiLessonPart,
  GeneratedLessonPart,
} from '@/lib/lessons/types';
import { resolveWelcomeCompleted, WELCOME_REQUIRED_MESSAGE } from '@/lib/r1/guard';
import { buildLessonPolicyContext } from '@/lib/r1/learning-policy/db';
import { rateLimit } from '@/lib/rate-limit';
import { resolveRequestModel } from '@/lib/ai/model-selection.server';
import { buildCandidates } from '@/lib/ai/runtime';
import { dispatchServerNotification } from '@/lib/notifications/server-push';

export const runtime = 'nodejs';

const CONTENT_SELECT = 'id, lesson_id, part_number, title, summary, content, status, created_at, updated_at';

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
      namespace: 'lessons-part',
      limit: 10,
      windowMs: 60_000,
      userId: user.id,
    });
    if (limited.response) return limited.response;

    const body = await req.json();
    const lessonId = String(body.lessonId || '');
    const partNumber = Number(body.partNumber);
    if (!lessonId || !Number.isInteger(partNumber) || partNumber < 1) {
      return NextResponse.json({ error: 'Invalid lesson or part.' }, { status: 400 });
    }

    // 1. Lesson must exist (RLS: owner-only readable)
    let lessonRow: any = null;
    {
      const { data, error } = await supabase.from('ai_lessons').select('id, title, subject, stage, level, language, blueprint, status, creator_id, education_level, specialization, academic_year').eq('id', lessonId).maybeSingle();
      if (error && ['42703','PGRST204','PGRST205'].includes(String((error as any).code))) {
        const fb = await supabase.from('ai_lessons').select('id, title, subject, stage, level, language, blueprint, status, creator_id').eq('id', lessonId).maybeSingle();
        if (fb.error) throw fb.error;
        lessonRow = fb.data;
      } else {
        if (error) throw error;
        lessonRow = data;
      }
    }
    if (!lessonRow) {
      return NextResponse.json({ error: 'Lesson not found.' }, { status: 404 });
    }
    const lesson = lessonRow as AiLesson;

    // 2. CACHE CHECK — never regenerate an already-persisted part.
    const { data: existingPart } = await supabase
      .from('ai_lesson_parts')
      .select(CONTENT_SELECT)
      .eq('lesson_id', lessonId)
      .eq('part_number', partNumber)
      .maybeSingle();
    if (existingPart) {
      return NextResponse.json({
        part: existingPart as AiLessonPart,
        cached: true,
      });
    }

    // 3. Validate the part number against the blueprint (generated one at a time).
    const blueprintParts: { title: string; summary: string }[] = Array.isArray(lesson.blueprint)
      ? (lesson.blueprint as { title: string; summary: string }[])
      : [];
    const blueprintPart = blueprintParts[partNumber - 1];
    if (!blueprintPart) {
      return NextResponse.json(
        { error: 'This part is outside the lesson plan.' },
        { status: 400 },
      );
    }

    // 4. Fetch previously generated parts for continuity + recent content.
    const { data: priorParts } = await supabase
      .from('ai_lesson_parts')
      .select(CONTENT_SELECT)
      .eq('lesson_id', lessonId)
      .lt('part_number', partNumber)
      .order('part_number', { ascending: true });
    const prior = (priorParts || []) as AiLessonPart[];
    const recentRaw =
      prior.length > 0
        ? (prior[prior.length - 1].content as GeneratedLessonPart)
        : null;
    const recentContent =
      recentRaw?.sections
        ?.map((s) => `${s.title || ''}\n${s.content}`)
        .join('\n\n') || '';

    // 5. Generate ONLY the requested part (never more than one at a time).
    const selection = await resolveRequestModel({ feature: 'lesson', requested: body.model });
    if (selection.error) {
      return NextResponse.json({ error: selection.error.message, code: selection.error.code }, { status: selection.error.status });
    }

    const apiKey = await resolveApiKey(body.apiKey);
    const hasGeminiKey = Boolean(apiKey && apiKey.trim().length >= 15 && apiKey.trim().length <= 200);
    if (!hasGeminiKey) {
      const plan = await buildCandidates({ modelOverride: selection.model }).catch(() => null);
      if (!(plan?.configured && plan.candidates.length > 0)) {
        return NextResponse.json(
          { error: 'Please enter your Gemini API key. Get a free key at aistudio.google.com' },
          { status: 401 },
        );
      }
    }

    const policy = await buildLessonPolicyContext(user.id);
    let welcomeFocus: { strong: string[]; weak: string[] } | undefined;
    try {
      const { data: prof } = await supabase.from('profiles').select('welcome_assessment').eq('id', user.id).maybeSingle();
      const wa: any = (prof as any)?.welcome_assessment;
      if (wa && wa.strongSubjects && wa.weakSubjects) welcomeFocus = { strong: (wa.strongSubjects as string[]).slice(0, 3), weak: (wa.weakSubjects as string[]).slice(0, 3) };
    } catch {}

    const ctx = {
      topic: lesson.title,
      subject: lesson.subject,
      stage: lesson.stage,
      level: lesson.level,
      language: lesson.language,
      policy: policy ?? undefined,
      educationLevel: (lesson as any).education_level ?? undefined,
      specialization: (lesson as any).specialization ?? undefined,
      academicYear: (lesson as any).academic_year ?? undefined,
      r1DomainSlug: lesson.subject ? lesson.subject.toLowerCase().replace(/\s+/g, '-') : undefined,
      welcomeFocus,
    };
    const { systemPrompt, userPrompt } = buildPartPrompt(
      ctx,
      lesson.title,
      blueprintParts,
      partNumber,
      blueprintPart.title,
      prior.map((p) => ({
        partNumber: p.part_number,
        title: p.title,
        summary: p.summary,
      })),
      recentContent,
    );

    const raw = await generateJson<unknown>({
      systemPrompt,
      userPrompt,
      apiKey,
      temperature: 0.4,
      maxTokens: 3000,
      ...(selection.model ? { model: selection.model } : {}),
    });
    const validated = validateLessonPart(raw, partNumber);

    // 6. Persist. Never leave an empty part behind: only insert on success.
    const { data: savedPart, error: saveErr } = await supabase
      .from('ai_lesson_parts')
      .insert({
        lesson_id: lessonId,
        part_number: partNumber,
        title: validated.partTitle,
        summary: validated.summary,
        content: validated,
        status: 'ready',
      })
      .select(CONTENT_SELECT)
      .single();
    if (saveErr) {
      // Two concurrent tab requests can both pass the cache check; the
      // UNIQUE (lesson_id, part_number) constraint then rejects the second
      // insert. That race is benign — serve the winner's row as cached
      // instead of reporting a failure (no duplicate parts, no wasted call).
      if ((saveErr as { code?: string }).code === '23505') {
        const { data: winner } = await supabase
          .from('ai_lesson_parts')
          .select(CONTENT_SELECT)
          .eq('lesson_id', lessonId)
          .eq('part_number', partNumber)
          .maybeSingle();
        if (winner) {
          return NextResponse.json({
            part: winner as AiLessonPart,
            cached: true,
          });
        }
      }
      throw saveErr;
    }

    // Mark the lesson as ready once its first part exists.
    if (lesson.status !== 'ready') {
      await supabase
        .from('ai_lessons')
        .update({ status: 'ready' })
        .eq('id', lessonId);
    }

    void dispatchServerNotification({
      userId: user.id,
      title: lesson.title ? `Lesson part ready: ${lesson.title}` : 'Lesson part ready',
      body: `Part ${partNumber}${savedPart?.title ? ` \u2014 ${String(savedPart.title)}` : ''} is ready to study.`,
      type: 'lesson',
      data: { lesson_id: lessonId, part_number: partNumber },
    }).catch(() => undefined);

    return NextResponse.json({
      part: savedPart as AiLessonPart,
      cached: false,
    });
  } catch (err: unknown) {
    // Classify, log server-side only (never the client), and answer with a
    // status + code the lesson reader can act on: provider auth/rate-limit /
    // malformed model output / validation / persistence are distinct so the
    // student sees an actionable message instead of a generic 500.
    const mapped = mapLessonGenerationError(err);
    console.error(`[lessons:part] ${mapped.code} (status ${mapped.status})`, err);
    return NextResponse.json({ error: mapped.message, code: mapped.code }, { status: mapped.status });
  }
}
