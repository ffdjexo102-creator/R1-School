import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { hasMyFaatKey, getMyFaatKey } from '@/lib/faat/key-store';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * FAAT Agent execution — OpenCode as engine, Assistant Work Mode as UI.
 *
 * This route is the R1 FAAT Service that bridges Work Mode → OpenCode runtime.
 * It does NOT build an agent engine from scratch; it reuses OpenCode's
 * session/prompt/tool/runtime capabilities via @opencode-ai/sdk or via
 * direct Zen HTTP when the SDK is unavailable.
 *
 * Security: requireAuth + hasMyFaatKey (per-user Zen key), workspace traversal
 * checks, no auto-commit/push, no key leakage.
 */

// Simple in-memory session registry per-user (per-process). OpenCode itself persists sessions
// on disk, but we keep a lightweight map for the current Next.js instance, isolated by user.
const userSessions = new Map<string, Map<string, { id: string; title?: string; createdAt: string; workspace?: string }>>();
function getUserSessions(userId: string): Map<string, { id: string; title?: string; createdAt: string; workspace?: string }> {
  if (!userSessions.has(userId)) userSessions.set(userId, new Map());
  return userSessions.get(userId)!;
}

function isValidSessionId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9-_]{6,64}$/.test(id);
}

function sanitizeWorkspace(input: unknown): string {
  const raw = String(input ?? '').trim();
  if (!raw) return process.cwd();
  // Prevent traversal outside repo — only allow paths inside process.cwd()
  const cwd = process.cwd().replace(/\\/g, '/');
  const normalized = raw.replace(/\\/g, '/');
  // Allow absolute paths only if they are inside cwd, or relative paths
  if (normalized.startsWith('/')) {
    if (!normalized.startsWith(cwd)) return cwd;
    return normalized;
  }
  // Relative — join with cwd
  if (normalized.includes('..')) return cwd;
  return `${cwd}/${normalized}`.replace(/\/+/g, '/');
}

