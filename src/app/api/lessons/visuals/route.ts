// ─── Visual Learning Objects API ────────────────────────────────────────────
// GET   /api/lessons/visuals?lessonId=&partNumber=  → list visual objects
// POST  /api/lessons/visuals                        → create (AI or manual data)
// PATCH /api/lessons/visuals                        → update data/style (bumps version)
// DELETE /api/lessons/visuals?id=                   → delete one object
//
// Canonical store is `lesson_visual_objects`. If that table has not been
// migrated yet, writes/reads gracefully fall back to the embedded
// `ai_lesson_parts.content.visuals` array so save/reload keeps working.

import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { resolveWelcomeCompleted, WELCOME_REQUIRED_MESSAGE } from '@/lib/r1/guard';
import { rateLimit } from '@/lib/rate-limit';
import { normalizeVisualBlock } from '@/lib/lessons/visual-objects/engine';
import type { VisualBlock, VisualObjectRow } from '@/lib/lessons/visual-objects/types';

export const runtime = 'nodejs';

const ROW_SELECT = 'id, lesson_id, part_number, type, version, data, style, metadata, created_at, updated_at';
const TABLE_MISSING_CODES = new Set(['PGRST204', 'PGRST205', '42P01', '42703']);

function isTableMissing(err: unknown): boolean {
  const code = String((err as { code?: unknown })?.code ?? '');
  const msg = String((err as { message?: unknown })?.message ?? '');
  return TABLE_MISSING_CODES.has(code) || /lesson_visual_objects/i.test(msg) && /not exist|not find|schema cache/i.test(msg);
}

async function assertOwnsLesson(supabase: ReturnType<typeof createServerSupabaseClient>, lessonId: string, userId: string) {
  const { data, error } = await supabase.from('ai_lessons').select('id, creator_id').eq('id', lessonId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  if ((data as { creator_id: string }).creator_id !== userId) return 'forbidden' as const;
  return data;
}

function rowToBlock(row: VisualObjectRow): VisualBlock {
  return normalizeVisualBlock({ id: row.id, type: row.type, version: row.version, data: row.data, style: row.style ?? {} });
}

// ─── Embedded fallback (pre-migration): visuals inside part content ──────────

async function readEmbeddedVisuals(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  lessonId: string,
  partNumber?: number,
): Promise<VisualBlock[]> {
  let query = supabase.from('ai_lesson_parts').select('part_number, content').eq('lesson_id', lessonId);
  if (typeof partNumber === 'number') query = query.eq('part_number', partNumber);
  const { data, error } = await query;
  if (error) throw error;
  const out: VisualBlock[] = [];
  for (const part of (data ?? []) as { part_number: number; content: { visuals?: unknown } }[]) {
    const visuals = Array.isArray(part.content?.visuals) ? part.content.visuals : [];
    for (const v of visuals) {
      try {
        out.push(normalizeVisualBlock(v));
      } catch {
        // drop malformed embedded entries
      }
    }
  }
  return out;
}

async function writeEmbeddedVisual(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  lessonId: string,
  partNumber: number,
  block: VisualBlock,
): Promise<void> {
  const { data: part, error } = await supabase
    .from('ai_lesson_parts')
    .select('id, content')
    .eq('lesson_id', lessonId)
    .eq('part_number', partNumber)
    .maybeSingle();
  if (error) throw error;
  if (!part) throw new Error('Lesson part not found.');
  const content = { ...((part as { content: Record<string, unknown> }).content ?? {}) };
  const visuals = Array.isArray(content.visuals) ? [...(content.visuals as unknown[])] : [];
  const idx = visuals.findIndex(
    (v) => (v as { id?: string })?.id && (v as { id?: string }).id === block.id,
  );
  if (idx >= 0) visuals[idx] = block;
  else visuals.push(block);
  const { error: updateError } = await supabase
    .from('ai_lesson_parts')
    .update({ content })
    .eq('id', (part as { id: string }).id);
  if (updateError) throw updateError;
}

// ─── GET ─────────────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;
    const supabase = createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const url = new URL(req.url);
    const lessonId = String(url.searchParams.get('lessonId') || '');
    const partNumberRaw = url.searchParams.get('partNumber');
    const partNumber = partNumberRaw ? Number(partNumberRaw) : undefined;
    if (!lessonId) return NextResponse.json({ error: 'Missing lesson id.' }, { status: 400 });

    try {
      let query = supabase.from('lesson_visual_objects').select(ROW_SELECT).eq('lesson_id', lessonId).order('created_at', { ascending: true });
      if (typeof partNumber === 'number' && Number.isInteger(partNumber)) query = query.eq('part_number', partNumber);
      const { data, error } = await query;
      if (error) throw error;
      const blocks: VisualBlock[] = [];
      for (const row of ((data ?? []) as VisualObjectRow[])) {
        try {
          blocks.push(rowToBlock(row));
        } catch {
          // drop malformed rows, never crash the reader
        }
      }
      // Merge embedded visuals (AI-generated parts) that have no table row yet.
      const embedded = await readEmbeddedVisuals(supabase, lessonId, partNumber).catch(() => [] as VisualBlock[]);
      const seen = new Set(blocks.map((b) => b.id).filter(Boolean));
      for (const b of embedded) {
        if (!b.id || !seen.has(b.id)) blocks.push(b);
      }
      return NextResponse.json({ visuals: blocks });
    } catch (err) {
      if (!isTableMissing(err)) throw err;
      const visuals = await readEmbeddedVisuals(supabase, lessonId, partNumber);
      return NextResponse.json({ visuals });
    }
  } catch (err) {
    console.error('[lessons:visuals:get]', err);
    return NextResponse.json({ error: 'Could not load visual objects.' }, { status: 500 });
  }
}

