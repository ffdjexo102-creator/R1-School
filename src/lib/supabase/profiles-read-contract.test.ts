import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// ─── regression: leaderboard/profile 42501 fix ──────────────────────────────
//
// Migration 20260815000004_reapply_security_revokes.sql revokes table-level
// SELECT on public.profiles and GRANTs back only a safe column whitelist.
// profiles.created_at is intentionally NOT in the whitelist, so any client
// query selecting it fails live with 42501 ("permission denied for table
// profiles") — exactly what broke the gamification leaderboard page
// ("Profile: permission denied for table profiles").
//
// This test pins the contract: every client / API-route profiles SELECT may
// only reference whitelisted columns, and the leaderboard is served by
// view_global_leaderboard, never by a direct profiles query.

const ROOT = path.resolve(__dirname, '..', '..', '..');

const WHITELISTED_PROFILE_COLUMNS = new Set([
  'id',
  'display_name',
  'username',
  'bio',
  'avatar_url',
  'gender',
  'flowers_count',
  'xp_total',
  'current_level',
  'is_active',
  'is_verified',
  'declared_stage',
  'declared_stage_at',
  'r1_onboarded',
  'r1_onboarded_at',
  'updated_at',
]);

const NEVER_READABLE = ['created_at', 'email', 'phone_number', 'date_of_birth', 'last_seen_at'];

const CLIENT_FILES = [
  path.join(ROOT, 'src', 'lib', 'supabase', 'social.ts'),
  path.join(ROOT, 'src', 'context', 'ChatContext.tsx'),
];

const SERVER_FILES = [
  path.join(ROOT, 'src', 'app', 'api', 'r1', 'progression', 'route.ts'),
  path.join(ROOT, 'src', 'app', 'api', 'r1', 'declared-stage', 'route.ts'),
  path.join(ROOT, 'src', 'lib', 'r1', 'guard.ts'),
  path.join(ROOT, 'src', 'lib', 'r1', 'engine.ts'),
];

function profilesSelects(file: string): string[] {
  const src = readFileSync(file, 'utf8');
  const selects: string[] = [];
  const re = /from\('profiles'\)[\s\S]{0,300}?\.select\('([^']+)'\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) selects.push(m[1]);
  return selects;
}

function columnsOf(select: string): string[] {
  return select
    .split(',')
    .map((c) => c.trim().split(/\s+/)[0])
    .filter((c) => c.length > 0 && !c.includes(':') && !c.includes('('));
}

describe('profiles read contract (regression: 42501 leaderboard fix)', () => {
  for (const file of [...CLIENT_FILES, ...SERVER_FILES]) {
    it(`${path.basename(file)}: every profiles SELECT uses only whitelisted columns`, () => {
      const selects = profilesSelects(file);
      for (const s of selects) {
        for (const col of columnsOf(s)) {
          expect(WHITELISTED_PROFILE_COLUMNS.has(col), `${col} not whitelisted (select: ${s})`).toBe(true);
          expect(NEVER_READABLE.includes(col), `${col} is protected (select: ${s})`).toBe(false);
        }
      }
    });
  }

  for (const file of CLIENT_FILES) {
    it(`${path.basename(file)}: client code actually selects profiles`, () => {
      expect(profilesSelects(file).length).toBeGreaterThan(0);
    });
  }

  it('leaderboard helpers read view_global_leaderboard, never profiles directly', () => {
    const social = readFileSync(path.join(ROOT, 'src', 'lib', 'supabase', 'social.ts'), 'utf8');
    for (const fn of ['getLeaderboardPreview', 'getGlobalLeaderboard']) {
      const start = social.indexOf(`export async function ${fn}`);
      // Handle both LF and CRLF line endings
      let end = social.indexOf('\n}\n', start);
      if (end === -1) end = social.indexOf('\r\n}\r\n', start);
      if (end === -1) end = social.indexOf('\n}', start);
      const body = end !== -1 ? social.slice(start, end + 3) : social.slice(start, start + 2000);
      expect(body).toContain('view_global_leaderboard');
      expect(body).not.toMatch(/from\('profiles'\)/);
    }
  });

  it('SocialProfile exposes no protected column', () => {
    const social = readFileSync(path.join(ROOT, 'src', 'lib', 'supabase', 'social.ts'), 'utf8');
    const start = social.indexOf('export interface SocialProfile');
    const end = social.indexOf('\n}', start);
    const type = social.slice(start, end + 2);
    for (const col of NEVER_READABLE) {
      expect(type).not.toContain(col);
    }
  });
});