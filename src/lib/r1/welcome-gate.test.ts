import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  evaluateWelcomeGate,
  isWelcomeGatedPath,
  resolveWelcomeCompleted,
  WELCOME_GATED_PREFIXES,
  WELCOME_REQUIRED_MESSAGE,
} from '@/lib/r1/guard';

// ─── helpers ────────────────────────────────────────────────────────────────

function mockSupabase(result: { data?: unknown; error?: unknown } | 'throw') {
  const maybeSingle = async () => {
    if (result === 'throw') throw new Error('network down');
    return result as { data?: unknown; error?: unknown };
  };
  const client = {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle }),
      }),
    }),
  } as unknown as SupabaseClient;
  return client;
}

const GATED_EXAMPLES = [
  '/dashboard',
  '/lessons',
  '/lessons/some-id',
  '/quizzes',
  '/quizzes/some-id',
  '/chat',
  '/ai-tutor',
  '/community',
  '/profile',
  '/settings',
  '/gamification',
  '/lab',
  '/lab/sim/1',
  '/teacher',
  '/admin',
  '/admin/users',
];

const OPEN_EXAMPLES = [
  '/',
  '/welcome',
  '/welcome/anything',
  '/auth/login',
  '/auth/signup',
  '/auth/reset',
  '/auth/callback',
  '/forbidden',
  '/portfolio',
  '/api/r1/me',
  '/api/r1/assessment',
  '/api/r1/assessment/submit',
];

// ─── route gate (middleware decision) ───────────────────────────────────────

describe('welcome gate — route protection', () => {
  it('gates every normal application route', () => {
    for (const p of GATED_EXAMPLES) {
      expect(isWelcomeGatedPath(p), p).toBe(true);
    }
  });

  it('does not gate login/signup/welcome/public/system paths', () => {
    for (const p of OPEN_EXAMPLES) {
      expect(isWelcomeGatedPath(p), p).toBe(false);
    }
  });

  it('gates nested pages without relying on query strings', () => {
    expect(isWelcomeGatedPath('/dashboard')).toBe(true);
    expect(isWelcomeGatedPath('/lessons/abc')).toBe(true);
    expect(isWelcomeGatedPath('/lab/sim/42')).toBe(true);
  });

  it('covers every normal-application prefix (no untracked route groups)', () => {
    // Every gated prefix must correspond to a real page/route group.
    expect(WELCOME_GATED_PREFIXES).toContain('/dashboard');
    expect(WELCOME_GATED_PREFIXES).toContain('/chat');
    expect(WELCOME_GATED_PREFIXES).toContain('/ai-tutor');
    expect(WELCOME_GATED_PREFIXES).toContain('/lab');
    expect(WELCOME_GATED_PREFIXES).toContain('/teacher');
    expect(WELCOME_GATED_PREFIXES).toContain('/admin');
  });

  it('P1-05 regression — phantom /work is NOT gated (no page, would 404)', () => {
    expect(WELCOME_GATED_PREFIXES).not.toContain('/work');
    expect(isWelcomeGatedPath('/work')).toBe(false);
    expect(isWelcomeGatedPath('/work/anything')).toBe(false);
  });

  it('nonexistent routes are not gated — welcome gate does not mask 404s', () => {
    expect(isWelcomeGatedPath('/nonexistent')).toBe(false);
    expect(isWelcomeGatedPath('/work')).toBe(false);
    expect(isWelcomeGatedPath('/api/work')).toBe(false);
  });
});

// ─── pure gate decision (WelcomeGate component) ─────────────────────────────

describe('welcome gate — client decision', () => {
  it('new account (welcome_completed = false) → blocked', () => {
    expect(evaluateWelcomeGate(true, true, false)).toBe('blocked');
  });

  it('completed user (welcome_completed = true) → allowed', () => {
    expect(evaluateWelcomeGate(true, true, true)).toBe('allowed');
  });

  it('existing incomplete user → blocked (independent of client state)', () => {
    expect(evaluateWelcomeGate(true, true, false)).toBe('blocked');
  });

  it('unauthenticated → login', () => {
    expect(evaluateWelcomeGate(false, true, false)).toBe('login');
  });

  it('R1 not configured → allowed (graceful degradation)', () => {
    expect(evaluateWelcomeGate(true, false, false)).toBe('allowed');
  });
});

// ─── persistent completion state (resolveWelcomeCompleted) ──────────────────

describe('welcome gate — persistent completion state', () => {
  it('resolves true when the profile says welcome_completed', async () => {
    const supabase = mockSupabase({ data: { r1_onboarded: true } });
    expect(await resolveWelcomeCompleted('u1', supabase)).toBe(true);
  });

  it('resolves false when the profile has not completed welcome', async () => {
    const supabase = mockSupabase({ data: { r1_onboarded: false } });
    expect(await resolveWelcomeCompleted('u1', supabase)).toBe(false);
  });

  it('is inert (null) when the R1 schema is missing — app keeps working', async () => {
    const supabase = mockSupabase({ error: { message: 'column r1_onboarded does not exist' } });
    expect(await resolveWelcomeCompleted('u1', supabase)).toBe(null);
  });

  it('is inert (null) when there is no profile row', async () => {
    const supabase = mockSupabase({ data: null });
    expect(await resolveWelcomeCompleted('u1', supabase)).toBe(null);
  });

  it('is inert (null) on transport failures', async () => {
    const supabase = mockSupabase('throw');
    expect(await resolveWelcomeCompleted('u1', supabase)).toBe(null);
  });

  it('exposes the required-completion message used by protected APIs', () => {
    expect(WELCOME_REQUIRED_MESSAGE).toContain('Welcome Experience');
    expect(WELCOME_REQUIRED_MESSAGE).toContain('before you can use R1 University');
  });
});

// ─── migration behaviour ─────────────────────────────────────────────────────

describe('welcome gate — migration 20260814000003', () => {
  const migration = readFileSync(
    path.join(process.cwd(), 'supabase', 'migrations', '20260814000003_mandatory_welcome_gate.sql'),
    'utf8'
  );

  it('adds the persistent completion flag with a SAFE DEFAULT (FALSE)', () => {
    expect(migration).toContain('r1_onboarded BOOLEAN NOT NULL DEFAULT FALSE');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS r1_onboarded');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS r1_onboarded_at');
  });

  it('existing accounts without a recorded completion default to MUST-COMPLETE', () => {
    // The DEFAULT FALSE applies to every pre-existing row when the column is
    // added — an existing account with no completion evidence is gated.
    expect(migration).toMatch(/NOT NULL DEFAULT FALSE/i);
  });

  it('backfills existing users who already completed the diagnostic (placement exists)', () => {
    expect(migration).toMatch(/UPDATE public\.profiles/i);
    expect(migration).toMatch(/r1_learner_placements/);
    expect(migration).toMatch(/SET\s+r1_onboarded\s*=\s*TRUE/i);
    expect(migration).toMatch(/WHERE\s+p\.r1_onboarded\s*=\s*FALSE/i);
  });

  it('uses placed_at (the actual r1_learner_placements timestamp column) for the backfill timestamp', () => {
    // 20260814000001 defines r1_learner_placements with placed_at, not created_at.
    expect(migration).toMatch(/MIN\(pl\.placed_at\)/);
    expect(migration).not.toMatch(/pl\.created_at/);
  });
});