// ─── POST (create) ───────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;
    const supabase = createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const welcome = await resolveWelcomeCompleted(user.id, supabase);
    if (welcome === false) return NextResponse.json({ error: WELCOME_REQUIRED_MESSAGE }, { status: 403 });

    const limited = await rateLimit({ request: req, namespace: 'lessons-visuals', limit: 20, windowMs: 60_000, userId: user.id });
    if (limited.response) return limited.response;

    const body = await req.json().catch(() => ({}));
    const lessonId = String(body.lessonId || '');
    const partNumber = body.partNumber == null ? null : Number(body.partNumber);
    if (!lessonId) return NextResponse.json({ error: 'Missing lesson id.' }, { status: 400 });
    if (partNumber !== null && (!Number.isInteger(partNumber) || partNumber < 1)) {
      return NextResponse.json({ error: 'Invalid part number.' }, { status: 400 });
    }

    const ownership = await assertOwnsLesson(supabase, lessonId, user.id);
    if (ownership === null) return NextResponse.json({ error: 'Lesson not found.' }, { status: 404 });
    if (ownership === 'forbidden') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    let block: VisualBlock;
    try {
      block = normalizeVisualBlock({ type: body.type, data: body.data, style: body.style ?? {} });
    } catch {
      // PH25: validation detail stays server-side; the client gets the generic message.
      return NextResponse.json(
        { error: 'Invalid visual object.' },
        { status: 400 },
      );
    }

    try {
      const { data, error } = await supabase
        .from('lesson_visual_objects')
        .insert({
          lesson_id: lessonId,
          part_number: partNumber,
          type: block.type,
          version: 1,
          data: block.data,
          style: (block as { style?: unknown }).style ?? {},
          metadata: body.metadata ?? {},
        })
        .select(ROW_SELECT)
        .single();
      if (error) throw error;
      const row = data as VisualObjectRow;
      return NextResponse.json({ visual: rowToBlock(row), row });
    } catch (err) {
      if (!isTableMissing(err)) throw err;
      // Pre-migration fallback: embed in the part content (requires a part).
      if (partNumber === null) {
        return NextResponse.json(
          { error: 'Visual storage is being provisioned — open a lesson part and try again.' },
          { status: 503 },
        );
      }
      const embeddedBlock = { ...block, id: `embedded-${Date.now().toString(36)}` } as VisualBlock;
      await writeEmbeddedVisual(supabase, lessonId, partNumber, embeddedBlock);
      return NextResponse.json({ visual: embeddedBlock, embedded: true });
    }
  } catch (err) {
    console.error('[lessons:visuals:post]', err);
    return NextResponse.json({ error: 'Could not save the visual object.' }, { status: 500 });
  }
}

// ─── PATCH (update data/style, bump version) ─────────────────────────────────

