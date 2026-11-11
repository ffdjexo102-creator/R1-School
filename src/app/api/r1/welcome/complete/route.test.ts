import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * POST /api/r1/welcome/complete — the ME-11 write-path contract.
 *
 * Completion sets profiles.r1_onboarded, which 20260815000003 deliberately made
 * non-self-writable for anon/authenticated. The route must therefore:
 *   - keep the write on the server-only service-role client,
 *   - fail closed (503) when that key is absent instead of silently using the
 *     authenticated role, and
 *   - still scope every update to the verified user id.
 */

const mocks = vi.hoisted(() => ({
  getVerifiedUser: vi.fn(),
  serviceFrom: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  r1TablesAvailable: vi.fn(),
}));

vi.mock('@/lib/auth/rbac', () => ({
  getVerifiedUser: mocks.getVerifiedUser,
}));

vi.mock('@/lib/auth/origin', () => ({
  originGuard: vi.fn(() => null),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn(async () => ({})),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({})),
  createServiceSupabaseClient: vi.fn(() => ({ from: mocks.serviceFrom })),
}));

vi.mock('@/lib/r1/engine', () => ({
  r1TablesAvailable: mocks.r1TablesAvailable,
}));

const ORIGINAL_ENV = process.env.SUPABASE_SERVICE_ROLE_KEY;

function payload() {
  return {
    firstName: 'Ada',
    lastName: 'Lovelace',
    educationLevel: 'university',
    specialization: 'computer-science',
    academicYear: '2',
    questions: [
      {
        id: 'q1',
        subject: 'math',
        difficulty: 1,
        question_type: 'multiple_choice',
        prompt: 'What is 2 + 2?',
        options: ['3', '4', '5', '6'],
        correct_answer: 1,
        explanation: 'Four.',
      },
    ],
    answers: [
      {
        questionId: 'q1',
        selected: 1,
        correct: true,
        subject: 'math',
      },
    ],
    source: 'gemini',
  };
}

function request() {
  return new NextRequest('http://localhost/api/r1/welcome/complete', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload()),
  });
}

async function post() {
  const { POST } = await import('@/app/api/r1/welcome/complete/route');
  return POST(request());
}

beforeEach(() => {
  vi.resetModules();
  mocks.getVerifiedUser.mockReset();
  mocks.serviceFrom.mockReset();
  mocks.update.mockReset();
  mocks.eq.mockReset();
  mocks.r1TablesAvailable.mockReset();

  mocks.getVerifiedUser.mockResolvedValue({
    user: { id: 'user-1' },
    unreachable: false,
  });
  mocks.r1TablesAvailable.mockResolvedValue(false);
  mocks.serviceFrom.mockReturnValue({ update: mocks.update });
  mocks.update.mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockResolvedValue({ error: null });

  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

afterEach(() => {
  if (ORIGINAL_ENV === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = ORIGINAL_ENV;
  vi.restoreAllMocks();
});

describe('POST /api/r1/welcome/complete — service-role-only write', () => {
  it('fails closed when SUPABASE_SERVICE_ROLE_KEY is absent and never writes', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await post();

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: 'Service temporarily unavailable — please retry',
    });
    expect(mocks.serviceFrom).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(String(logged.mock.calls[0]?.join(' '))).toContain(
      'SUPABASE_SERVICE_ROLE_KEY',
    );
  });

  it('writes the welcome snapshot and gate flag scoped to the verified user', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

    const res = await post();

    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    expect(mocks.serviceFrom).toHaveBeenCalledWith('profiles');
    expect(mocks.eq).toHaveBeenCalledWith('id', 'user-1');

    const update = mocks.update.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(update).toMatchObject({
      display_name: 'Ada Lovelace',
      first_name: 'Ada',
      last_name: 'Lovelace',
      education_level: 'university',
      education_specialization: 'computer-science',
      academic_year: '2',
      r1_onboarded: true,
      declared_stage: 3,
    });
    expect(update.welcome_assessment).toMatchObject({
      educationLevel: 'university',
      score: { total: 1, correct: 1, pct: 100 },
      source: 'gemini',
      insufficient_evidence: false,
    });
  });

  it('does not report success when the privileged write fails', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
    mocks.eq.mockResolvedValue({
      error: { code: '42501', message: 'permission denied for table profiles' },
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await post();

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: 'Failed to save welcome completion',
    });
  });

  it('returns 401 without a verified session and performs no write', async () => {
    mocks.getVerifiedUser.mockResolvedValue({ user: null, unreachable: false });

    const res = await post();

    expect(res.status).toBe(401);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