async function getOpencodeClient() {
  // Try to use the real SDK if available
  try {
    // @ts-ignore — optional dependency, may not be installed in all envs
    const { createOpencodeClient, createOpencode } = await import('@opencode-ai/sdk');
    // Try to connect to an existing server first (opencode serve on 4096)
    try {
      const client = createOpencodeClient({ baseUrl: 'http://127.0.0.1:4096' });
      const health = await (client as unknown as { global: { health: () => Promise<{ data?: { healthy?: boolean } }> } }).global.health().catch(() => null);
      if (health?.data?.healthy) return { client, close: () => {} };
    } catch {}
    // Start a new server bound to the workspace
    const instance = await createOpencode({ hostname: '127.0.0.1', port: 4096, timeout: 5000 }).catch(() => null);
    if (instance?.client) return { client: instance.client, close: () => instance.server?.close?.() };
    return null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const connected = await hasMyFaatKey();
  if (!connected) {
    return NextResponse.json({ error: 'Not connected. Please connect OpenCode Zen first.', code: 'not_connected' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const action = String(body.action ?? '').trim();

  // Workspace binding — always validate
  const workspace = sanitizeWorkspace(body.workspace);

  // Pro entitlement check — currently open to all authenticated users.
  // If a Pro system is added later, check here via canAccessPro() or similar.
  // For now, allow all authenticated (no bypass, just no gate).
  try {
    const supabase = createServerSupabaseClient();
    await supabase.rpc('get_my_roles');
  } catch {}
  // No Pro gate yet — all authenticated can use FAAT. This is intentional until billing exists.

  if (action === 'createSession') {
    const title = String(body.title ?? '').trim().slice(0, 120) || 'FAAT Session';
    const id = `faat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // Try OpenCode session create
    let opencodeSession: unknown = null;
    try {
      const oc = await getOpencodeClient();
      if (oc?.client) {
        const res = await (oc.client as unknown as { session: { create: (arg: unknown) => Promise<{ data?: unknown }> } }).session.create({
          body: { title, parentID: undefined }
        }).catch(() => null);
        if (res?.data) opencodeSession = res.data;
      }
    } catch {}

    // Fallback to local session if OpenCode unavailable
    const session = opencodeSession && typeof opencodeSession === 'object' && 'id' in (opencodeSession as Record<string, unknown>)
      ? (opencodeSession as { id: string; title?: string })
      : { id, title };

    getUserSessions(auth.user.id).set(session.id, { id: session.id, title: session.title || title, createdAt: new Date().toISOString(), workspace });

    return NextResponse.json({ session });
  }

  if (action === 'prompt') {
    const sessionId = String(body.sessionId ?? '').trim();
    const prompt = String(body.prompt ?? '').trim();
    const model = body.model as { providerID?: string; modelID?: string } | undefined;
    const editorContext = body.editorContext as { file?: string; selection?: string } | undefined;

    if (!prompt) return NextResponse.json({ error: 'Prompt is required.' }, { status: 400 });
    if (!sessionId || !isValidSessionId(sessionId) && !getUserSessions(auth.user.id).has(sessionId)) {
      // Allow any sessionId that exists in our map or is a valid OpenCode id
      if (!getUserSessions(auth.user.id).has(sessionId)) {
        // Try to verify via OpenCode
        let exists = false;
        try {
          const oc = await getOpencodeClient();
          if (oc?.client) {
            const res = await (oc.client as unknown as { session: { get: (arg: unknown) => Promise<{ data?: unknown }> } }).session.get({ path: { id: sessionId } }).catch(() => null);
            if (res?.data) exists = true;
          }
        } catch {}
        if (!exists) return NextResponse.json({ error: 'Session not found.' }, { status: 404 });
      }
    }

    const zenKey = await getMyFaatKey();
    if (!zenKey) return NextResponse.json({ error: 'Missing Zen key.' }, { status: 401 });

    // Try real OpenCode execution
    try {
      const oc = await getOpencodeClient();
      if (oc?.client) {
        const client = oc.client as unknown as {
          session: {
            prompt: (arg: unknown) => Promise<{ data?: { info?: unknown; parts?: unknown[] } }>;
          };
        };
        // Build prompt with workspace and editor context (concise, not entire repo)
        let fullPrompt = prompt;
        if (workspace) fullPrompt = `Workspace: ${workspace}\n\n${fullPrompt}`;
        if (editorContext?.file) fullPrompt += `\n\nCurrent file: ${editorContext.file}`;
        if (editorContext?.selection) fullPrompt += `\n\nSelected code:\n\`\`\`\n${editorContext.selection.slice(0, 4000)}\n\`\`\``;

        const result = await client.session.prompt({
          path: { id: sessionId },
          body: {
            parts: [{ type: 'text', text: fullPrompt }],
            model: model?.providerID && model?.modelID ? { providerID: model.providerID, modelID: model.modelID } : undefined,
          }
        } as unknown as never);

        // Extract reply and tool activity from OpenCode response
        const data = result?.data as { info?: { title?: string }; parts?: Array<{ type: string; text?: string; tool?: string; state?: string }> } | undefined;
        const parts = data?.parts ?? [];
        const textParts = parts.filter(p => p.type === 'text').map(p => p.text || '').join('\n');
        const toolParts = parts.filter(p => p.type === 'tool').map(p => `${p.tool || 'tool'}: ${p.state || ''}`);

        // Also fetch file diffs for the session
        let files: { path: string; status: string }[] = [];
        try {
          const diffRes = await (oc.client as unknown as { session: { diff: (arg: unknown) => Promise<{ data?: unknown }> } }).session.diff?.({ path: { id: sessionId } }).catch(() => null);
          const diffData = diffRes?.data as Array<{ path?: string; status?: string }> | undefined;
          if (Array.isArray(diffData)) {
            files = diffData.map(d => ({ path: String(d.path || ''), status: String(d.status || 'M') })).slice(0, 20);
          }
        } catch {}

        return NextResponse.json({
          reply: textParts || 'Done.',
          text: textParts,
          tools: toolParts,
          files,
          raw: data
        });
      }
    } catch (e) {
      console.error('[faat/agent] OpenCode prompt failed', e);
      return NextResponse.json(
        { error: 'OpenCode Agent unavailable. Please ensure the OpenCode engine is running and try again.', code: 'engine_unavailable' },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { error: 'OpenCode Agent unavailable. Please ensure the OpenCode engine is running and try again.', code: 'engine_unavailable' },
      { status: 503 }
    );
  }

  if (action === 'abort') {
    const sessionId = String(body.sessionId ?? '').trim();
    if (!sessionId) return NextResponse.json({ error: 'sessionId required.' }, { status: 400 });
    try {
      const oc = await getOpencodeClient();
      if (oc?.client) {
        await (oc.client as unknown as { session: { abort: (arg: unknown) => Promise<unknown> } }).session.abort({ path: { id: sessionId } }).catch(() => null);
      }
    } catch {}
    return NextResponse.json({ ok: true });
  }

  if (action === 'listSessions') {
    try {
      const oc = await getOpencodeClient();
      if (oc?.client) {
        const res = await (oc.client as unknown as { session: { list: () => Promise<{ data?: unknown }> } }).session.list().catch(() => null);
        if (res?.data) return NextResponse.json({ sessions: res.data });
      }
    } catch {}
    return NextResponse.json({ sessions: Array.from(getUserSessions(auth.user.id).values()) });
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
}
