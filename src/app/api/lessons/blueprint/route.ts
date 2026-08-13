import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  buildBlueprintPrompt,
  generateJson,
  resolveApiKey,
  validateBlueprint,
} from '@/lib/lessons/llm';
import { AiLesson } from '@/lib/lessons/types';

export const runtime = 'nodejs';

const LESSON_SELECT =
  'id, creator_id, title, subject, stage, level, language, blueprint, status, created_at, updated_at';

/**
 * POST /api/lessons/blueprint — generate the lesson blueprint for an
 * EXISTING lesson (created instantly by POST /api/lessons).
 *
 * Idempotent: if the lesson already has a blueprint it is returned as-is —
 * the plan is NEVER regenerated (cost control / never redo work).
 */
export async function POST(req: NextRequest) {
  try {
    const supabase = createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const lessonId = String(body.lessonId || '').trim();
    if (!lessonId) {
      return NextResponse.json({ error: 'Missing lesson id.' }, { status: 400 });
    }

    const { data: lessonRow, error: lessonErr } = await supabase
      .from('ai_lessons')
      .select(LESSON_SELECT)
      .eq('id', lessonId)
      .maybeSingle();
    if (lessonErr) throw lessonErr;
    if (!lessonRow) {
      return NextResponse.json({ error: 'Lesson not found.' }, { status: 404 });
    }

    // Idempotency: an existing blueprint is returned, never regenerated.
    if (Array.isArray(lessonRow.blueprint) && lessonRow.blueprint.length > 0) {
      return NextResponse.json({ lesson: lessonRow as AiLesson, cached: true });
    }

    const apiKey = resolveApiKey(body.apiKey);
    if (!apiKey || !apiKey.startsWith('nvapi-')) {
      return NextResponse.json(
        { error: 'Please enter your API key. Get a free key at build.nvidia.com' },
        { status: 401 },
      );
    }

    const ctx = {
      topic: lessonRow.title,
      subject: lessonRow.subject && lessonRow.subject !== 'General' ? lessonRow.subject : undefined,
      stage: lessonRow.stage,
      level: lessonRow.level,
      language: lessonRow.language,
    };

    const { systemPrompt, userPrompt } = buildBlueprintPrompt(ctx);
    const raw = await generateJson<unknown>({
      systemPrompt,
      userPrompt,
      apiKey,
      temperature: 0.35,
      maxTokens: 2000,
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
  } catch (err: any) {
    console.error('[lessons:blueprint]', err);
    return NextResponse.json(
      { error: 'Failed to plan the lesson. Please try again.' },
      { status: 500 },
    );
  }
}