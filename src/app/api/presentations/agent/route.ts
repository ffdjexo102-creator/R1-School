import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { migratePresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';
import { validatePresentation } from '@/lib/presentations/validator';
import { buildAgentContext } from '@/lib/presentations/agent/context';
import { AGENT_FIELD_GUIDE, buildAgentSystemPrompt, buildAgentUserPrompt } from '@/lib/presentations/agent/prompts';
import { runAgentTurn, AgentError } from '@/lib/presentations/agent/model';
import { runPipeline } from '@/lib/presentations/agent/pipeline';
import type { PipelineSuccess } from '@/lib/presentations/agent/pipeline';
import { AgentOpSchema, assertNoDangerousMarkup } from '@/lib/presentations/agent/ops-schema';

export const runtime = 'nodejs';

const RequestSchema = z.object({
  presentationId: z.string().trim().min(1).max(80),
  action: z.enum(['plan', 'apply']),
  intent: z.string().trim().min(1).max(2000).optional(),
  slideId: z.string().trim().min(1).max(80).optional(),
  selection: z.object({ elementIds: z.array(z.string().trim().min(1).max(80)).max(50).optional() }).optional(),
  operations: z.array(z.unknown()).max(120).optional(),
  label: z.string().trim().max(120).optional(),
});

// Prevent concurrent conflicting AI transactions on the same presentation.
const LOCKS = new Map<string, number>();
const LOCK_TTL_MS = 90_000;

function acquireLock(id: string): boolean {
  const now = Date.now();
  const held = LOCKS.get(id);
  if (held && now - held < LOCK_TTL_MS) return false;
  LOCKS.set(id, now);
  return true;
}

function releaseLock(id: string): void {
  LOCKS.delete(id);
}

async function loadOwned(supabase: ReturnType<typeof createServerSupabaseClient>, id: string, userId: string) {
  const { data } = await supabase
    .from('presentations')
    .select('id,title,document,theme,version')
    .eq('id', id)
    .eq('creator_id', userId)
    .maybeSingle();
  return data as null | { id: string; title: string; document: unknown; theme: unknown; version: number };
}

async function saveDocument(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  id: string,
  userId: string,
  doc: Presentation,
  label: string,
): Promise<{ version: number }> {
  const { data: row } = await supabase
    .from('presentations')
    .select('version')
    .eq('id', id)
    .eq('creator_id', userId)
    .maybeSingle();
  const version = ((row as { version?: number } | null)?.version ?? 1) + 1;
  const { error } = await supabase
    .from('presentations')
    .update({ document: doc, theme: doc.theme, title: doc.title, version })
    .eq('id', id)
    .eq('creator_id', userId);
  if (error) throw new Error('Could not save the AI result.');
  await supabase.from('presentation_versions').insert({
    presentation_id: id,
    version,
    label: label.slice(0, 200),
    snapshot: doc,
  });
  return { version };
}

export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'presentations-agent', limit: 20, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'Invalid request.' }] }, { status: 400 });
  }
  const { presentationId, action, intent, slideId, selection, operations, label } = parsed.data;

  if (!acquireLock(presentationId)) {
    return NextResponse.json(
      { status: 'error', errors: [{ index: -1, op: '*', message: 'An AI transaction is already running for this presentation. Wait for it to finish.' }] },
      { status: 409 },
    );
  }
  try {
    const supabase = createServerSupabaseClient();
    const row = await loadOwned(supabase, presentationId, auth.user.id);
    if (!row) return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'Not found.' }] }, { status: 404 });

    let doc: Presentation;
    try {
      doc = migratePresentation(row.document);
    } catch {
      return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'Stored document is invalid.' }] }, { status: 500 });
    }

    const defaultSlideId = slideId ?? doc.slides[0]?.id ?? '';
    const elementIds = selection?.elementIds ?? [];

    if (action === 'plan') {
      if (!intent) {
        return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'Describe what you want the agent to do.' }] }, { status: 400 });
      }
      const ctx = buildAgentContext(doc, { slideId: defaultSlideId || null, elementIds });
      let modelOps;
      let modelDestructive = false;
      try {
        // Token budget scales with requested slide count (generation needs
        // room for complete JSON; truncation otherwise fails extraction).
        const slideAsk = intent.match(/(\d+)\s*-?\s*slides?/i);
        const requested = slideAsk ? Math.max(1, Math.min(20, parseInt(slideAsk[1], 10))) : 0;
        const budget = requested > 3 ? Math.min(32000, 4000 + requested * 2600) : 6000;
        const { response } = await runAgentTurn(buildAgentSystemPrompt(), buildAgentUserPrompt(intent, ctx), undefined, AGENT_FIELD_GUIDE, budget);
        modelOps = response.operations;
        modelDestructive = response.destructive;
      } catch (e) {
        if (e instanceof AgentError) {
          const status = e.code === 'no_key' ? 401 : e.code === 'safety' ? 422 : 502;
          return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: e.message }] }, { status });
        }
        throw e;
      }
      const result = runPipeline(doc, modelOps, defaultSlideId, modelDestructive);
      if (!result.ok) {
        return NextResponse.json({ status: 'error', errors: result.errors }, { status: 422 });
      }
      if (result.needsPreview) {
        return NextResponse.json({ status: 'preview' as const, operations: modelOps, summary: result.summary });
      }
      return commitResult(supabase, presentationId, auth.user.id, result, label ?? intent.slice(0, 120));
    }

    // action === 'apply': client sends back preview ops; NEVER trust them —
    // re-validate every op from scratch.
    if (!operations || operations.length === 0) {
      return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'No operations to apply.' }] }, { status: 400 });
    }
    const clean: Parameters<typeof runPipeline>[1] = [];
    const errors: { index: number; op: string; message: string }[] = [];
    operations.forEach((raw, i) => {
      const p = AgentOpSchema.safeParse(raw);
      if (!p.success) {
        const first = p.error.issues[0];
        errors.push({ index: i, op: (raw as { op?: string })?.op ?? '?', message: first ? `${first.path.join('.')} — ${first.message}` : 'invalid op' });
        return;
      }
      try {
        assertNoDangerousMarkup(raw, `operations[${i}]`);
        clean.push(p.data);
      } catch (e) {
        errors.push({ index: i, op: p.data.op, message: e instanceof Error ? e.message : 'rejected' });
      }
    });
    if (errors.length > 0) {
      return NextResponse.json({ status: 'error', errors }, { status: 422 });
    }
    const result = runPipeline(doc, clean, defaultSlideId, false);
    if (!result.ok) {
      return NextResponse.json({ status: 'error', errors: result.errors }, { status: 422 });
    }
    return commitResult(supabase, presentationId, auth.user.id, result, label ?? 'AI edit');
  } finally {
    releaseLock(presentationId);
  }
}

async function commitResult(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  presentationId: string,
  userId: string,
  result: PipelineSuccess,
  label: string,
) {
  // Final whole-document gate before persistence.
  const check = validatePresentation(result.document);
  if (!check.valid) {
    return NextResponse.json(
      { status: 'error', errors: [{ index: -1, op: '*', message: `AI result failed validation: ${check.issues[0]?.message}` }] },
      { status: 422 },
    );
  }
  const { version } = await saveDocument(supabase, presentationId, userId, result.document, `AI: ${label}`.slice(0, 200));
  return NextResponse.json({ status: 'applied' as const, document: result.document, summary: result.summary, version });
}
