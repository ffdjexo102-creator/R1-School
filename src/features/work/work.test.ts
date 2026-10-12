import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { WorkProject } from '@/lib/work/authz';
import {
  PREVIEW_SANDBOX,
  buildPreviewDocument,
  resolveRelative,
  rewriteAssetUrls,
} from '@/features/work/preview';
import { extractToolCalls, R1_TOOL_NAMES } from '@/lib/work/protocol';
import {
  MAX_FILE_BYTES,
  basename,
  isEditableText,
  isWithinDir,
  mimeForPath,
  normalizeWorkPath,
  validateWorkPath,
} from '@/lib/work/paths';

describe('preview sandbox', () => {
  it('sandbox allows scripts but never same-origin', () => {
    expect(PREVIEW_SANDBOX).toContain('allow-scripts');
    expect(PREVIEW_SANDBOX).not.toContain('allow-same-origin');
  });

  it('builds from index.html and injects the error hook', () => {
    const built = buildPreviewDocument([{ path: 'index.html', content: '<html><head></head><body>hi</body></html>' }]);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.entry).toBe('index.html');
    expect(built.html).toContain('r1-preview-error');
  });

  it('falls back to another html file with a warning', () => {
    const built = buildPreviewDocument([{ path: 'page.html', content: '<h1>x</h1>' }]);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.entry).toBe('page.html');
    expect(built.warnings.length).toBeGreaterThan(0);
  });

  it('generates a shell from script.js/styles.css', () => {
    const built = buildPreviewDocument([
      { path: 'styles.css', content: 'body{color:red}' },
      { path: 'script.js', content: 'console.log(1)' },
    ]);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.html).toContain('script.js');
  });

  it('errors honestly when nothing is previewable', () => {
    const built = buildPreviewDocument([{ path: 'notes.txt', content: 'hello' }]);
    expect(built.ok).toBe(false);
  });

  it('leaves absolute, data, and CDN urls untouched', () => {
    const html = '<script src="https://cdn.example.com/a.js"></script><img src="data:image/png;base64,x">';
    const out = rewriteAssetUrls(html, 'index.html', () => 'blob:x');
    expect(out).toBe(html);
  });

  it('resolves relative refs against the entry folder', () => {
    expect(resolveRelative('pages/a.html', '../style.css')).toBe('style.css');
    expect(resolveRelative('index.html', './app.js')).toBe('app.js');
    expect(resolveRelative('index.html', 'https://x.com/a.js')).toBeNull();
    expect(resolveRelative('index.html', '../../evil.js')).toBeNull();
  });
});

describe('work paths', () => {
  it('accepts normal nested paths', () => {
    expect(validateWorkPath('pages/about.html')).toEqual({ ok: true, path: 'pages/about.html' });
  });

  it('normalizes slashes and leading separators', () => {
    expect(normalizeWorkPath('\\pages\\\\a.html')).toBe('pages/a.html');
    expect(validateWorkPath('/index.html')).toEqual({ ok: true, path: 'index.html' });
  });

  it('rejects traversal, empty, absolute escapes', () => {
    expect(validateWorkPath('../secret').ok).toBe(false);
    expect(validateWorkPath('a/../../b').ok).toBe(false);
    expect(validateWorkPath('').ok).toBe(false);
    expect(validateWorkPath('a/./b').ok).toBe(false);
  });

  it('rejects over-deep and over-long paths', () => {
    expect(validateWorkPath(new Array(15).fill('a').join('/')).ok).toBe(false);
    expect(validateWorkPath(`a/${'x'.repeat(600)}`).ok).toBe(false);
  });

  it('mime + editable mapping', () => {
    expect(mimeForPath('a.html')).toBe('text/html');
    expect(mimeForPath('a.css')).toBe('text/css');
    expect(isEditableText('app.js')).toBe(true);
    expect(isEditableText('photo.png')).toBe(false);
    expect(basename('a/b/c.js')).toBe('c.js');
    expect(isWithinDir('a/b/c', 'a/b')).toBe(true);
    expect(isWithinDir('a/bc', 'a/b')).toBe(false);
  });

  it('file size budget constant is sane', () => {
    expect(MAX_FILE_BYTES).toBe(256 * 1024);
  });
});

