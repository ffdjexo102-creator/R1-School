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

  it('status route verifies auth via createServerSupabaseClient and uses service role scoped to auth.uid()', () => {
    expect(statusSrc).toContain('createServerSupabaseClient');
    expect(statusSrc).toContain('auth.getUser()');
    expect(statusSrc).toContain('createServiceSupabaseClient');
    // Must not trust client-supplied user ID
    expect(statusSrc).not.toMatch(/body\.user_?id|searchParams.*userId|req\.nextUrl.*userId/i);
    expect(statusSrc).toContain("eq('id', user.id)");
  });

  it('complete route verifies auth and uses service role scoped to verified user.id for updates', () => {
    // Auth is verified via the shared transient-tolerant lookup (getVerifiedUser
    // internally calls auth.getUser() with one bounded retry — see rbac.test.ts),
    // never via a client-supplied id.
    expect(completeSrc).toContain('getVerifiedUser');
    expect(completeSrc).toContain('createServiceSupabaseClient');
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
