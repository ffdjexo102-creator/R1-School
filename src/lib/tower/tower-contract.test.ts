import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// ─── Infinite Tower — static contract (migration + routes + gate) ───────────
// Pins the security posture of 20260816000002 without a live database:
// every write is RPC-only, every read is view-only, anon/authenticated are
// revoked from base tables, the answer_key never leaves the DB, and the new
// API routes follow the mandatory originGuard → requireAuth → rateLimit chain.

const ROOT = path.resolve(__dirname, '..', '..', '..');
const MIGRATION = path.join(ROOT, 'supabase', 'migrations', '20260816000002_infinite_tower_system.sql');
const SQL = readFileSync(MIGRATION, 'utf8');

const ROUTES = {
  join: path.join(ROOT, 'src', 'app', 'api', 'tower', 'join', 'route.ts'),
  exercise: path.join(ROOT, 'src', 'app', 'api', 'tower', 'exercise', 'route.ts'),
  submit: path.join(ROOT, 'src', 'app', 'api', 'tower', 'submit', 'route.ts'),
};

const TOWER_TABLES = [
  'towers',
  'tower_exercises',
  'tower_attempts',
  'tower_progress',
  'tower_records',
  'impossible_archive',
];

const VIEWS = [
  'view_towers',
  'view_tower_leaderboard',
  'view_faculty_leaderboard',
  'view_tower_records',
  'view_faculty_scores',
  'view_impossible_archive',
  'view_my_tower_progress',
];

const RPC_NAMES = [
  'tower_join_faculty',
  'tower_generated_exercise',
  'tower_submit_answer',
];

