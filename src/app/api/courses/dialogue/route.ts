import { NextRequest, NextResponse } from 'next/server';
import { LlmProviderError, generateJson, resolveApiKey } from '@/lib/lessons/llm';
import { resolveRequestModel } from '@/lib/ai/model-selection.server';
import { DOCUMENT_LIMITS } from '@/lib/courses/document';
import { buildDialoguePrompt, validateDialogue } from '@/lib/courses/prompts';
import { fail, guard, readString } from '../guard';

export async function POST(req: NextRequest) {
  const g = await guard(req, 'courses-dialogue', 8);
  if (!g.ok) return g.response;

  try {
    const body = await req.json().catch(() => ({}));
    const topic = readString(body.topic, DOCUMENT_LIMITS.topic);
    if (!topic) return fail('Please enter a topic.');

    // Model selection: explicit body.model validated against the caller's
    // available models, else the saved "course" preference, else global default.
    const selection = await resolveRequestModel({ feature: 'course', requested: body.model });
    if (selection.error) return fail(selection.error.message, selection.error.status);

    const participants = Array.isArray(body.participants)
      ? body.participants
          .slice(0, DOCUMENT_LIMITS.participants)
          .map((p: Record<string, unknown>) => ({
            name: readString(p?.name, DOCUMENT_LIMITS.participantName),
            role: readString(p?.role, DOCUMENT_LIMITS.participantRole),
          }))
          .filter((p: { name: string }) => p.name.length > 0)
      : [];
    if (participants.length < 2) {
      return fail('A dialogue needs at least two named participants.');
    }

    const { systemPrompt, userPrompt } = buildDialoguePrompt({
      topic,
      language: readString(body.language, 8) || 'en',
      level: readString(body.level, 60) || 'Secondary',
      purpose: readString(body.purpose, 200),
      participants,
    });

    const raw = await generateJson<unknown>({
      systemPrompt,
      userPrompt,
      apiKey: await resolveApiKey(),
      temperature: 0.6,
      maxTokens: 4000,
      ...(selection.model ? { model: selection.model } : {}),
    });
    return NextResponse.json({ document: validateDialogue(raw) });
  } catch (e) {
    // Provider failures carry no usable detail by construction
    // (LlmProviderError is sanitized at the source): log server-side and
    // return the fixed client message. Own validation errors below are
    // fixed literals and stay specific.
    if (e instanceof LlmProviderError) {
      console.error('[courses:dialogue] provider failure', e.message);
      return fail(
        'Unable to generate the dialogue. Please check your AI provider configuration and try again.',
        502,
      );
    }
    return fail(e instanceof Error ? e.message : 'Dialogue generation failed.', 502);
  }
}