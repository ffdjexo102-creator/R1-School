// D1–D6 core regression pin (forensic audit fixes, 2026-09-16).
// D1: lessons enrichment uses service-role scoped to own row, logs failures.
// D2: work_projects UPDATE = owner-or-editor, DELETE = owner-only, owner-transfer trigger.
// D3: deleteProjectObjects prefix-guarded, missing-tolerant, strict errors; route 503s before DB delete.
// D4: one current tower_record per tower (demote-only reconcile + partial unique index).
// D5: bookmarks.target_id intentionally FK-free (polymorphic post/comment/user targets; owner RLS +
//   UNIQUE(user_id,target_type,target_id) is the integrity rule) — schema unchanged by design.
// D6: community_posts academic metadata intentionally nullable for non-paper types; papers enforced by
//   community_posts_paper_meta CHECK — schema unchanged by design.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

// D1: lessons personalization must use service-role scoped to own row, log failures.
describe('D1 lessons welcome enrichment', () => {
  const src = read('src/app/api/lessons/route.ts');
  it('uses service client scoped to auth user, selects edu fields, logs failures', () => {
    expect(src).toContain('createServiceSupabaseClient');
    expect(src).toContain("eq('id', user.id)");
    expect(src).toContain('education_level');
    expect(src).toContain('education_specialization');
    expect(src).toContain('academic_year');
    expect(src).toContain('maybeSingle');
    // failure visible, not swallowed
    expect(src).toContain('[lessons] Welcome profile enrichment failed');
    expect(src).toContain('[lessons] Welcome profile enrichment threw');
  });
  it('preserves auth + welcome gate + entitlement', () => {
    expect(src).toContain('auth.getUser()');
    expect(src).toContain('resolveWelcomeCompleted');
    expect(src).toContain('getUserEntitlement');
  });
});

// D2: editor UPDATE allowed, DELETE owner-only, ownership transfer blocked.
describe('D2 work_projects editor RLS', () => {
  const sql = read('supabase/migrations/20260916000001_work_editor_update_policy.sql');
  it('splits UPDATE to owner-or-editor, DELETE owner-only', () => {
    expect(sql).toContain('work_projects_update');
    expect(sql).toContain('work_can_write_project(id)');
    expect(sql).toContain('work_projects_delete');
    expect(sql).toContain('DROP POLICY IF EXISTS work_projects_owner_all');
  });
  it('DELETE tightened to owner only', () => {
    const delIdx = sql.indexOf('work_projects_delete');
    const delBlock = sql.slice(delIdx, delIdx + 400);
    expect(delBlock).toContain('owner_id = auth.uid()');
    expect(delBlock).not.toContain('work_can_read_project');
  });
  it('ownership transfer guarded by trigger raising 42501', () => {
    expect(sql).toContain('work_guard_owner_transfer');
    expect(sql).toContain('work_owner_transfer_denied');
    expect(sql).toContain('42501');
    expect(sql).toContain('BEFORE UPDATE OF owner_id');
  });
});

// D3 unit: prefix guard, missing-tolerant, idempotent, strict errors.
const mocks = vi.hoisted(() => ({ removed: [] as string[][], fail: false }));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => null),
  createServiceSupabaseClient: vi.fn(() => ({
    storage: { from: () => ({ remove: async (keys: string[]) => {
      mocks.removed.push(keys);
      return mocks.fail ? { error: { message: 'boom' } } : { error: null };
    } }) },
  })),
}));

describe('D3 deleteProjectObjects', () => {
  const PROJ = { id: '11111111-1111-4111-8111-111111111111' } as never;
  beforeEach(() => { mocks.removed = []; mocks.fail = false; });
  it('ignores cross-project keys without touching storage', async () => {
    const { deleteProjectObjects } = await import('@/lib/work/storage');
    const res = await deleteProjectObjects(PROJ, ['projects/other/files/f1', null, undefined]);
    expect(res).toEqual({ attempted: 0 });
    expect(mocks.removed.length).toBe(0);
  });
  it('empty input is a no-op (missing-tolerant, idempotent retry)', async () => {
    const { deleteProjectObjects } = await import('@/lib/work/storage');
    expect(await deleteProjectObjects(PROJ, [])).toEqual({ attempted: 0 });
  });
  it('dedupes keys and removes only own prefix', async () => {
    const { deleteProjectObjects } = await import('@/lib/work/storage');
    const k = 'projects/11111111-1111-4111-8111-111111111111/files/f1';
    const res = await deleteProjectObjects(PROJ, [k, k, 'projects/other/files/x']);
    expect(res).toEqual({ attempted: 1 });
    expect(mocks.removed).toEqual([[k]]);
  });
  it('remove failure throws (caller must abort, no false success)', async () => {
    mocks.fail = true;
    const { deleteProjectObjects, StorageUnavailableError } = await import('@/lib/work/storage');
    await expect(deleteProjectObjects(PROJ, ['projects/11111111-1111-4111-8111-111111111111/files/f1']))
      .rejects.toBeInstanceOf(StorageUnavailableError);
  });
  it('DELETE route aborts with 503 on cleanup failure before DB delete', () => {
    const route = read('src/app/api/work/projects/[id]/route.ts');
    expect(route).toContain('deleteProjectObjects');
    expect(route).toContain('storage_cleanup_failed');
    expect(route).toContain('503');
    expect(route).toContain('Nothing was deleted');
  });
});

// D4: one current per tower, demote-only reconcile, partial unique index.
describe('D4 tower single current', () => {
  const sql = read('supabase/migrations/20260916000002_tower_single_current.sql');
  it('partial unique index on tower_id where current', () => {
    expect(sql).toContain('uniq_tower_records_single_current');
    expect(sql).toContain('WHERE is_current = TRUE');
  });
  it('reconciles by demoting, never deleting', () => {
    expect(sql).toContain('SET is_current = FALSE');
    expect(sql).toContain('PARTITION BY tower_id');
    expect(sql).not.toMatch(/DELETE\s+FROM\s+public\.tower_records/i);
  });
});

// D5/D6 intentional: document, pin against accidental FK / NOT NULL.
describe('D5 D6 intentional schema unchanged', () => {
  it('D5 bookmarks.target_id stays FK-free (polymorphic) with owner RLS', () => {
    const core = read('supabase/migrations/20260805000001_create_core_tables.sql');
    const bIdx = core.indexOf('CREATE TABLE IF NOT EXISTS public.bookmarks (');
    const block = core.slice(bIdx, bIdx + 800);
    expect(block).toContain('target_type');
    expect(block).toContain('target_id UUID NOT NULL');
    // target_id itself carries no FK (user_id's own REFERENCES is fine)
    const targetLine = block.split('\n').find((l) => l.includes('target_id'));
    expect(targetLine).toBeDefined();
    expect(targetLine as string).not.toContain('REFERENCES');
    expect(block).toContain('UNIQUE(user_id, target_type, target_id)');
    const api = read('src/lib/community/api.ts');
    expect(api).toContain('polymorphic');
  });
  it('D6 paper metadata nullable with conditional CHECK, not NOT NULL', () => {
    const up = read('supabase/migrations/20260821120000_community_academic_upgrade.sql');
    expect(up).toContain('community_posts_paper_meta');
    expect(up).toContain("post_type <> 'paper'");
    // columns intentionally nullable: no NOT NULL on title/abstract/subject
    expect(up).toContain('ADD COLUMN IF NOT EXISTS title          TEXT,');
  });
});