describe('agent tool protocol', () => {  it('extracts fenced tool calls and strips them from chat', () => {
    const text = 'Working on it.\n```r1-tool\n{"name": "create_file", "args": {"path": "index.html", "content": "x"}}\n```\nDone soon.';
    const { calls, chat } = extractToolCalls(text);
    expect(calls).toHaveLength(1);
    expect(calls[0].name).toBe('create_file');
    expect(chat).not.toContain('r1-tool');
    expect(chat).toContain('Working on it.');
  });

  it('ignores unknown tools and malformed json', () => {
    const { calls } = extractToolCalls('```r1-tool\n{"name": "rm_rf", "args": {}}\n```\n```r1-tool\nnot json\n```');
    expect(calls).toHaveLength(0);
  });

  it('exposes exactly the R1 tool allowlist (no shell)', () => {
    expect(R1_TOOL_NAMES).not.toContain('bash');
    expect(R1_TOOL_NAMES).not.toContain('shell');
    expect(R1_TOOL_NAMES).not.toContain('exec');
    expect(R1_TOOL_NAMES).toContain('create_file');
    expect(R1_TOOL_NAMES).toContain('request_preview');
  });
});

const ROOT = path.resolve(__dirname, '..', '..', '..');
function readSrc(rel: string): string {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

describe('Work Mode security contracts', () => {
  it('Gemini never unlocks Work (agent route has no Gemini dependency)', () => {
    const agent = readSrc('src/app/api/work/projects/[id]/agent/route.ts');
    expect(agent).toContain('requireZen');
    expect(readSrc('src/lib/work/zen.ts')).toContain('hasMyFaatKey');
    expect(agent).not.toContain('resolveAiKey');
    expect(agent).not.toContain('getMyGeminiKey');
    expect(agent).not.toContain('GEMINI');
  });

  it('missing Zen key blocks the agent with a clear code', () => {
    const agent = readSrc('src/app/api/work/projects/[id]/agent/route.ts');
    expect(agent).toContain('zen_key_required');
    expect(agent).toContain('401');
  });

  it('selected model is forwarded DIRECTLY to Zen (no local daemon)', () => {
    const agent = readSrc('src/app/api/work/projects/[id]/agent/route.ts');
    expect(agent).toContain('providerID');
    expect(agent).toContain('modelID');
    expect(agent).toContain('runZenTurn');
    expect(agent).toContain('loadUserZenKey');
    expect(agent).not.toContain('getWorkClient');
    expect(agent).not.toContain('@opencode-ai/sdk');
    expect(agent).not.toContain('127.0.0.1');
  });

  it('engine token usage is surfaced (never invented)', () => {
    const agent = readSrc('src/app/api/work/projects/[id]/agent/route.ts');
    expect(agent).toContain('usage');
    const driver = readSrc('src/lib/work/zen-client.ts');
    expect(driver).toContain('prompt_tokens');
    expect(driver).toContain('cost');
    expect(driver).not.toContain('127.0.0.1');
    expect(driver).not.toContain('@opencode-ai/sdk');
  });

  it('no local OpenCode daemon remains in the Work stack', () => {
    for (const rel of [
      'src/app/api/work/projects/[id]/agent/route.ts',
      'src/lib/work/zen-client.ts',
      'src/lib/work/catalog.ts',
    ]) {
      const src = readSrc(rel);
      expect(src).not.toContain('getWorkClient');
      expect(src).not.toContain('createOpencode');
      expect(src).not.toContain('127.0.0.1');
      expect(src).not.toContain('localhost:4096');
    }
    expect(readSrc('src/lib/work/zen-client.ts')).toContain('https://opencode.ai/zen/v1');
  });

  it('Work UI gates on Zen before rendering any workspace', () => {
    const ui = readSrc('src/features/work/WorkMode.tsx');
    expect(ui).toContain('Mandatory Zen gate');
    expect(ui).toContain('Connect OpenCode Zen to enter Work');
    // Fail-closed: the gate hides the workspace while the connection state
    // is still being checked (no workspace on slow networks/hangs/refresh).
    expect(ui).toContain('if (!zenConnected)');
    expect(ui).toContain('Checking OpenCode Zen connection');
    // Chat-first with the inspector on the right, R1 Work branding.
    expect(ui).toContain('R1 Work');
    expect(ui).toContain('Powered by OpenCode');
    expect(ui).not.toContain('RStudio');
    expect(ui).toContain('formatUsage');
  });

  it('no Drive or R2 dependency remains in the Work stack', () => {
    for (const rel of [
      'src/lib/work/storage.ts',
      'src/lib/work/tools.ts',
      'src/app/api/work/projects/route.ts',
    ]) {
      const src = readSrc(rel);
      expect(src).not.toMatch(/googleapis|drive\.files|R1_DRIVE_/);
      expect(src).not.toMatch(/client-s3|R2_BUCKET|R2_ACCOUNT|r2_key/);
    }
    expect(readSrc('src/lib/work/storage.ts')).toContain('work-files');
  });
});

describe('Zen BYOK gate + send guard', () => {
  const ui = () => readSrc('src/features/work/WorkMode.tsx');
  const api = () => readSrc('src/features/work/api.ts');

  it('A: keyless setup — official key URL, masked input with show/hide, Gemini denial', () => {
    const s = ui();
    expect(s).toContain('https://opencode.ai/auth');
    expect(s).toContain('Get OpenCode Zen API Key');
    expect(s).toContain("type={zenKeyVisible ? 'text' : 'password'}");
    expect(s).toContain('Show API key');
    expect(s).toContain('Hide API key');
    expect(s).toContain('Your Gemini key');
    expect(s).toContain('cannot unlock Work');
  });

  it('A/B/C: locked while checking or failed — workspace never renders unverified', () => {
    const s = ui();
    expect(s).toContain('if (!zenConnected)');
    expect(s).not.toContain('if (!zenConnected && !zenChecking)');
    expect(s).toContain('Checking OpenCode Zen connection');
  });

  it('A: composer cannot send without a verified key — one char or long, Enter or Send', () => {
    const s = ui();
    expect(s).toContain('if (!zenConnected)');
    expect(s).toContain('Connect your OpenCode Zen key to use the Work Mode agent.');
    // Exactly two submission call sites (Enter key + Send button): no
    // auto-submit anywhere, especially not in the connect flow.
    expect(s.match(/void handleSend\(\)/g)).toHaveLength(2);
  });

  it('revoked key re-locks and preserves text without auto-submit', () => {
    const s = ui();
    expect(s).toContain("res.error?.code === 'zen_key_required'");
    expect(s).toContain('setPendingComposer(text)');
    expect(s).toContain('setZenConnected(false)');
    expect(s).toContain('setComposer(pendingComposer)');
    expect(s).toContain('was kept');
  });

  it('raw key is never persisted client-side; it travels only via the secure connect route', () => {
    const s = ui();
    expect(s).not.toMatch(/localStorage\s*\.\s*setItem\([^)]*(key|token|secret)/i);
    expect(api()).toContain("fetch('/api/faat/connect'");
  });

  it('E/F: Gemini state and foreign providers never unlock Work', () => {
    const s = ui();
    expect(s).not.toContain('hasApiKey');
    expect(s).not.toContain('/api/ai/connect');
    expect(s).not.toContain('GEMINI');
    // The ONLY credential channel is the Zen helpers (server-side store).
    expect(s).toContain('checkZenConnection');
    expect(s).toContain('connectZen');
    expect(api()).toContain("fetch('/api/faat/connect'");
    expect(api()).toContain("fetch('/api/work/models'");
  });

  it('B/C: status check fails closed — HTTP error or exception means locked', () => {
    expect(api()).toContain('if (!res.ok) return false');
  });
});

describe('Supabase-only storage', () => {  it('M/N: projectStorage works with zero external configuration', async () => {
    const { projectStorage } = await import('@/lib/work/storage');
    const provider = await projectStorage({
      storage_provider: 'db',
    } as unknown as Parameters<typeof projectStorage>[0]);
    expect(provider.name).toBe('supabase');
  });

  it('placement: small text inline, large/binary as objects, never both', async () => {
    const { chooseBackend } = await import('@/lib/work/storage');
    expect(chooseBackend('text/html', 100)).toBe('inline');
    expect(chooseBackend('text/css', 256 * 1024)).toBe('inline');
    expect(chooseBackend('text/css', 256 * 1024 + 1)).toBe('object');
    expect(chooseBackend('image/png', 100)).toBe('object');
  });

  it('object keys are namespaced by project and file id', async () => {
    const { objectKeyFor } = await import('@/lib/work/storage');
    const key = objectKeyFor('proj-1', 'file-9');
    expect(key).toBe('projects/proj-1/files/file-9');
    expect(objectKeyFor('../evil', '../../x')).not.toContain('..');
  });

  it('J: cross-project object keys are rejected before any storage call', async () => {
    const { projectStorage, StorageUnavailableError } = await import('@/lib/work/storage');
    const provider = await projectStorage({
      storage_provider: 'db',
    } as unknown as Parameters<typeof projectStorage>[0]);
    const project = { id: 'proj-a' } as unknown as Parameters<typeof provider.readContent>[0];
    await expect(
      provider.readContent(project, {
        id: 'f1',
        path: 'x',
        content: '',
        storage_backend: 'object',
        storage_key: 'projects/proj-B/files/f1',
      })
    ).rejects.toBeInstanceOf(StorageUnavailableError);
  });

  it('O: quota mapping is honest (413, no provider fallback)', async () => {
    const { toolErrorResponse } = await import('@/lib/work/http');
    const res = toolErrorResponse({ ok: false, error: 'Project storage quota exceeded.', code: 'storage_quota_exceeded' }, 500, 'file_error');
    expect(res.status).toBe(413);
    const unavailable = toolErrorResponse({ ok: false, error: 'x', code: 'storage_unavailable' }, 500, 'file_error');
    expect(unavailable.status).toBe(503);
    const plain = toolErrorResponse({ ok: false, error: 'nope' }, 400, 'file_error');
    expect(plain.status).toBe(400);
  });
});

// ─── In-memory fakes: exercise tools.ts persistence logic with zero infra ──

type Row = Record<string, unknown>;

function makeFakeDb() {
  const tables: Record<string, Row[]> = { work_files: [], work_todos: [] };
  const client = {
    tables,
    from(table: string) {
      let rows = tables[table] ?? [];
      const current = () => rows;
      const builder: Record<string, unknown> = {};
      // The awaitable proxy; every chain step returns it so `await` at any
      // point resolves to { data: rows, error: null, count }.
      const proxy = new Proxy(builder, {
        get(target, prop, receiver) {
          if (prop === 'then') {
            return (resolve: (v: unknown) => void) =>
              resolve({ data: current(), error: null, count: (target as { _count?: number })._count ?? null });
          }
          return Reflect.get(target, prop, receiver);
        },
      });
      builder.select = () => proxy;
      builder.eq = (k: string, v: unknown) => {
        rows = rows.filter((r) => r[k] === v);
        return proxy;
      };
      builder.order = () => proxy;
      builder.limit = () => proxy;
      builder.maybeSingle = async () => ({ data: current()[0] ?? null, error: null });
      builder.single = async () =>
        current()[0] ? { data: current()[0], error: null } : { data: null, error: { message: 'none' } };
      builder.insert = (row: unknown) => {
        const arr = (Array.isArray(row) ? row : [row]) as Row[];
        for (const r of arr) {
          rows.push({ ...r, id: (r.id as string) ?? `id-${rows.length + 1}` });
        }
        tables[table] = rows;
        return proxy;
      };
      builder.update = (patch: Row) => {
        rows = rows.map((r) => ({ ...r, ...patch }));
        tables[table] = rows;
        return proxy;
      };
      builder.delete = () => {
        const count = rows.length;
        tables[table] = tables[table].filter((r) => !rows.includes(r));
        (builder as { _count?: number })._count = count;
        return proxy;
      };
      return proxy;
    },
  };
  return client;
}

function makeFakeStorage() {
  const objects = new Map<string, string>();
  return {
    objects,
    provider: {
      name: 'supabase',
      async readContent(
        _p: unknown,
        file: { content: string }
      ): Promise<string> {
        return file.content;
      },
      async writeContent(): Promise<{ backend: 'inline'; storageKey: null }> {
        return { backend: 'inline', storageKey: null };
      },
      async deleteContent(): Promise<void> {},
    } as unknown as import('@/lib/work/storage').StorageProvider,
  };
}

const FAKE_PROJECT: WorkProject = {
  id: '11111111-1111-4111-8111-111111111111',
  owner_id: 'user-1',
  name: 'P',
  description: '',
  visibility: 'private',
  storage_provider: 'db',
  created_at: '',
  updated_at: '',
};

describe('file persistence through R1 tools (C–H, K–L)', () => {
  it('create → read → update → move → delete persist correctly', async () => {
    const { executeTool } = await import('@/lib/work/tools');
    const db = makeFakeDb();
    const { provider } = makeFakeStorage();
    const supabase = db as unknown as Parameters<typeof executeTool>[0];

    // C: create
    let out = await executeTool(supabase, provider as never, FAKE_PROJECT, {
      name: 'create_file',
      args: { path: 'index.html', content: '<h1>hi</h1>' },
    });
    expect(out.ok).toBe(true);

    // D: read returns what was written
    out = await executeTool(supabase, provider as never, FAKE_PROJECT, { name: 'read_file', args: { path: 'index.html' } });
    expect(out.ok).toBe(true);
    expect((out.result as { content?: string }).content).toContain('<h1>hi</h1>');

    // E: update persists
    out = await executeTool(supabase, provider as never, FAKE_PROJECT, {
      name: 'update_file',
      args: { path: 'index.html', content: '<h1>bye</h1>' },
    });
    expect(out.ok).toBe(true);
    out = await executeTool(supabase, provider as never, FAKE_PROJECT, { name: 'read_file', args: { path: 'index.html' } });
    expect((out.result as { content?: string }).content).toContain('bye');

    // G: move persists under the new path
    out = await executeTool(supabase, provider as never, FAKE_PROJECT, {
      name: 'move_file',
      args: { from: 'index.html', to: 'pages/home.html' },
    });
    expect(out.ok).toBe(true);
    out = await executeTool(supabase, provider as never, FAKE_PROJECT, { name: 'read_file', args: { path: 'pages/home.html' } });
    expect(out.ok).toBe(true);

    // F: delete removes it
    out = await executeTool(supabase, provider as never, FAKE_PROJECT, { name: 'delete_file', args: { path: 'pages/home.html' } });
    expect(out.ok).toBe(true);
    out = await executeTool(supabase, provider as never, FAKE_PROJECT, { name: 'read_file', args: { path: 'pages/home.html' } });
    expect(out.ok).toBe(false);

    // H: rows remain available (refresh-equivalent re-list)
    out = await executeTool(supabase, provider as never, FAKE_PROJECT, { name: 'list_files', args: { dir: '' } });
    expect(out.ok).toBe(true);
    expect((out.result as { files?: unknown[] }).files).toEqual([]);
  });

  it('K: traversal + L: invalid ids rejected', async () => {
    const { executeTool } = await import('@/lib/work/tools');
    const db = makeFakeDb();
    const { provider } = makeFakeStorage();
    const supabase = db as unknown as Parameters<typeof executeTool>[0];
    for (const bad of ['../x', 'a/../../b', '']) {
      const out = await executeTool(supabase, provider as never, FAKE_PROJECT, {
        name: 'read_file',
        args: { path: bad },
      });
      expect(out.ok, bad).toBe(false);
    }
    const todo = await executeTool(supabase, provider as never, FAKE_PROJECT, {
      name: 'update_todo',
      args: { id: 'not-a-uuid' },
    });
    expect(todo.ok).toBe(false);
  });

  it('quota excess returns storage_quota_exceeded (no fallback)', async () => {
    vi.stubEnv('R1_WORK_PROJECT_QUOTA_BYTES', '10');
    try {
      const { executeTool } = await import('@/lib/work/tools');
      const db = makeFakeDb();
      const { provider } = makeFakeStorage();
      const supabase = db as unknown as Parameters<typeof executeTool>[0];
      const out = await executeTool(supabase, provider as never, FAKE_PROJECT, {
        name: 'create_file',
        args: { path: 'big.txt', content: 'x'.repeat(100) },
      });
      expect(out.ok).toBe(false);
      expect(out.code).toBe('storage_quota_exceeded');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
