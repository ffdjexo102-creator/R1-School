import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { newRequestId, resolveProject, workLog } from '@/lib/work/authz';
import { projectStorage, serverFileClient } from '@/lib/work/storage';
import { buildTree, executeTool } from '@/lib/work/tools';
import { WORK_SYSTEM_PROMPT, extractToolCalls, type R1ToolCall } from '@/lib/work/protocol';
import { requireZen } from '@/lib/work/zen';
import { resolveAllowedModel } from '@/lib/work/catalog';
import { ZenAuthError, loadUserZenKey, runZenTurn } from '@/lib/work/zen-client';
import { canAccessWorkBeta, WORK_BETA_FORBIDDEN } from '@/lib/beta/beta-access';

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
 * NATIVE R1 Work agent — direct OpenCode Zen, no local provider:
 *   UI → this route → authenticated user → user's Zen key (server-side) →
 *   https://opencode.ai/zen/* → approved Zen model → R1 tool calls →
 *   project-scoped filesystem → updated files/preview → UI.
 *
 * There is deliberately NO local OpenCode daemon/CLI/SDK, NO local provider
 * configuration, NO Gemini, NO OpenRouter, and NO fallback provider anywhere
 * in this path. A missing/invalid/revoked Zen key fails closed with
 * `zen_key_required` and zero model requests are sent.
 */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const requestId = newRequestId();
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  // Work Mode private Beta — admin-only (403 for students/teachers).
  if (!canAccessWorkBeta(auth.roles)) {
    return NextResponse.json({ error: WORK_BETA_FORBIDDEN.error, code: WORK_BETA_FORBIDDEN.code }, { status: 403 });
  }
  const limited = await rateLimit({ request: req, namespace: 'work-agent', limit: 20, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  // Zen key is MANDATORY (server-side presence gate, never client flags).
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

  // KEYLESS GUARANTEE: the user's own Zen key is loaded server-side BEFORE
  // any model/provider/tool work. Empty key → 401, zero outbound requests.
  const zenKey = await loadUserZenKey();
  if (!zenKey) {
    return NextResponse.json(
      { error: 'Work Mode requires your OpenCode API key. Connect it to continue.', code: 'zen_key_required' },
      { status: 401 }
    );
  }

  // The requested model must be one of R1's approved Zen catalog entries.
  // Anything else is rejected — never sent to Zen.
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
  const model = allowed.model;

  // Session binding: Work-owned UUID sessions in work_agent_sessions
  // (continuity key only — reasoning is stateless Zen HTTPS per request).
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
    try {
      sessionId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    } catch {
      sessionId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    await supabase.from('work_agent_sessions').insert({
      project_id: project.id,
      owner_id: auth.user.id,
      opencode_session_id: sessionId,
      model_provider: model.providerID ?? null,
      model_id: model.modelID ?? null,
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
      // DIRECT Zen call with the user's own key. No daemon, no SDK, no
      // local config, no other provider — see lib/work/zen-client.ts.
      const res = await runZenTurn({ apiKey: zenKey, model, system: WORK_SYSTEM_PROMPT, user: current });
      turnText = res.text;
      usage.input += res.usage.input;
      usage.output += res.usage.output;
      usage.reasoning += res.usage.reasoning;
      usage.cost += res.usage.cost;
      if (res.usage.model) usedModel = res.usage.model;
    } catch (e) {
      workLog(requestId, 'agent.turn.failed', { project: project.id, turn });
      if (e instanceof ZenAuthError) {
        return NextResponse.json(
          {
            error: 'Your OpenCode key is no longer valid. Reconnect it to keep using Work.',
            code: 'zen_key_required',
          },
          { status: 401 }
        );
      }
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
      executed.push({ name: call.name, ok: outcome.ok, summary: summarizeCall(call, outcome.ok, outcome.result) });
      results.push(`Tool ${call.name} ${outcome.ok ? 'OK' : `FAILED: ${outcome.error ?? 'error'}`}${outcome.ok && outcome.result ? ` ${JSON.stringify(outcome.result).slice(0, 2000)}` : ''}`);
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
    model: usedModel ?? `opencode/${model.modelID}`,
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

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  // Session history for a project (Work-owned session ids bound to this project).
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  // Work Mode private Beta — admin-only (403 for students/teachers).
  if (!canAccessWorkBeta(auth.roles)) {
    return NextResponse.json({ error: WORK_BETA_FORBIDDEN.error, code: WORK_BETA_FORBIDDEN.code }, { status: 403 });
  }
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
