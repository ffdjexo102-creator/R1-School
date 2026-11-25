/**
 * Lessons data layer — direct Supabase reads with the user's own JWT.
 *
 * Mirrors `src/lib/supabase/lessons.ts` on the web: the list, the lesson shell
 * (which carries the blueprint) and the already-generated parts. Generation
 * itself is an LLM call and lives in `src/features/lessons/lesson-api.ts`,
 * because it must go through the existing server routes.
 */

import { getSupabaseClient } from '@/lib/supabase/client';

export interface LessonBlueprintEntry {
  title: string;
  summary: string;
}

export type LessonStatus = 'planning' | 'new' | 'ready';

export interface AiLesson {
  id: string;
  creator_id: string;
  title: string;
  subject: string;
  stage: string;
  level: number;
  language: string;
  blueprint: LessonBlueprintEntry[] | null;
  status: LessonStatus;
  created_at: string;
  updated_at: string;
}

export type LessonSection =
  | { type: 'explanation'; title: string; content: string }
  | { type: 'definition'; title?: string; content: string }
  | { type: 'example'; title: string; content: string; solution?: string }
  | { type: 'formula'; title?: string; content: string }
  | { type: 'note'; title?: string; content: string }
  | { type: 'warning'; title?: string; content: string }
  | { type: 'practice'; title?: string; content: string; solutions?: string }
  | { type: 'summary'; title?: string; content: string };

export interface GeneratedLessonPart {
  partNumber: number;
  partTitle: string;
  summary: string;
  sections: LessonSection[];
  visuals?: unknown[];
}

export type LessonPartStatus = 'planned' | 'ready' | 'failed';

export interface AiLessonPart {
  id: string;
  lesson_id: string;
  part_number: number;
  title: string;
  summary: string;
  content: GeneratedLessonPart;
  status: LessonPartStatus;
  created_at: string;
  updated_at: string;
}

const LESSON_SELECT =
  'id, creator_id, title, subject, stage, level, language, blueprint, status, created_at, updated_at';
const PART_SELECT = 'id, lesson_id, part_number, title, summary, content, status, created_at, updated_at';

export async function getMyLessons(userId: string): Promise<AiLesson[]> {
  const { data, error } = await getSupabaseClient()
    .from('ai_lessons')
    .select(LESSON_SELECT)
    .eq('creator_id', userId)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as AiLesson[];
}

export async function getLessonById(id: string): Promise<AiLesson | null> {
  const { data, error } = await getSupabaseClient()
    .from('ai_lessons')
    .select(LESSON_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return (data as AiLesson | null) ?? null;
}

export async function getLessonParts(lessonId: string): Promise<AiLessonPart[]> {
  const { data, error } = await getSupabaseClient()
    .from('ai_lesson_parts')
    .select(PART_SELECT)
    .eq('lesson_id', lessonId)
    .order('part_number', { ascending: true });
  if (error) throw error;
  return (data ?? []) as AiLessonPart[];
}

export async function deleteLesson(id: string): Promise<void> {
  const { error } = await getSupabaseClient().from('ai_lessons').delete().eq('id', id);
  if (error) throw error;
}