describe('migration 20260816000002 — tables', () => {
  it('creates every tower table with RLS enabled and REVOKE ALL', () => {
    for (const t of TOWER_TABLES) {
      expect(SQL).toContain(`CREATE TABLE IF NOT EXISTS public.${t} (`);
      expect(SQL).toContain(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY;`);
      expect(SQL).toContain(`REVOKE ALL ON public.${t} FROM PUBLIC, anon, authenticated;`);
    }
  });

  it('adds profiles.faculty_id referencing towers', () => {
    expect(SQL).toContain('ADD COLUMN IF NOT EXISTS faculty_id UUID REFERENCES public.towers(id)');
  });

  it('seeds exactly the seven faculties', () => {
    for (const slug of ['mathematics', 'physics', 'svt', 'st', 'cybersecurity', 'coding', 'medicine']) {
      expect(SQL).toMatch(new RegExp(`'${slug}'`));
    }
  });

  it('records keep every version and the lock state', () => {
    for (const col of ['previous_record_id', 'is_current', 'locked_until', 'lock_blocks_faculty_id']) {
      expect(SQL).toContain(col);
    }
  });

  it('progress derives floor/XP state server-side only', () => {
    for (const col of ['current_floor', 'highest_floor', 'tower_xp', 'exercises_solved']) {
      expect(SQL).toContain(col);
    }
  });
});

describe('migration — RPCs (SECURITY DEFINER, authenticated-only)', () => {
  it('defines and grants all three RPCs, revoking PUBLIC', () => {
    for (const fn of RPC_NAMES) {
      expect(SQL).toContain(`CREATE OR REPLACE FUNCTION public.${fn}(`);
      expect(SQL).toContain(`SECURITY DEFINER`);
      expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION public.${fn}(`);
      expect(SQL).toContain(`REVOKE ALL ON FUNCTION public.${fn}(`);
    }
  });

  it('sets search_path on every SECURITY DEFINER function', () => {
    const code = SQL.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    const definers = code.split('SECURITY DEFINER').length - 1;
    const paths = code.split(`SET search_path = public, pg_temp`).length - 1;
    expect(paths).toBeGreaterThanOrEqual(definers);
  });

  it('gates floor generation: ≤4 GUIDED only, ≥1000 IMPOSSIBLE only, reach window', () => {
    expect(SQL).toContain(`p_floor <= 4 AND p_difficulty <> 'GUIDED'`);
    expect(SQL).toContain(`p_floor >= 1000 AND p_difficulty <> 'IMPOSSIBLE'`);
    expect(SQL).toContain('generation_window');
  });

  it('award_xp whitelists tower_floor_completion with a 500 cap', () => {
    expect(SQL).toContain(`'tower_floor_completion'`);
    expect(SQL).toContain(`500`);
  });

  it('XP is server-derived: no client-supplied XP/level/floor parameters', () => {
    // The write RPCs accept only identity/floor/difficulty/content/answer/time/hints.
    for (const fn of ['tower_join_faculty', 'tower_generated_exercise', 'tower_submit_answer']) {
      const idx = SQL.indexOf(`CREATE OR REPLACE FUNCTION public.${fn}(`);
      const end = SQL.indexOf('AS $$', idx);
      const sig = SQL.slice(idx, end);
      for (const bad of ['xp', 'level', 'highest_floor', 'current_floor', 'stage']) {
        expect(sig).not.toMatch(new RegExp(`p_${bad}\\b`, 'i'));
      }
    }
  });
});

describe('migration — views never leak keys, anon is locked out', () => {
  it('defines every view and grants SELECT to authenticated only', () => {
    for (const v of VIEWS) {
      expect(SQL).toContain(`CREATE OR REPLACE VIEW public.${v} AS`);
      expect(SQL).toContain(`GRANT SELECT ON public.${v} TO authenticated;`);
      expect(SQL).toContain(`REVOKE ALL ON public.${v} FROM anon, PUBLIC;`);
    }
  });

  it('no view exposes answer_key (sanitized read layer)', () => {
    for (const v of VIEWS) {
      const idx = SQL.indexOf(`CREATE OR REPLACE VIEW public.${v} AS`);
      const end = SQL.indexOf('CREATE OR REPLACE', idx + 10);
      const block = end === -1 ? SQL.slice(idx) : SQL.slice(idx, end);
      expect(block).not.toContain('answer_key');
      expect(block).not.toContain('p_answer_key');
    }
  });
});

describe('API routes — mandatory security chain', () => {
  it('every tower route has originGuard → getUser → welcome gate → rateLimit', () => {
    for (const file of Object.values(ROUTES)) {
      const src = readFileSync(file, 'utf8');
      expect(src).toContain("originGuard(req)");
      expect(src).toContain("supabase.auth.getUser()");
      expect(src).toContain("resolveWelcomeCompleted");
      expect(src).toContain("rateLimit({");
      expect(src).toContain("WELCOME_REQUIRED_MESSAGE");
    }
  });

  it('namespaces and limits match the plan', () => {
    const join = readFileSync(ROUTES.join, 'utf8');
    expect(join).toContain(`namespace: 'tower-join'`);
    expect(join).toContain('limit: 5');

    const exercise = readFileSync(ROUTES.exercise, 'utf8');
    expect(exercise).toContain(`namespace: 'tower-generate'`);
    expect(exercise).toContain('limit: 6');

    const submit = readFileSync(ROUTES.submit, 'utf8');
    expect(submit).toContain(`namespace: 'tower-submit'`);
    expect(submit).toContain('limit: 20');
  });

  it('the exercise route never returns the answer_key to the client', () => {
    const src = readFileSync(ROUTES.exercise, 'utf8');
    // answer_key only appears as the RPC input parameter, never in the response shape.
    const responseShape = src.slice(src.indexOf('interface TowerExerciseView'), src.indexOf('/** POST'));
    expect(responseShape).not.toContain('answer_key');
  });

  it('submit only forwards exercise id + answer + time + hints (never grades client-side)', () => {
    const src = readFileSync(ROUTES.submit, 'utf8');
    expect(src).toContain("rpc('tower_submit_answer'");
    expect(src).not.toContain('xp_awarded'); // XP comes from the RPC response only
  });
});

describe('app integration', () => {
  it('the Infinite Tower is welcome-gated', () => {
    const guard = readFileSync(path.join(ROOT, 'src', 'lib', 'r1', 'guard.ts'), 'utf8');
    expect(guard).toMatch(/\/tower[\s,']/);
  });

  it('Curriculum is registered as Admin-only Beta (key curriculum, paths /tower)', () => {
    const beta = readFileSync(path.join(ROOT, 'src', 'lib', 'beta', 'beta-access.ts'), 'utf8');
    expect(beta).toContain("key: 'curriculum'");
    expect(beta).toContain("paths: ['/tower']");
    expect(beta).toContain('CURRICULUM_BETA_ROLES');
    expect(beta).toMatch(/BETA_ACCESS_ROLES\s*=\s*\['teacher', 'admin', 'super_admin'\]/);
    expect(beta).toContain("apiPrefixes: ['/api/tower']");
  });

  it('the middleware keeps the beta gate machinery for registered betas only (per-path admin check)', () => {
    const mw = readFileSync(path.join(ROOT, 'src', 'middleware.ts'), 'utf8');
    expect(mw).toContain('isBetaPath(pathname)');
    expect(mw).toContain('canAccessBetaForPath');
    expect(mw).toContain("new URL('/forbidden', request.url)");
  });

  it('every tower route is Admin-only Beta — checks get_my_roles and blocks non-admin', () => {
    for (const file of Object.values(ROUTES)) {
      const src = readFileSync(file, 'utf8');
      expect(src).toContain('get_my_roles');
      expect(src).toContain('Curriculum is currently in beta');
      expect(src).toContain('admin');
      expect(src).toContain('resolveWelcomeCompleted');
    }
  });

  it('the tower API client only reads views and calls RPCs', () => {
    const client = readFileSync(path.join(ROOT, 'src', 'lib', 'supabase', 'tower.ts'), 'utf8');
    for (const v of VIEWS) expect(client).toContain(`.from('${v}')`);
    // Joining is client-safe (own row only); grading/generation stay server-side.
    expect(client).toContain(`rpc('tower_join_faculty'`);
    expect(client).toContain(`rpc('floor_xp'`);
    // No direct writes to base tables from the client.
    for (const t of TOWER_TABLES) {
      expect(client).not.toMatch(new RegExp(`\\.from\\('${t}'\\)\\.(insert|update|delete)`));
    }
    // The answer is only ever graded through the submit route (server).
    expect(client).not.toContain(`rpc('tower_submit_answer'`);
  });
});