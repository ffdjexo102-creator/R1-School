import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}
function exists(rel: string): boolean {
  return existsSync(path.join(ROOT, rel));
}

describe('Work Mode — OpenCode as engine, Assistant as UI', () => {
  it('no separate Studio product remains', () => {
    expect(exists('r1-studio')).toBe(false);
    expect(exists('src-gen')).toBe(false);
    expect(exists('src/app/(studio)')).toBe(false);
    expect(exists('src/features/rstudio')).toBe(false);
    expect(exists('src/features/studio')).toBe(false);
    expect(exists('src/app/api/studio')).toBe(false);
    expect(exists('src/lib/studio')).toBe(false);
    expect(exists('src/components/layout/navigation.studio.test.tsx')).toBe(false);
  });

  it('Assistant page hosts Work Mode without changing normal chat', () => {
    const page = read('src/app/(workspace)/ai-tutor/page.tsx');
    expect(page).toContain('Study Assistant');
    expect(page).toContain('WorkMode');
    expect(page).not.toMatch(/theia|iframe.*studio|studio.*iframe/i);
  });

  it('no terminal is exposed anywhere in Work Mode', () => {
    const ui = read('src/features/work/WorkMode.tsx');
    expect(ui).not.toMatch(/terminal|xterm|powershell|shell prompt|npm (install|run|start)/i);
    const preview = read('src/features/work/preview.ts');
    expect(preview).not.toMatch(/terminal|xterm/i);
  });

  it('OpenCode engine routes are preserved', () => {
    const agent = read('src/app/api/faat/agent/route.ts');
    expect(agent).toContain('@opencode-ai/sdk');
    expect(agent).toContain('createOpencode');
    expect(agent).toContain('createSession');
    expect(agent).toContain('listSessions');
    expect(agent).toContain("action === 'abort'");
    expect(agent).toContain('session.abort');
    expect(agent).toContain('diff');
    expect(agent).toContain('sanitizeWorkspace');
    expect(agent).not.toMatch(/git commit|git push|force-push/i);
    expect(exists('src/app/api/faat/connect/route.ts')).toBe(true);
    expect(exists('src/app/api/faat/models/route.ts')).toBe(true);
    expect(exists('src/lib/faat/key-store.ts')).toBe(true);
  });

  it('OpenCode SDK dependency is preserved', () => {
    const pkg = JSON.parse(read('package.json')) as { dependencies?: Record<string, string> };
    expect(pkg.dependencies?.['@opencode-ai/sdk']).toBeTruthy();
  });

  it('Work agent disables native OpenCode tools and uses R1 tools only', () => {
    const driver = read('src/lib/work/opencode.ts');
    expect(driver).toContain('nativeToolsDisabled');
    expect(driver).toMatch(/bash.*false/i);
    expect(driver).toContain('tools,');
    const agent = read('src/app/api/work/projects/[id]/agent/route.ts');
    expect(agent).toContain('R1ToolCall');
    expect(agent).toContain('executeTool');
    expect(agent).not.toMatch(/exec\(|spawn\(|child_process/i);
  });

  it('FAAT backend reuses OpenCode SDK (not TUI)', () => {
    const agent = read('src/app/api/faat/agent/route.ts');
    expect(agent).toContain('@opencode-ai/sdk');
    expect(agent).toContain('createOpencode');
    expect(agent).not.toMatch(/opencode.*TUI|terminal UI|ncurses/i);
    expect(agent).not.toMatch(/exec.*opencode$/m);
  });

  it('FAAT key flow is secure (per-user, not in URLs/logs)', () => {
    const ks = read('src/lib/faat/key-store.ts');
    expect(ks).toContain('has_my_faat_key');
    expect(ks).toContain('save_my_faat_key');
    expect(ks).toContain('createServerSupabaseClient');
    expect(ks).not.toMatch(/localStorage.*api_key/i);
    expect(ks).not.toMatch(/console\.log.*apiKey/i);
    const connect = read('src/app/api/faat/connect/route.ts');
    expect(connect).toContain('saveMyFaatKey');
    expect(connect).not.toMatch(/\?apiKey=|query.*apiKey/i);
    const mig = read('supabase/migrations/20260823000001_faat_keys.sql');
    expect(mig).toContain('auth.uid()');
  });

  it('Work model catalog is the controlled 4-model Zen Free set (never user config)', () => {
    const catalog = read('src/lib/work/catalog.ts');
    expect(catalog).toContain('WORK_MODEL_CATALOG');
    expect(catalog).toContain('Muse Spark 1.2');
    expect(catalog).toContain('Muse Spark 1.3');
    expect(catalog).toContain('Big Pickle');
    expect(catalog).toContain('Nemotron 3 Ultra');
    expect(catalog).not.toContain('Animotron');
    expect(catalog).not.toContain('config.providers');
    const models = read('src/app/api/work/models/route.ts');
    expect(models).toContain('WORK_MODEL_CATALOG');
    const client = read('src/features/work/api.ts');
    expect(client).toContain('/api/work/models');
  });

  it('server has no Studio proxy or IDE sidecar orchestration', () => {
    const server = read('server.mjs');
    expect(server).not.toMatch(/THEIA_URL|theia-proxy|theiaBase/i);
    const orchestrator = read('scripts/r1-orchestrator.mjs');
    expect(orchestrator).not.toMatch(/THEIA_URL|spawnTheia|theia-proxy|r1-studio/i);
  });

  it('preview engine isolates untrusted project code', () => {
    const preview = read('src/features/work/preview.ts');
    expect(preview).toContain('sandbox');
    expect(preview).toContain("PREVIEW_SANDBOX = 'allow-scripts'");
    expect(preview).not.toMatch(/sandbox=\{?["`][^"`}]*allow-same-origin/);
    expect(preview).toContain('Blob');
    const pane = read('src/features/work/PreviewPane.tsx');
    expect(pane).toContain('sandbox={PREVIEW_SANDBOX}');
    expect(pane).not.toContain('allow-same-origin');
  });
});

describe('FAAT security', () => {
  it('no API key in logs, URLs, or client state', () => {
    const files = [
      'src/app/api/faat/connect/route.ts',
      'src/app/api/faat/models/route.ts',
      'src/app/api/faat/agent/route.ts',
      'src/lib/faat/key-store.ts'
    ].map(read).join('\n');
    expect(files).not.toMatch(/console\.log.*apiKey/i);
    expect(files).not.toMatch(/\?apiKey=/);
    expect(files).not.toMatch(/localStorage.*faat/i);
  });

  it('workspace traversal blocked', () => {
    const agent = read('src/app/api/faat/agent/route.ts');
    expect(agent).toContain('sanitizeWorkspace');
    expect(agent).toContain("..");
    expect(agent).toContain('process.cwd()');
  });

  it('session isolation per-user', () => {
    const agent = read('src/app/api/faat/agent/route.ts');
    expect(agent).toContain('getUserSessions');
    expect(agent).toContain('auth.user.id');
  });

  it('no Pro bypass (FAAT requires auth)', () => {
    const agent = read('src/app/api/faat/agent/route.ts');
    expect(agent).toContain('requireAuth');
    expect(agent).toContain('hasMyFaatKey');
  });
});
