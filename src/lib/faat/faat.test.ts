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

describe('Work Assistance — native direct-Zen agent, Assistant as UI', () => {
  it('no separate Studio product remains', () => {
    expect(exists('r1-studio')).toBe(false);
    expect(exists('src-gen')).toBe(false);
    expect(exists('src/app/(studio)/studio')).toBe(false);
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

  it('ONE authoritative Work agent: direct-Zen route only, legacy local agent removed', () => {
    const agent = read('src/app/api/work/projects/[id]/agent/route.ts');
    expect(agent).toContain('runZenTurn');
    expect(agent).toContain('loadUserZenKey');
    expect(agent).not.toContain('getWorkClient');
    expect(agent).not.toContain('@opencode-ai/sdk');
    expect(agent).not.toContain('127.0.0.1');
    // Legacy local-workspace agent endpoint is gone (410, no SDK/workspace).
    const legacy = read('src/app/api/faat/agent/route.ts');
    expect(legacy).toContain('410');
    expect(legacy).not.toContain('@opencode-ai/sdk');
    expect(legacy).not.toContain('createOpencode');
    expect(legacy).not.toContain('sanitizeWorkspace');
    expect(legacy).not.toContain('process.cwd()');
    expect(exists('src/lib/work/opencode.ts')).toBe(false);
    expect(exists('src/app/api/faat/connect/route.ts')).toBe(true);
    expect(exists('src/lib/faat/key-store.ts')).toBe(true);
    expect(exists('src/lib/work/zen-client.ts')).toBe(true);
  });

  it('Work agent uses scoped R1 tools only (no shell, no host access)', () => {
    const agent = read('src/app/api/work/projects/[id]/agent/route.ts');
    expect(agent).toContain('R1ToolCall');
    expect(agent).toContain('executeTool');
    expect(agent).not.toMatch(/exec\(|spawn\(|child_process/i);
    expect(agent).not.toContain('process.cwd()');
    const client = read('src/lib/work/zen-client.ts');
    expect(client).toContain('https://opencode.ai/zen/v1');
    expect(client).not.toContain('127.0.0.1');
    expect(client).not.toContain('@opencode-ai/sdk');
    expect(client).not.toContain('GEMINI');
    expect(client).not.toContain('openrouter');
  });

  it('FAAT key flow is secure (per-user, real Zen verification, not in URLs/logs)', () => {
    const ks = read('src/lib/faat/key-store.ts');
    expect(ks).toContain('has_my_faat_key');
    expect(ks).toContain('save_my_faat_key');
    expect(ks).toContain('createServerSupabaseClient');
    expect(ks).not.toMatch(/localStorage.*api_key/i);
    expect(ks).not.toMatch(/console\.log.*apiKey/i);
    const connect = read('src/app/api/faat/connect/route.ts');
    expect(connect).toContain('saveMyFaatKey');
    expect(connect).toContain('verifyZenKey');
    expect(connect).not.toMatch(/\?apiKey=|query.*apiKey/i);
    const mig = read('supabase/migrations/20260823000001_faat_keys.sql');
    expect(mig).toContain('auth.uid()');
  });

  it('Work model catalog is the controlled 4-model Zen set (never user config)', () => {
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
      'src/lib/faat/key-store.ts',
      'src/lib/work/zen-client.ts',
    ].map(read).join('\n');
    expect(files).not.toMatch(/console\.log.*apiKey/i);
    expect(files).not.toMatch(/\?apiKey=/);
    expect(files).not.toMatch(/localStorage.*faat/i);
    expect(files).not.toMatch(/localStorage.*zen.*key/i);
  });

  it('direct-Zen client has no host workspace and no local daemon', () => {
    const client = read('src/lib/work/zen-client.ts');
    expect(client).not.toContain('process.cwd()');
    expect(client).not.toContain('sanitizeWorkspace');
    expect(client).not.toContain('127.0.0.1');
    expect(client).not.toContain('localhost');
    expect(client).toContain('Authorization');
    expect(client).toContain('Bearer');
  });

  it('Work agent requires auth + server-side Zen key (fail-closed)', () => {
    const agent = read('src/app/api/work/projects/[id]/agent/route.ts');
    expect(agent).toContain('requireAuth');
    expect(agent).toContain('requireZen');
    expect(agent).toContain('loadUserZenKey');
    expect(agent).toContain('zen_key_required');
  });
});
