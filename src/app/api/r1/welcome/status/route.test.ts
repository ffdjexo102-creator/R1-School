import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * GET /api/r1/welcome/status — the profiles 42501 regression.
 *
 * The route must read the caller's own welcome row through the self-scoped
 * `get_my_welcome_profile` RPC. It must never silently downgrade to the
 * authenticated role for private columns, and a database failure must never be
 * masked as `{ welcome: null }`.
 */

const mocks = vi.hoisted(() => ({
  getVerifiedUser: vi.fn(),
  rpc: vi.fn(),
  serviceFrom: vi.fn(),
}));

vi.mock('@/lib/auth/rbac', () => ({
  getVerifiedUser: mocks.getVerifiedUser,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({ rpc: mocks.rpc })),
  createServiceSupabaseClient: vi.fn(() => ({ from: mocks.serviceFrom })),
}));

const ORIGINAL_ENV = process.env.SUPABASE_SERVICE_ROLE_KEY;
const MISSING_RPC = {
  code: 'PGRST202',
  message:
    'Could not find the function public.get_my_welcome_profile in the schema cache',
};

function welcomeRow(overrides: Record<string, unknown> = {}) {
  return {
    first_name: 'Ada',
    last_name: 'Lovelace',
    education_level: 'university',
    education_specialization: 'computer-science',
    academic_year: '2',
    welcome_assessment: {
      score: { total: 10, correct: 8, pct: 80 },
      recommendation: 'Keep going',
    },
    display_name: 'Ada Lovelace',
    r1_onboarded: true,
    ...overrides,
  };
}

function serviceResult(result: { data: unknown; error: unknown }) {
  const maybeSingle = vi.fn(async () => result);
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  mocks.serviceFrom.mockReturnValue({ select });
  return { select, eq, maybeSingle };
}

async function getStatus() {
  const { GET } = await import('@/app/api/r1/welcome/status/route');
  return GET();
}

beforeEach(() => {
  vi.resetModules();
  mocks.getVerifiedUser.mockReset();
  mocks.rpc.mockReset();
  mocks.serviceFrom.mockReset();
  mocks.getVerifiedUser.mockResolvedValue({
    user: { id: 'user-1' },
    unreachable: false,
  });
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

afterEach(() => {
  if (ORIGINAL_ENV === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = ORIGINAL_ENV;
  vi.restoreAllMocks();
});

describe('GET /api/r1/welcome/status — authenticated read', () => {
  it('returns the caller snapshot from the self-scoped RPC', async () => {
    mocks.rpc.mockResolvedValue({ data: [welcomeRow()], error: null });

    const res = await getStatus();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      welcome: {
        firstName: 'Ada',
        lastName: 'Lovelace',
        displayName: 'Ada Lovelace',
        educationLevel: 'university',
        specialization: 'computer-science',
        academicYear: '2',
        assessment: {
          score: { total: 10, correct: 8, pct: 80 },
          recommendation: 'Keep going',
        },
        onboarded: true,
      },
    });
    expect(mocks.rpc).toHaveBeenCalledWith('get_my_welcome_profile');
    // No privileged client is needed on the normal path.
    expect(mocks.serviceFrom).not.toHaveBeenCalled();
  });

  it('returns welcome: null only when the profile row genuinely does not exist', async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });

    const res = await getStatus();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ welcome: null });
  });

  it('drops an assessment that has no score instead of exposing a partial shape', async () => {
    mocks.rpc.mockResolvedValue({
      data: [welcomeRow({ welcome_assessment: { recommendation: 'unscored' } })],
      error: null,
    });

    const res = await getStatus();

    expect(res.status).toBe(200);
    expect((await res.json()).welcome.assessment).toBeNull();
  });

  it('returns 401 when the caller has no session', async () => {
    mocks.getVerifiedUser.mockResolvedValue({ user: null, unreachable: false });

    const res = await getStatus();

    expect(res.status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('returns 503 when the auth server is temporarily unreachable', async () => {
    mocks.getVerifiedUser.mockResolvedValue({ user: null, unreachable: true });

    const res = await getStatus();

    expect(res.status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe('GET /api/r1/welcome/status — no silent privilege downgrade', () => {
  it('reports a permission failure instead of pretending there is no welcome', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.rpc.mockResolvedValue({
      data: null,
      error: {
        code: '42501',
        message: 'permission denied for function get_my_welcome_profile',
      },
    });

    const res = await getStatus();

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe('welcome_read_failed');
    expect(body).not.toHaveProperty('welcome');
    expect(String(logged.mock.calls[0]?.join(' '))).toContain('42501');
  });

  it('does not call the service client when the RPC is missing and no key is configured', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: MISSING_RPC });

    const res = await getStatus();

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe('welcome_unavailable');
    expect(body).not.toHaveProperty('welcome');
    expect(mocks.serviceFrom).not.toHaveBeenCalled();
  });

  it('uses the configured service role only as a scoped rolling-deploy fallback', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
    mocks.rpc.mockResolvedValue({ data: null, error: MISSING_RPC });
    const service = serviceResult({
      data: welcomeRow({ first_name: 'Grace' }),
      error: null,
    });

    const res = await getStatus();

    expect(res.status).toBe(200);
    expect((await res.json()).welcome.firstName).toBe('Grace');
    expect(service.eq).toHaveBeenCalledWith('id', 'user-1');
    expect(service.select).toHaveBeenCalledWith(
      'first_name, last_name, education_level, education_specialization, academic_year, welcome_assessment, display_name, r1_onboarded',
    );
  });

  it('reports a fallback permission failure instead of returning empty data', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
    mocks.rpc.mockResolvedValue({ data: null, error: MISSING_RPC });
    serviceResult({
      data: null,
      error: { code: '42501', message: 'permission denied for table profiles' },
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await getStatus();

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe('welcome_read_failed');
    expect(body).not.toHaveProperty('welcome');
  });
});
