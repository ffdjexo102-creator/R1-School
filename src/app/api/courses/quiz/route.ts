import { NextRequest, NextResponse } from 'next/server';
import { LlmProviderError, generateJson, resolveApiKey } from '@/lib/lessons/llm';
import { resolveRequestModel } from '@/lib/ai/model-selection.server';
import { buildExamAnalysisPrompt, validateExam } from '@/lib/courses/prompts';
import { fail, guard, readString } from '../guard';

/** A data-URL PDF is the largest thing a user may attach; keep it bounded. */
const MAX_PDF_CHARS = 16_000_000;

export async function POST(req: NextRequest) {
  const g = await guard(req, 'courses-quiz', 5);
  if (!g.ok) return g.response;

  try {
    const body = await req.json().catch(() => ({}));
    const topic = readString(body.topic, 200);
    const referencePdf = readString(body.referencePdf, MAX_PDF_CHARS);
    if (!topic && !referencePdf) return fail('Give a topic, attach a reference paper, or both.');
    if (referencePdf && !referencePdf.startsWith('data:application/pdf')) {
      return fail('The reference paper must be a PDF.');
    }

    const selection = await resolveRequestModel({ feature: 'course', requested: body.model });
    if (selection.error) return fail(selection.error.message, selection.error.status);

    const { systemPrompt, userPrompt } = buildExamAnalysisPrompt({
      hasReference: referencePdf.length > 0,
      language: readString(body.language, 8) || 'en',
      level: readString(body.level, 60) || 'Secondary',
      topic,
      extraInstructions: readString(body.instructions, 600),
    });

    const raw = await generateJson<unknown>({
      systemPrompt,
      userPrompt,
      apiKey: await resolveApiKey(),
      temperature: 0.45,
      maxTokens: 8000,
      ...(selection.model ? { model: selection.model } : {}),
      // The reference paper is attached natively as PDF bytes. The model reads
      // the pedagogy itself; nothing is extracted by a local parser.
      ...(referencePdf ? { attachments: [{ dataUrl: referencePdf, mimeType: 'application/pdf' }] } : {}),
    });
    const document = validateExam(raw);
    return NextResponse.json({ document, analysis: document.analysis });
  } catch (e) {
    if (e instanceof LlmProviderError) {
      console.error('[courses:quiz] provider failure', e.message);
      return fail(
        'Unable to generate the exam. Please check your AI provider configuration and try again.',
        502,
      );
    }
    return fail(e instanceof Error ? e.message : 'Exam generation failed.', 502);
  }
}
