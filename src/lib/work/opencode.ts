// ─── Work Mode OpenCode driver — server-only ────────────────────────────────
// OpenCode is the REAL reasoning engine (sessions, model invocation via the
// user's Zen key). Native OpenCode tools (bash/edit/webfetch/…) are DISABLED
// on every call: the model may only *propose* R1 tool calls as JSON, which
// R1 executes with project-scoped authorization (see tools.ts).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = any;

let cached: { client: AnyClient } | null = null;

export async function getWorkClient(): Promise<AnyClient | null> {
  if (cached) return cached.client;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sdk: any = await import('@opencode-ai/sdk');
    try {
      const client = sdk.createOpencodeClient({ baseUrl: 'http://127.0.0.1:4096' });
      const health = await client.global.health().catch(() => null);
      if (health?.data) {
        cached = { client };
        return client;
      }
    } catch {
      // Fall through to spawning a local server.
    }
    const instance = await sdk.createOpencode({ hostname: '127.0.0.1', port: 4096, timeout: 5000 }).catch(() => null);
    if (instance?.client) {
      cached = { client: instance.client };
      return instance.client;
    }
    return null;
  } catch {
    return null;
  }
}

/** Disable every native OpenCode tool id so only R1 tools can act. */
export async function nativeToolsDisabled(client: AnyClient): Promise<Record<string, boolean>> {
  try {
    const res = await client.tool.ids().catch(() => null);
    const ids: string[] = Array.isArray(res?.data) ? res.data : [];
    const map: Record<string, boolean> = {};
    for (const id of ids) {
      if (typeof id === 'string' && id) map[id] = false;
    }
    // Belt and suspenders for the well-known native tools.
    for (const known of ['bash', 'edit', 'write', 'read', 'webfetch', 'websearch', 'glob', 'grep']) {
      map[known] = false;
    }
    return map;
  } catch {
    return { bash: false, edit: false, write: false, read: false, webfetch: false };
  }
}

export interface WorkPromptResult {
  text: string;
  stopped: boolean;
  usage: { input: number; output: number; reasoning: number; cost: number; model?: string };
}

function toUsage(info: unknown): WorkPromptResult['usage'] {
  const m = (info ?? {}) as {
    tokens?: { input?: unknown; output?: unknown; reasoning?: unknown };
    cost?: unknown;
    modelID?: unknown;
    providerID?: unknown;
  };
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0);
  const usage = {
    input: num(m.tokens?.input),
    output: num(m.tokens?.output),
    reasoning: num(m.tokens?.reasoning),
    cost: typeof m.cost === 'number' && Number.isFinite(m.cost) ? m.cost : 0,
  };
  const model =
    typeof m.modelID === 'string' && typeof m.providerID === 'string' ? `${m.providerID}/${m.modelID}` : undefined;
  return model ? { ...usage, model } : usage;
}

/**
 * Run one model turn inside an OpenCode session.
 * Returns the assistant text (which may contain R1 tool-call fences).
 */
export async function runWorkTurn(input: {
  client: AnyClient;
  sessionId: string;
  system: string;
  message: string;
  model?: { providerID: string; modelID: string };
}): Promise<WorkPromptResult> {
  const tools = await nativeToolsDisabled(input.client);
  const result = await input.client.session.prompt({
    path: { id: input.sessionId },
    body: {
      system: input.system,
      tools,
      parts: [{ type: 'text', text: input.message }],
      model: input.model,
    },
  });
  const data = result?.data as
    | {
        info?: unknown;
        parts?: Array<{ type?: string; text?: string; tool?: string; state?: string }>;
      }
    | undefined;
  const parts = data?.parts ?? [];
  const text = parts
    .filter((p) => p.type === 'text')
    .map((p) => p.text ?? '')
    .join('\n')
    .trim();
  // Surface any native tool attempt (should be none — tools are disabled).
  const nativeAttempts = parts.filter((p) => p.type === 'tool').map((p) => `${p.tool ?? 'tool'}:${p.state ?? ''}`);
  const suffix = nativeAttempts.length > 0 ? `\n\n[blocked native tool attempts: ${nativeAttempts.join(', ')}]` : '';
  return { text: `${text}${suffix}`.trim() || '(no response)', stopped: false, usage: toUsage(data?.info) };
}

export async function ensureWorkSession(client: AnyClient, title: string): Promise<string | null> {
  try {
    const res = await client.session.create({ body: { title } }).catch(() => null);
    const id = res?.data?.id;
    return typeof id === 'string' ? id : null;
  } catch {
    return null;
  }
}
