"use client";

// ─── Lessons library: client data access (mirrors social.ts patterns) ──────

import { createClient } from '@/lib/supabase/client';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AiLesson, AiLessonPart } from '@/lib/lessons/types';

let _client: SupabaseClient | null = null;
function getSupabase(): SupabaseClient {
  if (!_client) _client = createClient();
  return _client;
}

const LESSON_SELECT = 'id, creator_id, title, subject, stage, level, language, blueprint, status, created_at, updated_at';
const PART_SELECT = 'id, lesson_id, part_number, title, summary, content, status, created_at';

/** The AI key the student may have set in AI Tutor settings (falls back to env). */
export function getLessonApiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (
      localStorage.getItem('r1_nvidia_api_key') ||
      process.env.NEXT_PUBLIC_NVIDIA_API_KEY ||
      ''
    );
  } catch {
    return '';
  }
}

export async function getMyLessons(): Promise<AiLesson[]> {
  const { data: meta } = await getSupabase().auth.getUser();
  const uid = meta?.user?.id;
  if (!uid) return [];
  const { data, error } = await getSupabase()
    .from('ai_lessons')
    .select(LESSON_SELECT)
    .eq('creator_id', uid)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as AiLesson[];
}

export async function getLessonById(id: string): Promise<AiLesson | null> {
  const { data, error } = await getSupabase()
    .from('ai_lessons')
    .select(LESSON_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return (data as AiLesson) || null;
}

export async function getLessonParts(lessonId: string): Promise<AiLessonPart[]> {
  const { data, error } = await getSupabase()
    .from('ai_lesson_parts')
    .select(PART_SELECT)
    .eq('lesson_id', lessonId)
    .order('part_number', { ascending: true });
  if (error) throw error;
  return (data || []) as AiLessonPart[];
}

export interface BlueprintResult {
  lesson: AiLesson;
}

/**
 * POST /api/lessons — instant lesson creation with no LLM call.
 * The blueprint is planned later, when the student opens the lesson.
 */
export async function createLesson(
  topic: string,
  ctx: { subject?: string; stage: string; level: number; language: string },
): Promise<BlueprintResult> {
  const res = await fetch('/api/lessons', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      topic,
      subject: ctx.subject,
      stage: ctx.stage,
      level: ctx.level,
      language: ctx.language,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.lesson) {
    throw new Error(json.error || 'Could not create the lesson. Please try again.');
  }
  return json as BlueprintResult;
}

/** POST /api/lessons/blueprint — plans the lesson blueprint (idempotent: never regenerates). */
export async function requestLessonBlueprint(lessonId: string): Promise<BlueprintResult> {
  const res = await fetch('/api/lessons/blueprint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lessonId,
      apiKey: getLessonApiKey(),
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.lesson) {
    throw new Error(json.error || 'Could not plan the lesson. Please try again.');
  }
  return json as BlueprintResult;
}

export interface PartResult {
  part: AiLessonPart;
  cached: boolean;
}

/** GET/POST /api/lessons/part — returns stored part if it exists, else generates + saves it. */
export async function requestLessonPart(lessonId: string, partNumber: number): Promise<PartResult> {
  const res = await fetch('/api/lessons/part', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lessonId,
      partNumber,
      apiKey: getLessonApiKey(),
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.part) {
    throw new Error(json.error || 'Could not prepare this part. Please try again.');
  }
  return json as PartResult;
}

export async function deleteLesson(id: string): Promise<void> {
  const { error } = await getSupabase().from('ai_lessons').delete().eq('id', id);
  if (error) throw error;
}