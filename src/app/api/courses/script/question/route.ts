import { NextRequest, NextResponse } from 'next/server';
import { LlmProviderError, generateJson, resolveApiKey } from '@/lib/lessons/llm';
import { resolveRequestModel } from '@/lib/ai/model-selection.server';
import {
  DISCOVERY_STEP_COUNT,
  buildDiscoveryPrompt,
  validateDiscoveryQuestion,
} from '@/lib/courses/prompts';
import { fail, guard, readString } from '../../guard';

interface PriorAnswer {
  question: string;
  value: string;
  usedOther: boolean;
}

export async function POST(req: NextRequest) {
  const g = await guard(req, 'courses-script-question', 40);
  if (!g.ok) return g.response;

  try {
    const body = await req.json().catch(() => ({}));
    const topic = readString(body.topic, 200);
    if (!topic) return fail('A script topic is required.');

    const step = Math.round(Number(body.step));
    if (!Number.isFinite(step) || step < 1 || step > DISCOVERY_STEP_COUNT) {
      return fail(`Step must be 1..${DISCOVERY_STEP_COUNT}.`);
    }

    // The client sends the answers it already has. Re-deriving the expected
    // count from them means a client cannot skip a step and have the model
    // produce question 4 with no history behind it.
    const answers: PriorAnswer[] = Array.isArray(body.answers)
      ? body.answers.slice(0, DISCOVERY_STEP_COUNT - 1).map((a: Record<string, unknown>) => ({
          question: readString(a?.question, 300),
          value: readString(a?.value, 200),
          usedOther: a?.usedOther === true,
        }))
      : [];

    if (answers.length !== step - 1) {
      return fail('Discovery answers do not match the requested step.');
    }

    const selection = await resolveRequestModel({ feature: 'course', requested: body.model });
    if (selection.error) return fail(selection.error.message, selection.error.status);

    const { systemPrompt, userPrompt } = buildDiscoveryPrompt({
      topic,
      step,
      answers,
      language: readString(body.language, 8) || 'en',
      level: readString(body.level, 60) || 'Secondary',
    });

    const raw = await generateJson<unknown>({
      systemPrompt,
      userPrompt,
      apiKey: await resolveApiKey(),
      temperature: 0.7,
      maxTokens: 700,
      ...(selection.model ? { model: selection.model } : {}),
    });
    return NextResponse.json({ question: validateDiscoveryQuestion(raw, step) });
  } catch (e) {
    if (e instanceof LlmProviderError) {
      console.error('[courses:script-question] provider failure', e.message);
      return fail(
        'Unable to generate the discovery question. Please check your AI provider configuration and try again.',
        502,
      );
    }
    return fail(e instanceof Error ? e.message : 'Discovery question failed.', 502);
  }
}