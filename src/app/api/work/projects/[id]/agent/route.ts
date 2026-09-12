import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { newRequestId, resolveProject, workLog } from '@/lib/work/authz';
import { projectStorage, serverFileClient } from '@/lib/work/storage';
import { buildTree, executeTool } from '@/lib/work/tools';
import { WORK_SYSTEM_PROMPT, extractToolCalls, type R1ToolCall } from '@/lib/work/protocol';
import { ensureWorkSession, getWorkClient, runWorkTurn } from '@/lib/work/opencode';
import { requireZen } from '@/lib/work/zen';
import { resolveAllowedModel } from '@/lib/work/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const MAX_TURNS = 4;
const MAX_CALLS_PER_TURN = 8;
const MAX_CONTEXT_FILES = 30;
const MAX_CONTEXT_BYTES = 40000;

/**
 * POST /api/work/projects/[id]/agent
 * Body: { message: string, sessionId?: string, model?: string (catalog id) }
 *
 * OpenCode is the reasoning engine (user's Zen key, FREE catalog model).
 * Native OpenCode tools are disabled on every call; the model may only
 * propose R1 tool calls, which R1 executes with project-scoped
 * authorization. Gemini is never consulted.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const requestId = newRequestId();
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'work-agent', limit: 20, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  // Zen key is MANDATORY (server-side, never client flags).
  // Gemini never unlocks Work Mode.
  const zen = await requireZen();
  if (zen) return zen;

  const resolved = await resolveProject(params.id, auth.user.id, 'write');
  if (!resolved.ok) return NextResponse.json({ error: resolved.error, code: resolved.code }, { status: resolved.status });
  const { project } = resolved.value;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const message = String(body.message ?? '').trim().slice(0, 8000);
  if (!message) return NextResponse.json({ error: 'Message is required.', code: 'invalid_message' }, { status: 400 });

  const supabase = serverFileClient();
  let storage;
  try {
    storage = await projectStorage(project);
  } catch {
    return NextResponse.json({ error: 'File storage is temporarily unavailable.', code: 'storage_unavailable' }, { status: 503 });
  }

  const client = await getWorkClient();
  if (!client) {
    workLog(requestId, 'agent.engine.unavailable', { project: project.id });
    return NextResponse.json(
      { error: 'The agent engine is unavailable. Please try again shortly.', code: 'engine_unavailable' },
      { status: 503 }
    );
  }

  // The requested model must be one of R1's approved Zen Free catalog
  // entries. Anything else is rejected — never passed to OpenCode.
  // Accepts the catalog id ("big-pickle") or a {providerID,modelID} pair.
  const rawModel = body.model as string | { providerID?: string; modelID?: string } | undefined;
  const requestedId =
    typeof rawModel === 'string'
      ? rawModel
      : rawModel && typeof rawModel === 'object'
        ? rawModel
        : '';
  const allowed = resolveAllowedModel(requestedId);
  if (!allowed.ok) {
    workLog(requestId, 'agent.model.rejected', { project: project.id });
    return NextResponse.json({ error: allowed.error, code: allowed.code }, { status: 400 });
  }
  const model = { providerID: allowed.model.providerID, modelID: allowed.model.modelID };

  // Resolve or create the OpenCode session, bound to this project+user.
  let sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
  if (sessionId) {
    const { data } = await supabase
      .from('work_agent_sessions')
      .select('opencode_session_id')
      .eq('project_id', project.id)
      .eq('owner_id', auth.user.id)
      .eq('opencode_session_id', sessionId)
      .maybeSingle();
    if (!data) sessionId = '';
  }
  if (!sessionId) {
    const created = await ensureWorkSession(client, `Work: ${project.name}`.slice(0, 120));
    if (!created) {
      return NextResponse.json(
        { error: 'Could not start an agent session. Please try again.', code: 'engine_unavailable' },
        { status: 503 }
      );
    }
    sessionId = created;
    await supabase.from('work_agent_sessions').insert({
      project_id: project.id,
      owner_id: auth.user.id,
      opencode_session_id: sessionId,
      model_provider: model?.providerID ?? null,
      model_id: model?.modelID ?? null,
    });
  }

  // Project context for the first turn (paths + truncated contents).
  const { data: fileRows } = await supabase
    .from('work_files')
    .select('id, path, content, storage_backend, storage_key, mime')
    .eq('project_id', project.id)
    .neq('mime', 'inode/directory')
    .order('path')
    .limit(MAX_CONTEXT_FILES + 5);
  const rows = ((fileRows ?? []) as { id: string; path: string; content: string; storage_backend: string; storage_key: string | null; mime: string }[]).slice(
    0,
    MAX_CONTEXT_FILES
  );
  let budget = MAX_CONTEXT_BYTES;
  const contextParts: string[] = [];
  for (const row of rows) {
    if (budget <= 0) break;
    let content = '';
    try {
      content = await storage.readContent(project, row);
    } catch {
      content = '';
    }
    const slice = content.slice(0, budget);
    budget -= slice.length;
    contextParts.push(`--- ${row.path} ---\n${slice}`);
  }
  const contextBlock =
    contextParts.length > 0
      ? `\n\nCurrent project "${project.name}" files:\n${contextParts.join('\n')}`
      : `\n\nThe project "${project.name}" is currently empty.`;

  const executed: { name: string; ok: boolean; summary: string }[] = [];
  let previewRequested = false;
  let reply = '';
  let current = `${message}${contextBlock}`;
  const usage = { input: 0, output: 0, reasoning: 0, cost: 0 };
  let usedModel: string | undefined;

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    let turnText: string;
    try {
      const res = await runWorkTurn({ client, sessionId, system: WORK_SYSTEM_PROMPT, message: current, model });
      turnText = res.text;
      usage.input += res.usage.input;
      usage.output += res.usage.output;
      usage.reasoning += res.usage.reasoning;
      usage.cost += res.usage.cost;
      if (res.usage.model) usedModel = res.usage.model;
    } catch (e) {
      workLog(requestId, 'agent.turn.failed', { project: project.id, turn });
      const text = e instanceof Error ? `${e.message} ${(e as { cause?: unknown }).cause ?? ''}` : String(e ?? '');
      // Expired/revoked/quota-exhausted Zen credentials re-lock Work.
      if (/401|unauthorized|forbidden|invalid[^a-z]*key|expired|quota|402|payment/i.test(text)) {
        return NextResponse.json(
          {
            error: 'Your OpenCode key is no longer valid. Reconnect it to keep using Work.',
            code: 'zen_key_required',
          },
          { status: 401 }
        );
      }
      return NextResponse.json(
        { error: 'The agent did not respond. Please try again.', code: 'engine_error', sessionId },
        { status: 502 }
      );
    }
    const { calls, chat } = extractToolCalls(turnText);
    if (chat) reply = chat;
    const batch = calls.slice(0, MAX_CALLS_PER_TURN);
    if (batch.length === 0) break;

    const results: string[] = [];
    for (const call of batch) {
      const outcome = await executeTool(supabase, storage, project, call as R1ToolCall);
      if (call.name === 'request_preview' && outcome.ok) previewRequested = true;
      const summary = outcome.ok ? 'OK' : `FAILED: ${outcome.error ?? 'error'}`;
      executed.push({ name: call.name, ok: outcome.ok, summary: summarizeCall(call, outcome.ok, outcome.result) });
      results.push(`Tool ${call.name} ${summary}${outcome.ok && outcome.result ? ` ${JSON.stringify(outcome.result).slice(0, 2000)}` : ''}`);
      workLog(requestId, 'agent.tool', { project: project.id, tool: call.name, ok: outcome.ok });
    }
    if (batch.length < calls.length) {
      results.push(`(${calls.length - batch.length} further tool calls were skipped for safety.)`);
    }
    current = `Tool results:\n${results.join('\n')}\n\nContinue the user's task. If everything the user asked for is done, reply with a brief summary and no further tool calls.`;
  }

  // Fresh tree so the UI reflects the actual persisted state.
  const { data: finalRows } = await supabase
    .from('work_files')
    .select('path')
    .eq('project_id', project.id)
    .order('path');
  const tree = buildTree(((finalRows ?? []) as { path: string }[]).map((r) => r.path));

  workLog(requestId, 'agent.done', { project: project.id, tools: executed.length, preview: previewRequested });
  return NextResponse.json({
    reply: reply || 'Done.',
    tools: executed,
    preview: previewRequested,
    sessionId,
    tree,
    usage,
    model: usedModel ?? (model ? `${model.providerID}/${model.modelID}` : undefined),
  });
}

function summarizeCall(call: R1ToolCall, ok: boolean, result?: Record<string, unknown>): string {
  if (!ok) return 'failed';
  const args = call.args;
  const at = (v: unknown): string => (typeof v === 'string' ? v : '');
  switch (call.name) {
    case 'create_file':
      return `created ${at(args.path)}`;
    case 'update_file':
      return `updated ${at(args.path)}`;
    case 'delete_file':
      return `deleted ${at(args.path)}`;
    case 'rename_file':
    case 'move_file':
      return `moved ${at(args.from)} to ${at(args.to)}`;
    case 'create_folder':
      return `created folder ${at(args.path)}`;
    case 'create_todo':
      return `added TODO ${(result?.todo as { title?: string } | undefined)?.title ?? ''}`;
    case 'update_todo':
      return `updated TODO ${(result?.todo as { title?: string } | undefined)?.title ?? ''}`;
    case 'delete_todo':
      return 'removed TODO';
    case 'request_preview':
      return 'preview requested';
    default:
      return 'done';
  }
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  // Session history for a project (OpenCode session ids bound to this project).
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const resolved = await resolveProject(params.id, auth.user.id, 'read');
  if (!resolved.ok) return NextResponse.json({ error: resolved.error, code: resolved.code }, { status: resolved.status });
  void req;
  const supabase = createServerSupabaseClient();
  const { data } = await supabase
    .from('work_agent_sessions')
    .select('id, opencode_session_id, model_provider, model_id, created_at')
    .eq('project_id', resolved.value.project.id)
    .eq('owner_id', auth.user.id)
    .order('created_at', { ascending: false })
    .limit(20);
  return NextResponse.json({ sessions: data ?? [] });
}
