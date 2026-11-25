/**
 * Course Generator HTTP contract matching the Next.js routes under
 * `src/app/api/courses/`. Calls go through `r1Fetch` so auth cookies,
 * 401 refresh retries, and `WELCOME_REQUIRED` gating are identical to Web.
 */

import { LONG_TIMEOUT_MS, r1Fetch } from '@/features/shared/r1fetch';

export interface DialogueParticipant {
  name: string;
  role?: string;
}

export interface GeneratedCourseDocument {
  title: string;
  html: string;
  notes?: string[];
  participants?: DialogueParticipant[];
  analysis?: Record<string, unknown>;
}

export interface ScriptDiscoveryAnswer {
  question: string;
  value: string;
  usedOther?: boolean;
}

export interface ScriptDiscoveryQuestion {
  id: string;
  question: string;
  choices: string[];
}

export const SCRIPT_DISCOVERY_STEPS = 5;

export async function generateDialogue(
  input: {
    topic: string;
    language?: string;
    level?: string;
    purpose?: string;
    participants: DialogueParticipant[];
  },
  signal?: AbortSignal,
): Promise<GeneratedCourseDocument> {
  const payload = await r1Fetch<{ document?: GeneratedCourseDocument }>(
    '/api/courses/dialogue',
    {
      method: 'POST',
      body: {
        topic: input.topic.trim(),
        language: input.language || 'en',
        level: input.level?.trim() || 'Secondary',
        purpose: input.purpose?.trim() || '',
        participants: input.participants.map((p) => ({
          name: p.name.trim(),
          role: p.role?.trim() || undefined,
        })),
      },
      timeoutMs: LONG_TIMEOUT_MS,
      signal,
    },
  );
  if (!payload?.document || typeof payload.document.html !== 'string') {
    throw new Error('courses/dialogue returned malformed payload');
  }
  return payload.document;
}

export async function generateQuiz(
  input: {
    topic?: string;
    language?: string;
    level?: string;
    instructions?: string;
    referencePdf?: string;
  },
  signal?: AbortSignal,
): Promise<GeneratedCourseDocument> {
  const payload = await r1Fetch<{
    document?: GeneratedCourseDocument;
    analysis?: Record<string, unknown>;
  }>('/api/courses/quiz', {
    method: 'POST',
    body: {
      topic: input.topic?.trim() || '',
      language: input.language || 'en',
      level: input.level?.trim() || 'Secondary',
      instructions: input.instructions?.trim() || '',
      ...(input.referencePdf ? { referencePdf: input.referencePdf } : {}),
    },
    timeoutMs: LONG_TIMEOUT_MS,
    signal,
  });
  if (!payload?.document || typeof payload.document.html !== 'string') {
    throw new Error('courses/quiz returned malformed payload');
  }
  return {
    ...payload.document,
    analysis: payload.analysis ?? payload.document.analysis,
  };
}

export async function fetchScriptQuestion(
  input: {
    topic: string;
    step: number;
    answers: ScriptDiscoveryAnswer[];
    language?: string;
    level?: string;
  },
  signal?: AbortSignal,
): Promise<ScriptDiscoveryQuestion> {
  const payload = await r1Fetch<{ question?: ScriptDiscoveryQuestion }>(
    '/api/courses/script/question',
    {
      method: 'POST',
      body: {
        topic: input.topic.trim(),
        step: input.step,
        answers: input.answers,
        language: input.language || 'en',
        level: input.level?.trim() || 'Secondary',
      },
      timeoutMs: LONG_TIMEOUT_MS,
      signal,
    },
  );
  if (
    !payload?.question ||
    typeof payload.question.question !== 'string' ||
    !Array.isArray(payload.question.choices)
  ) {
    throw new Error('courses/script/question returned malformed payload');
  }
  return payload.question;
}

export async function generateScript(
  input: {
    topic: string;
    answers: ScriptDiscoveryAnswer[];
    language?: string;
    level?: string;
  },
  signal?: AbortSignal,
): Promise<GeneratedCourseDocument> {
  const payload = await r1Fetch<{ document?: GeneratedCourseDocument }>(
    '/api/courses/script',
    {
      method: 'POST',
      body: {
        topic: input.topic.trim(),
        answers: input.answers.slice(0, SCRIPT_DISCOVERY_STEPS),
        language: input.language || 'en',
        level: input.level?.trim() || 'Secondary',
      },
      timeoutMs: LONG_TIMEOUT_MS,
      signal,
    },
  );
  if (!payload?.document || typeof payload.document.html !== 'string') {
    throw new Error('courses/script returned malformed payload');
  }
  return payload.document;
}

/** Pure: extract readable plain text from generated course HTML for Copy/fallback. */
export function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/(h[1-6]|p|div|li|tr|blockquote|section)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}
