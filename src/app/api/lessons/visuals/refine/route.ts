// ─── AI refinement for ONE visual object ─────────────────────────────────────
// POST /api/lessons/visuals/refine { id, instruction, language? }
// Modifies only the targeted visual object — never regenerates lesson content.

import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { generateJson, resolveApiKey } from '@/lib/lessons/llm';
import {
  buildVisualRefinePrompt,
  normalizeVisualBlock,
} from '@/lib/lessons/visual-objects/engine';
import type { VisualBlock, VisualObjectRow } from '@/lib/lessons/visual-objects/types';
import { resolveWelcomeCompleted, WELCOME_REQUIRED_MESSAGE } from '@/lib/r1/guard';
import { rateLimit } from '@/lib/rate-limit';
import { resolveRequestModel } from '@/lib/ai/model-selection.server';
import { buildCandidates } from '@/lib/ai/runtime';

export const runtime = 'nodejs';

const ROW_SELECT = 'id, lesson_id, part_number, type, version, data, style, metadata, created_at, updated_at';

export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;
    const supabase = createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const welcome = await resolveWelcomeCompleted(user.id, supabase);
    if (welcome === false) return NextResponse.json({ error: WELCOME_REQUIRED_MESSAGE }, { status: 403 });

    const limited = await rateLimit({ request: req, namespace: 'lessons-visuals-refine', limit: 10, windowMs: 60_000, userId: user.id });
    if (limited.response) return limited.response;

    const body = await req.json().catch(() => ({}));
    const id = String(body.id || '');
    const instruction = String(body.instruction || '').trim();
    const language = /^(en|ar|fr)$/.test(String(body.language || '')) ? String(body.language) : 'en';
    if (!id) return NextResponse.json({ error: 'Missing visual id.' }, { status: 400 });
    if (!instruction || instruction.length > 1000) {
      return NextResponse.json({ error: 'Please describe the change in a sentence or two.' }, { status: 400 });
    }
    if (id.startsWith('embedded-')) {
      return NextResponse.json(
        { error: 'AI refinement needs provisioned visual storage - edit the items directly instead.' },
        { status: 503 },
      );
    }

    const { data: existing, error: fetchError } = await supabase
      .from('lesson_visual_objects')
      .select(ROW_SELECT)
      .eq('id', id)
      .maybeSingle();
    if (fetchError) throw fetchError;
    if (!existing) return NextResponse.json({ error: 'Visual object not found.' }, { status: 404 });
    const row = existing as VisualObjectRow;

    const { data: lesson } = await supabase.from('ai_lessons').select('id, creator_id').eq('id', row.lesson_id).maybeSingle();
    if (!lesson || (lesson as { creator_id: string }).creator_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    let current: VisualBlock;
    try {
      current = normalizeVisualBlock({ id: row.id, type: row.type, version: row.version, data: row.data, style: row.style ?? {} });
    } catch {
      return NextResponse.json({ error: 'The stored visual object is invalid - edit it directly instead.' }, { status: 422 });
    }

    const selection = await resolveRequestModel({ feature: 'lesson', requested: body.model });
    if (selection.error) {
      return NextResponse.json({ error: selection.error.message, code: selection.error.code }, { status: selection.error.status });
    }

    const apiKey = await resolveApiKey(body.apiKey);
    const hasGeminiKey = Boolean(apiKey && apiKey.trim().length >= 15 && apiKey.trim().length <= 200);
    if (!hasGeminiKey) {
      const plan = await buildCandidates({ modelOverride: selection.model }).catch(() => null);
      if (!(plan?.configured && plan.candidates.length > 0)) {
        return NextResponse.json(
          { error: 'Please enter your Gemini API key. Get a free key at aistudio.google.com' },
          { status: 401 },
        );
      }
    }

    const { systemPrompt, userPrompt } = buildVisualRefinePrompt(current, instruction, language);
    const raw = await generateJson<unknown>({
      systemPrompt,
      userPrompt,
      apiKey,
      temperature: 0.3,
      maxTokens: 2500,
      ...(selection.model ? { model: selection.model } : {}),
    });

    let refined: VisualBlock;
    try {
      refined = normalizeVisualBlock({ ...(raw as object), type: current.type });
    } catch {
      // PH25: the raw validation detail stays server-side (logged below by
      // the outer catch only on 500s); the client gets the generic message.
      return NextResponse.json(
        { error: 'The AI returned an invalid visual object.' },
        { status: 502 },
      );
    }

    const { data: updated, error: updateError } = await supabase
      .from('lesson_visual_objects')
      .update({ version: row.version + 1, data: refined.data, style: (refined as { style?: unknown }).style ?? {} })
      .eq('id', id)
      .select(ROW_SELECT)
      .single();
    if (updateError) throw updateError;
    const updatedRow = updated as VisualObjectRow;
    const visual = normalizeVisualBlock({
      id: updatedRow.id,
      type: updatedRow.type,
      version: updatedRow.version,
      data: updatedRow.data,
      style: updatedRow.style ?? {},
    });
    return NextResponse.json({ visual, row: updatedRow });
  } catch (err) {
    console.error('[lessons:visuals:refine]', err);
    return NextResponse.json({ error: 'Could not refine the visual object. Please try again.' }, { status: 500 });
  }
}
