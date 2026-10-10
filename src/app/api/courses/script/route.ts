import { NextRequest, NextResponse } from 'next/server';
import { LlmProviderError, generateJson, resolveApiKey } from '@/lib/lessons/llm';
import { resolveRequestModel } from '@/lib/ai/model-selection.server';
import { DISCOVERY_STEP_COUNT, buildScriptPrompt, validateScript } from '@/lib/courses/prompts';
import { fail, guard, readString } from '../guard';

export async function POST(req: NextRequest) {
  const g = await guard(req, 'courses-script', 8);
  if (!g.ok) return g.response;

  try {
    const body = await req.json().catch(() => ({}));
    const topic = readString(body.topic, 200);
    if (!topic) return fail('A script topic is required.');

    const answers = Array.isArray(body.answers)
      ? body.answers.slice(0, DISCOVERY_STEP_COUNT).map((a: Record<string, unknown> | null) => ({
          question: readString(a?.question, 300),
          value: readString(a?.value, 200),
          usedOther: a?.usedOther === true,
        }))
      : [];

    // A script is only written from a completed discovery: the topic plus all
    // five answers. A short list would silently drop part of the brief.
    if (answers.length !== DISCOVERY_STEP_COUNT) {
      return fail(`A script needs all ${DISCOVERY_STEP_COUNT} discovery answers.`);
    }
    if (answers.some((a: { value: string }) => a.value.length === 0)) {
      return fail('Every discovery answer must have a value.');
    }

    const selection = await resolveRequestModel({ feature: 'course', requested: body.model });
    if (selection.error) return fail(selection.error.message, selection.error.status);

    const { systemPrompt, userPrompt } = buildScriptPrompt({
      topic,
      answers,
      language: readString(body.language, 8) || 'en',
      level: readString(body.level, 60) || 'Secondary',
    });

    const raw = await generateJson<unknown>({
      systemPrompt,
      userPrompt,
      apiKey: await resolveApiKey(),
      temperature: 0.7,
      maxTokens: 6000,
      ...(selection.model ? { model: selection.model } : {}),
    });
    return NextResponse.json({ document: validateScript(raw) });
  } catch (e) {
    if (e instanceof LlmProviderError) {
      console.error('[courses:script] provider failure', e.message);
      return fail(
        'Unable to generate the script. Please check your AI provider configuration and try again.',
        502,
      );
    }
    return fail(e instanceof Error ? e.message : 'Script generation failed.', 502);
  }
}
