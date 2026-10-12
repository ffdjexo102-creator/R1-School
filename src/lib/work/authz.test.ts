import { beforeEach, describe, expect, it, vi } from 'vitest';

// resolveProject: server-side ownership — strangers, viewers, editors, owners.

const PROJ = '11111111-1111-4111-8111-111111111111';

const mocks = vi.hoisted(() => ({
  project: null as null | Record<string, unknown>,
  memberRole: null as null | string,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({
    from: (table: string) => {
      if (table === 'work_projects') {
        return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mocks.project, error: null }) }) }),
        };
      }
      return {
        select: () => ({
          eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mocks.memberRole ? { role: mocks.memberRole } : null, error: null }) }) }),
        }),
      };
    },
  })),
  createServiceSupabaseClient: vi.fn(() => null),
}));

const OWNER_PROJECT = {
  id: PROJ,
  owner_id: 'owner-1',
  name: 'P',
  description: '',
  visibility: 'private',
  storage_provider: 'db',
};

describe('resolveProject', () => {
  beforeEach(() => {
    mocks.project = { ...OWNER_PROJECT };
    mocks.memberRole = null;
  });

  it('I: stranger gets 404 (not 403 — no existence leak)', async () => {
    const { resolveProject } = await import('@/lib/work/authz');
    const res = await resolveProject(PROJ, 'stranger-9', 'read');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(404);
  });

  it('I: viewer can read but not write', async () => {
    mocks.memberRole = 'viewer';
    const { resolveProject } = await import('@/lib/work/authz');
    expect((await resolveProject(PROJ, 'viewer-1', 'read')).ok).toBe(true);
    const write = await resolveProject(PROJ, 'viewer-1', 'write');
    expect(write.ok).toBe(false);
    if (!write.ok) expect(write.status).toBe(403);
  });

  it('editor can write; owner is owner', async () => {
    mocks.memberRole = 'editor';
    const { resolveProject } = await import('@/lib/work/authz');
    const w = await resolveProject(PROJ, 'editor-1', 'write');
    expect(w.ok).toBe(true);
    if (w.ok) expect(w.value.role).toBe('editor');
    const o = await resolveProject(PROJ, 'owner-1', 'write');
    expect(o.ok).toBe(true);
    if (o.ok) expect(o.value.role).toBe('owner');
  });

  it('public projects are world-readable, still owner-write', async () => {
    mocks.project = { ...OWNER_PROJECT, visibility: 'public' };
    const { resolveProject } = await import('@/lib/work/authz');
    expect((await resolveProject(PROJ, 'anyone-3', 'read')).ok).toBe(true);
    const write = await resolveProject(PROJ, 'anyone-3', 'write');
    expect(write.ok).toBe(false);
  });

  it('malformed ids are rejected before any database access', async () => {
    const { resolveProject } = await import('@/lib/work/authz');
    for (const bad of ['../../etc', 'not-a-uuid', '', null, undefined, '1']) {
      const res = await resolveProject(bad, 'owner-1', 'read');
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.status).toBe(400);
    }
  });

  it('C/D: no query references columns dropped by the storage migration', async () => {
    // Regression: resolveProject once selected storage_account_id, which
    // 20260909000003_work_supabase_storage.sql dropped. PostgREST errors on
    // unknown columns and resolveProject maps ANY error to 404 — locking
    // valid owners out of their own projects. This must never regress.
    const { readFileSync, readdirSync } = await import('node:fs');
    const { join } = await import('node:path');
    const root = process.cwd();
    const rels = ['src/lib/work/authz.ts', 'src/app/api/work/projects/route.ts'];
    const walk = (dir: string): void => {
      for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(rel);
        else if (e.name === 'route.ts') rels.push(rel);
      }
    };
    walk('src/app/api/work');
    for (const rel of rels) {
      const src = readFileSync(join(root, rel), 'utf8');
      // Strip comments: documentation names the retired columns on purpose.
      const code = src
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      expect(code, rel).not.toMatch(/storage_account_id/);
      expect(code, rel).not.toMatch(/drive_folder_id/);
      expect(code, rel).not.toMatch(/r2_key/);
      expect(code, rel).not.toMatch(/drive_file_id/);
    }
  });
});
