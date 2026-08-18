import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { AiLesson } from '@/lib/lessons/types';
import { resolveWelcomeCompleted, WELCOME_REQUIRED_MESSAGE } from '@/lib/r1/guard';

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

    const { data: lesson, error: insertError } = await supabase
      .from('ai_lessons')
      .insert({
        creator_id: user.id,
        title,
        subject,
        stage,
        level,
        language,
        blueprint: [],
        status: 'planning',
      })
      .select()
      .single();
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