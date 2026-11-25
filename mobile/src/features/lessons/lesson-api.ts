/**
 * Lesson generation API — the existing Next.js routes, unchanged.
 *
 *   POST /api/lessons            → create the shell (no LLM call)
 *   POST /api/lessons/blueprint  → plan the parts (idempotent)
 *   POST /api/lessons/part       → return or generate ONE part (idempotent)
 *
 * All three authenticate with the session cookie, which `r1Fetch` reconstructs
 * from the current Supabase session. Generation is slow, so the part request
 * uses the long timeout.
 */

import { LONG_TIMEOUT_MS, r1Fetch } from '@/features/shared/r1fetch';
import type { AiLesson, AiLessonPart } from '@/lib/supabase/lessons';

export async function createLesson(
  input: {
    topic: string;
    subject?: string;
    stage?: string;
    level?: number;
    language?: string;
  },
  signal?: AbortSignal,
): Promise<AiLesson> {
  const payload = await r1Fetch<{ lesson?: AiLesson }>('/api/lessons', {
    method: 'POST',
    body: {
      topic: input.topic,
      subject: input.subject,
      stage: input.stage ?? 'Stage 1',
      level: input.level ?? 1,
      language: input.language ?? 'en',
    },
    signal,
  });
  if (!payload?.lesson) throw new Error('create-lesson: malformed response');
  return payload.lesson;
}

export async function requestLessonBlueprint(lessonId: string, signal?: AbortSignal): Promise<AiLesson> {
  const payload = await r1Fetch<{ lesson?: AiLesson }>('/api/lessons/blueprint', {
    method: 'POST',
    body: { lessonId },
    timeoutMs: LONG_TIMEOUT_MS,
    signal,
  });
  if (!payload?.lesson) throw new Error('lesson-blueprint: malformed response');
  return payload.lesson;
}

export interface LessonPartResult {
  part: AiLessonPart;
  cached: boolean;
}

export async function requestLessonPart(
  lessonId: string,
  partNumber: number,
  signal?: AbortSignal,
): Promise<LessonPartResult> {
  const payload = await r1Fetch<LessonPartResult>('/api/lessons/part', {
    method: 'POST',
    body: { lessonId, partNumber },
    timeoutMs: LONG_TIMEOUT_MS,
    signal,
  });
  if (!payload?.part) throw new Error('lesson-part: malformed response');
  return payload;
}