export async function PATCH(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;
    const supabase = createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const welcome = await resolveWelcomeCompleted(user.id, supabase);
    if (welcome === false) return NextResponse.json({ error: WELCOME_REQUIRED_MESSAGE }, { status: 403 });

    const limited = await rateLimit({ request: req, namespace: 'lessons-visuals', limit: 30, windowMs: 60_000, userId: user.id });
    if (limited.response) return limited.response;

    const body = await req.json().catch(() => ({}));
    const id = String(body.id || '');
    if (!id) return NextResponse.json({ error: 'Missing visual id.' }, { status: 400 });

    // Embedded visuals (pre-migration) live inside the part content.
    if (id.startsWith('embedded-')) {
      const lessonId = String(body.lessonId || '');
      const partNumber = Number(body.partNumber);
      if (!lessonId || !Number.isInteger(partNumber)) {
        return NextResponse.json({ error: 'Missing lesson or part.' }, { status: 400 });
      }
      const ownership = await assertOwnsLesson(supabase, lessonId, user.id);
      if (ownership === null) return NextResponse.json({ error: 'Lesson not found.' }, { status: 404 });
      if (ownership === 'forbidden') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

      // Embedded delete: strip the entry from the part content array.
      if (body.deleteEmbedded === true) {
        const { data: part, error } = await supabase
          .from('ai_lesson_parts')
          .select('id, content')
          .eq('lesson_id', lessonId)
          .eq('part_number', partNumber)
          .maybeSingle();
        if (error) throw error;
        if (!part) return NextResponse.json({ error: 'Lesson part not found.' }, { status: 404 });
        const content = { ...((part as { content: Record<string, unknown> }).content ?? {}) };
        const visuals = Array.isArray(content.visuals) ? (content.visuals as { id?: string }[]) : [];
        const deleteIndex = Number(body.deleteEmbeddedIndex);
        if (Number.isInteger(deleteIndex) && deleteIndex >= 0 && deleteIndex < visuals.length) {
          visuals.splice(deleteIndex, 1);
          content.visuals = visuals;
        } else {
          content.visuals = visuals.filter((v) => v?.id !== id);
        }
        const { error: updateError } = await supabase
          .from('ai_lesson_parts')
          .update({ content })
          .eq('id', (part as { id: string }).id);
        if (updateError) throw updateError;
        return NextResponse.json({ ok: true, embedded: true });
      }

      let block: VisualBlock;
      try {
        block = normalizeVisualBlock({ id, type: body.type, version: body.version, data: body.data, style: body.style ?? {} });
      } catch {
        // PH25: validation detail stays server-side; the client gets the generic message.
        return NextResponse.json({ error: 'Invalid visual object.' }, { status: 400 });
      }
      await writeEmbeddedVisual(supabase, lessonId, partNumber, block);
      return NextResponse.json({ visual: block, embedded: true });
    }

    const { data: existing, error: fetchError } = await supabase
      .from('lesson_visual_objects')
      .select(ROW_SELECT)
      .eq('id', id)
      .maybeSingle();
    if (fetchError) throw fetchError;
    if (!existing) return NextResponse.json({ error: 'Visual object not found.' }, { status: 404 });
    const row = existing as VisualObjectRow;

    const ownership = await assertOwnsLesson(supabase, row.lesson_id, user.id);
    if (ownership === 'forbidden' || ownership === null) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    let block: VisualBlock;
    try {
      block = normalizeVisualBlock({
        id: row.id,
        type: body.type ?? row.type,
        version: row.version + 1,
        data: body.data ?? row.data,
        style: body.style ?? row.style ?? {},
      });
    } catch {
      // PH25: validation detail stays server-side; the client gets the generic message.
      return NextResponse.json({ error: 'Invalid visual object.' }, { status: 400 });
    }

    const { data: updated, error: updateError } = await supabase
      .from('lesson_visual_objects')
      .update({ type: block.type, version: row.version + 1, data: block.data, style: (block as { style?: unknown }).style ?? {} })
      .eq('id', id)
      .select(ROW_SELECT)
      .single();
    if (updateError) throw updateError;
    const updatedRow = updated as VisualObjectRow;
    return NextResponse.json({ visual: rowToBlock(updatedRow), row: updatedRow });
  } catch (err) {
    console.error('[lessons:visuals:patch]', err);
    return NextResponse.json({ error: 'Could not update the visual object.' }, { status: 500 });
  }
}

// ─── DELETE ──────────────────────────────────────────────────────────────────

export async function DELETE(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;
    const supabase = createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const url = new URL(req.url);
    const id = String(url.searchParams.get('id') || '');
    if (!id) return NextResponse.json({ error: 'Missing visual id.' }, { status: 400 });

    const { data: existing } = await supabase
      .from('lesson_visual_objects')
      .select('id, lesson_id, type, data')
      .eq('id', id)
      .maybeSingle();
    if (!existing) return NextResponse.json({ error: 'Visual object not found.' }, { status: 404 });
    const row = existing as { lesson_id: string; type: string; data: { title?: string } };
    const ownership = await assertOwnsLesson(supabase, row.lesson_id, user.id);
    if (ownership === 'forbidden' || ownership === null) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const { error } = await supabase.from('lesson_visual_objects').delete().eq('id', id);
    if (error) throw error;

    // Prune stale embedded copies (same type + title) from part content so a
    // deleted visual cannot resurface after reload.
    try {
      const expectedTitle = String(row.data?.title || '').trim().toLowerCase();
      const { data: parts } = await supabase
        .from('ai_lesson_parts')
        .select('id, content')
        .eq('lesson_id', row.lesson_id);
      for (const part of ((parts ?? []) as { id: string; content: Record<string, unknown> }[])) {
        const content = { ...(part.content ?? {}) };
        if (!Array.isArray(content.visuals) || content.visuals.length === 0) continue;
        const kept = (content.visuals as { type?: string; data?: { title?: string } }[]).filter(
          (v) =>
            !(
              v?.type === row.type &&
              String(v?.data?.title || '').trim().toLowerCase() === expectedTitle
            ),
        );
        if (kept.length !== (content.visuals as unknown[]).length) {
          await supabase.from('ai_lesson_parts').update({ content: { ...content, visuals: kept } }).eq('id', part.id);
        }
      }
    } catch (pruneError) {
      console.warn('[lessons:visuals:delete] embedded prune skipped', pruneError instanceof Error ? pruneError.message : pruneError);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[lessons:visuals:delete]', err);
    return NextResponse.json({ error: 'Could not delete the visual object.' }, { status: 500 });
  }
}
