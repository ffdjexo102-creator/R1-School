import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..', '..');

function read(rel: string) {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

describe('welcome privacy — column grants must be revoked', () => {
  const m1 = read('supabase/migrations/20260902000001_welcome_profile_grants.sql');
  const m2 = read('supabase/migrations/20260902000002_revoke_welcome_broad_grants.sql');

  it('20260902000001 does NOT grant broad SELECT/UPDATE to anon/authenticated', () => {
    expect(m1).not.toMatch(/GRANT\s+SELECT\s*\(/i);
    expect(m1).not.toMatch(/GRANT\s+UPDATE\s*\(/i);
    // Must actively revoke
    expect(m1).toMatch(/REVOKE\s+SELECT/i);
    expect(m1).toMatch(/REVOKE\s+UPDATE/i);
    expect(m1).toContain('first_name');
    expect(m1).toContain('welcome_assessment');
  });

  it('20260902000002 revokes broad grants idempotently', () => {
    expect(m2).toMatch(/REVOKE\s+SELECT/i);
    expect(m2).toMatch(/REVOKE\s+UPDATE/i);
    expect(m2).toContain('education_level');
    expect(m2).toContain('welcome_assessment');
    expect(m2).not.toMatch(/GRANT\s+SELECT\s*\(/i);
  });

  it('no migration re-introduces broad anon/authenticated welcome grants', () => {
    const allMigrations = [
      'supabase/migrations/20260902000001_welcome_profile_grants.sql',
      'supabase/migrations/20260902000002_revoke_welcome_broad_grants.sql',
      'supabase/migrations/20261110000001_welcome_profile_self_service.sql',
    ];
    for (const rel of allMigrations) {
      const src = read(rel);
      // Ensure welcome columns are not granted to anon
      const hasGrantAnon = /GRANT\s+SELECT\s*\([^)]*welcome_assessment[^)]*\)\s*ON\s+public\.profiles\s+TO\s+[^;]*\banon\b/i.test(src);
      expect(hasGrantAnon, `${rel} should not grant anon SELECT on welcome columns`).toBe(false);
    }
  });
});

describe('welcome privacy — authoritative API read path', () => {
  const statusSrc = read('src/app/api/r1/welcome/status/route.ts');
  const completeSrc = read('src/app/api/r1/welcome/complete/route.ts');
  const dashboardSrc = read('src/app/(app)/dashboard/page.tsx');
  const serverSrc = read('src/lib/supabase/server.ts');

  it('status route verifies auth and reads only the caller row through the self-scoped RPC', () => {
    // Auth is verified via the shared transient-tolerant lookup (getVerifiedUser
    // internally calls auth.getUser() with one bounded retry — see rbac.test.ts).
    expect(statusSrc).toContain('getVerifiedUser');
    expect(statusSrc).toContain("rpc('get_my_welcome_profile'");
    // The direct profiles read survives only as the guarded rolling-deploy
    // fallback; it must stay scoped to the verified user id.
    expect(statusSrc).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(statusSrc).toContain("eq('id', user.id)");
    // Must not trust a client-supplied user ID.
    expect(statusSrc).not.toMatch(/body\.user_?id|searchParams.*userId|req\.nextUrl.*userId/i);
  });

  it('complete route verifies auth and writes only the caller row with the server-only client', () => {
    expect(completeSrc).toContain('getVerifiedUser');
    // ME-11: completion must NOT be a client-executable RPC. r1_onboarded is
    // intentionally non-self-writable, so the write stays server-only.
    expect(completeSrc).not.toContain("rpc('complete_my_welcome_profile'");
    expect(completeSrc).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(completeSrc).toContain("eq('id', user.id)");
    expect(completeSrc).not.toMatch(/body\.user_?id/i);
  });

  it('server helper exposes createServiceSupabaseClient that bypasses RLS but is never client-exposed', () => {
    expect(serverSrc).toContain('createServiceSupabaseClient');
    expect(serverSrc).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(serverSrc).toContain('bypasses RLS');
  });

  it('dashboard uses only the authoritative API, never direct client Supabase reads of welcome columns', () => {
    expect(dashboardSrc).toContain("fetch('/api/r1/welcome/status')");
    expect(dashboardSrc).not.toMatch(/from\('profiles'\)\.select\([^)]*welcome_assessment/);
    expect(dashboardSrc).not.toMatch(/from\('profiles'\)\.select\([^)]*first_name/);
    expect(dashboardSrc).not.toMatch(/from\('profiles'\)\.select\([^)]*education_level/);
  });

  it('dashboard does not put welcome data in URLs, localStorage, or logs', () => {
    expect(dashboardSrc).not.toMatch(/localStorage\s*[.\[]/);
    expect(dashboardSrc).not.toMatch(/sessionStorage\s*[.\[]/);
    expect(dashboardSrc).not.toMatch(/console\.(log|info).*welcome/i);
    // No welcome data in URL params
    expect(dashboardSrc).not.toMatch(/searchParams.*welcome|welcome.*searchParams/i);
  });

  it('no client file does direct Supabase reads of welcome columns', () => {
    const clientFiles = [
      'src/lib/supabase/social.ts',
      'src/context/AuthContext.tsx',
      'src/app/(app)/dashboard/page.tsx',
    ];
    for (const rel of clientFiles) {
      const src = read(rel);
      expect(src, `${rel} should not directly select welcome_assessment`).not.toMatch(/select\([^)]*welcome_assessment/);
      expect(src, `${rel} should not directly select education_level`).not.toMatch(/select\([^)]*education_level[^)]*from\('profiles'\)/);
    }
  });
});

describe('welcome privacy — existing RLS intact', () => {
  const reapply = read('supabase/migrations/20260815000004_reapply_security_revokes.sql');

  it('existing profiles column whitelisting remains intact (no welcome columns added to anon grants)', () => {
    // The safe whitelist must not contain welcome columns
    expect(reapply).not.toContain('welcome_assessment');
    expect(reapply).not.toContain('first_name');
    expect(reapply).not.toContain('education_level');
  });
});

describe('welcome privacy — self-scoped read RPC migration', () => {
  const migration = read(
    'supabase/migrations/20261110000001_welcome_profile_self_service.sql',
  );

  it('is SECURITY DEFINER, self-scoped, and pins the search_path', () => {
    expect(migration).toMatch(/SECURITY DEFINER/);
    expect(migration).toContain('SET search_path = public, pg_temp');

    // The only row predicate is auth.uid().
    expect(migration).toMatch(/WHERE p\.id = auth\.uid\(\)/i);
  });

  it('grants EXECUTE only to authenticated, never PUBLIC or anon', () => {
    expect(migration).toMatch(
      /REVOKE ALL ON FUNCTION public\.get_my_welcome_profile\(\) FROM PUBLIC, anon/i,
    );
    expect(migration).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.get_my_welcome_profile\(\) TO authenticated/i,
    );
    expect(migration).not.toMatch(/GRANT EXECUTE[^;]*TO\s+(PUBLIC|anon)/i);
  });

  it('keeps welcome completion server-only so the ME-11 gate bypass stays closed', () => {
    // Comments explain the decision; only executable SQL matters here.
    const sqlOnly = migration.replace(/--.*$/gm, '');

    // No client-executable write RPC and no self-write of the gate flag.
    expect(sqlOnly).not.toMatch(
      /CREATE OR REPLACE FUNCTION public\.complete_my_welcome_profile/i,
    );
    expect(sqlOnly).not.toMatch(/r1_onboarded\s*=\s*TRUE/i);
    // The only profile privilege granted is the server-only fallback's
    // SELECT/UPDATE, never to a client role.
    expect(sqlOnly).toMatch(
      /GRANT SELECT, UPDATE ON TABLE public\.profiles TO service_role/i,
    );
    expect(sqlOnly).not.toMatch(
      /GRANT\s+(INSERT|DELETE|ALL)\s+ON\s+(TABLE\s+)?public\.profiles/i,
    );
  });

  it('does not re-introduce broad table or welcome-column grants', () => {
    expect(migration).not.toMatch(
      /GRANT\s+SELECT\s+ON\s+(TABLE\s+)?public\.profiles\s+TO\s+(authenticated|anon)/i,
    );
    expect(migration).not.toMatch(/GRANT\s+SELECT\s*\([^)]*welcome_assessment[^)]*\)/i);
    expect(migration).not.toMatch(
      /GRANT\s+(INSERT|UPDATE|DELETE|ALL)\s+ON\s+(TABLE\s+)?public\.profiles\s+TO\s+(authenticated|anon)/i,
    );
    expect(migration).not.toMatch(/DISABLE ROW LEVEL SECURITY/i);
    // Table-level SELECT stays explicitly denied to the client roles.
    expect(migration).toContain('REVOKE SELECT ON TABLE public.profiles FROM anon, authenticated');
  });
});
