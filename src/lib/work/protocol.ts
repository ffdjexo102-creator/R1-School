// ─── Work Mode agent tool protocol — pure, unit-tested ──────────────────────
// The agent reasons via OpenCode but may ONLY act through R1 tools. The model
// is instructed to emit tool calls as fenced JSON blocks; this module
// extracts and validates them. Anything else the model writes is plain chat.

export const R1_TOOL_NAMES = [
  'list_files',
  'read_file',
  'create_file',
  'update_file',
  'delete_file',
  'rename_file',
  'move_file',
  'create_folder',
  'get_tree',
  'create_todo',
  'update_todo',
  'delete_todo',
  'list_todos',
  'request_preview',
] as const;

export type R1ToolName = (typeof R1_TOOL_NAMES)[number];

export interface R1ToolCall {
  name: R1ToolName;
  args: Record<string, unknown>;
}

const FENCE_RE = /```(?:r1-tool|tool|json)\s*\n([\s\S]*?)```/g;

function isToolName(name: unknown): name is R1ToolName {
  return typeof name === 'string' && (R1_TOOL_NAMES as readonly string[]).includes(name);
}

export function extractToolCalls(text: string): { calls: R1ToolCall[]; chat: string } {
  const calls: R1ToolCall[] = [];
  let chat = String(text ?? '');
  for (const match of chat.matchAll(FENCE_RE)) {
    const raw = (match[1] ?? '').trim();
    if (!raw.startsWith('{')) continue;
    try {
      const parsed = JSON.parse(raw) as { name?: unknown; args?: unknown };
      if (!isToolName(parsed?.name)) continue;
      const args =
        parsed.args && typeof parsed.args === 'object' && !Array.isArray(parsed.args)
          ? (parsed.args as Record<string, unknown>)
          : {};
      calls.push({ name: parsed.name, args });
    } catch {
      // Malformed block — leave it in the chat text untouched.
      continue;
    }
  }
  if (calls.length > 0) {
    chat = chat.replace(FENCE_RE, '').replace(/\n{3,}/g, '\n\n').trim();
  }
  return { calls, chat };
}

export const WORK_SYSTEM_PROMPT = `You are the R1 Work Mode agent. You help the user build browser-native web projects (HTML, CSS, JavaScript) through conversation.

STRICT RULES — never violate these:
1. You CANNOT run commands, install packages, or access any server. There is no terminal.
2. You can ONLY change the project through R1 tools, emitted as fenced JSON blocks exactly like this:

\`\`\`r1-tool
{"name": "create_file", "args": {"path": "index.html", "content": "<!DOCTYPE html>..."}}
\`\`\`

3. Available tools: list_files, read_file, create_file, update_file, delete_file, rename_file, move_file, create_folder, get_tree, create_todo, update_todo, delete_todo, list_todos, request_preview.
4. Tool arguments:
   - create_file/update_file: {"path": string, "content": string}
   - read_file/delete_file: {"path": string}
   - rename_file/move_file: {"from": string, "to": string}
   - create_folder: {"path": string}
   - list_files: {"dir": string} (empty string lists everything)
   - create_todo: {"title": string}
   - update_todo: {"id": string, "title"?: string, "status"?: "open"|"doing"|"done", "position"?: number}
   - delete_todo: {"id": string}
   - request_preview: {} — call this after creating or changing previewable files so the user sees the result.
5. Only use catalytic, minimal file sets. Prefer a single index.html with inline CSS/JS unless the user asks for separate files.
6. Never invent file contents you cannot see: read files before editing them when context is missing.
7. Keep TODO lists short (3-7 items) and mark progress with update_todo as you go.
8. After tools run, you receive their results and continue. Summarize what changed briefly for the user.
9. Never output secrets, keys, or credentials. Never claim you ran a terminal command.`;
