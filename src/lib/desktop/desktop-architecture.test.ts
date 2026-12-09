import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const nodeRequire = createRequire(import.meta.url);

describe('Desktop self-service RLS & RPC migration contract', () => {
  const migrationPath = path.join(
    ROOT,
    'supabase/migrations/20261202000001_desktop_self_service_rls_and_onboarding.sql'
  );
  const sql = readFileSync(migrationPath, 'utf8');
  const executableSql = sql.replace(/--.*$/gm, '');

  it('defines submit_my_welcome_onboarding as hardened self-scoped SECURITY DEFINER RPC', () => {
    expect(executableSql).toMatch(/CREATE OR REPLACE FUNCTION public\.submit_my_welcome_onboarding/i);
    expect(executableSql).toMatch(/SECURITY DEFINER/i);
    expect(executableSql).toContain('SET search_path = public, pg_temp');
    expect(executableSql).toMatch(/v_uid\s+UUID\s*:=\s*auth\.uid\(\)/i);
    expect(executableSql).toMatch(/WHERE id = v_uid/i);
    expect(executableSql).toMatch(
      /REVOKE ALL ON FUNCTION public\.submit_my_welcome_onboarding[\s\S]*FROM PUBLIC, anon/i
    );
    expect(executableSql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.submit_my_welcome_onboarding[\s\S]*TO authenticated/i
    );
  });

  it('defines select_my_free_plan strictly for FREE tier and authenticated role', () => {
    expect(executableSql).toMatch(/CREATE OR REPLACE FUNCTION public\.select_my_free_plan/i);
    expect(executableSql).toMatch(/VALUES \(\s*v_uid, 'FREE'/i);
    expect(executableSql).toMatch(
      /REVOKE ALL ON FUNCTION public\.select_my_free_plan\(TEXT\) FROM PUBLIC, anon/i
    );
    expect(executableSql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.select_my_free_plan\(TEXT\) TO authenticated/i
    );
  });

  it('adds owner-scoped storage.objects RLS policies across all 5 private buckets', () => {
    for (const bucket of ['r1-files', 'presentation-images', 'work-files', 'assets', 'r1tube-media']) {
      expect(executableSql).toContain(`bucket_id = '${bucket}'`);
    }
    expect(executableSql).not.toMatch(/TO anon/i);
    expect(executableSql).not.toMatch(/GRANT\s+(SELECT|UPDATE|ALL)\s+ON\s+(TABLE\s+)?public\.profiles\s+TO/i);
  });

  it('documents a complete rollback procedure', () => {
    expect(sql).toContain('ROLLBACK PROCEDURE');
    expect(sql).toContain('DROP FUNCTION IF EXISTS public.submit_my_welcome_onboarding');
    expect(sql).toContain('DROP FUNCTION IF EXISTS public.select_my_free_plan');
  });
});

describe('Cookie security vs Desktop loopback HTTP mode', () => {
  const ORIG_ENV = process.env.NODE_ENV;
  const ORIG_DESKTOP = process.env.R1_DESKTOP;

  afterEach(() => {
    vi.unstubAllEnvs();
    if (ORIG_DESKTOP === undefined) delete process.env.R1_DESKTOP;
    else process.env.R1_DESKTOP = ORIG_DESKTOP;
    vi.resetModules();
  });

  it('keeps secure=true in production web and uses secure=false in R1_DESKTOP=1', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    delete process.env.R1_DESKTOP;
    vi.resetModules();
    const webMod = await import('@/lib/supabase/server');
    expect(webMod.serverCookieOptions('sb-test-auth-token', {}).secure).toBe(true);

    process.env.R1_DESKTOP = '1';
    vi.resetModules();
    const desktopMod = await import('@/lib/supabase/server');
    expect(desktopMod.serverCookieOptions('sb-test-auth-token', {}).secure).toBe(false);
    expect(desktopMod.serverCookieOptions('sb-test-auth-token', {}).httpOnly).toBe(false);
    expect(desktopMod.serverCookieOptions('other-cookie', {}).httpOnly).toBe(true);
    expect(ORIG_ENV).toBeTruthy();
  });
});

describe('Trusted cloud proxy gating & fallback behavior', () => {
  const ORIG_DESKTOP = process.env.R1_DESKTOP;
  const ORIG_SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const ORIG_CLOUD = process.env.R1_TRUSTED_CLOUD_ORIGIN;

  afterEach(() => {
    if (ORIG_DESKTOP === undefined) delete process.env.R1_DESKTOP;
    else process.env.R1_DESKTOP = ORIG_DESKTOP;
    if (ORIG_SERVICE === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = ORIG_SERVICE;
    if (ORIG_CLOUD === undefined) delete process.env.R1_TRUSTED_CLOUD_ORIGIN;
    else process.env.R1_TRUSTED_CLOUD_ORIGIN = ORIG_CLOUD;
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('is inactive on web or when service role is present, and active on desktop without service role', async () => {
    delete process.env.R1_DESKTOP;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const mod = await import('@/lib/desktop/cloud-proxy');
    expect(mod.isDesktopCloudProxyActive()).toBe(false);

    process.env.R1_DESKTOP = '1';
    expect(mod.isDesktopCloudProxyActive()).toBe(true);

    process.env.SUPABASE_SERVICE_ROLE_KEY = 'secret';
    expect(mod.isDesktopCloudProxyActive()).toBe(false);
  });

  it('rejects non-https and loopback cloud origins', async () => {
    const mod = await import('@/lib/desktop/cloud-proxy');
    process.env.R1_TRUSTED_CLOUD_ORIGIN = 'http://127.0.0.1:47573';
    expect(mod.getTrustedCloudOrigin()).toBeNull();

    process.env.R1_TRUSTED_CLOUD_ORIGIN = 'https://r1-univercity.vercel.app/subpath';
    expect(mod.getTrustedCloudOrigin()).toBe('https://r1-univercity.vercel.app');
  });

  it('forwards authenticated requests cleanly and falls back without consuming body on fallbackOnUnreachable', async () => {
    process.env.R1_DESKTOP = '1';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.R1_TRUSTED_CLOUD_ORIGIN = 'https://cloud.r1.example';

    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
    vi.stubGlobal('fetch', fetchMock);
    const mod = await import('@/lib/desktop/cloud-proxy');

    const req = new NextRequest('http://127.0.0.1:47573/api/presentations/123/share', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: 'Bearer user-jwt' },
      body: JSON.stringify({ visibility: 'link' }),
    });

    const fallbackResult = await mod.forwardToTrustedCloud(req, { fallbackOnUnreachable: true });
    expect(fallbackResult).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [targetUrl, init] = fetchMock.mock.calls[0];
    expect(targetUrl).toBe('https://cloud.r1.example/api/presentations/123/share');
    expect((init.headers as Headers).get('authorization')).toBe('Bearer user-jwt');
    expect((init.headers as Headers).get('origin')).toBe('https://cloud.r1.example');
    // Request body remains readable after clone() fallback
    await expect(req.json()).resolves.toEqual({ visibility: 'link' });
  });
});

describe('Electron ServerHost and DesktopAuth modules', () => {
  it('picks a dynamic loopback port on 127.0.0.1 even when preferred port is occupied', async () => {
    const serverHost = nodeRequire(path.join(ROOT, 'desktop', 'server-host.cjs'));
    const blocker = net.createServer();
    let occupiedAlready = false;
    await new Promise<void>((resolve, reject) => {
      blocker.once('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE') {
          occupiedAlready = true;
          resolve();
        } else {
          reject(err);
        }
      });
      blocker.listen(47573, '127.0.0.1', resolve);
    });
    try {
      const port = await serverHost.pickPort();
      expect(port).toBeGreaterThan(47573);
      expect(Number.isInteger(port)).toBe(true);
    } finally {
      if (!occupiedAlready) {
        await new Promise<void>((resolve) => blocker.close(() => resolve()));
      }
    }
  });

  it('prefers standalone-entry.cjs in prod mode when staged', () => {
    const serverHost = nodeRequire(path.join(ROOT, 'desktop', 'server-host.cjs'));
    const tempDir = mkdtempSync(path.join(os.tmpdir(), 'r1-server-test-'));
    try {
      expect(path.basename(serverHost.resolveServerEntry('prod', tempDir))).toBe('server.mjs');
      writeFileSync(path.join(tempDir, 'standalone-entry.cjs'), '');
      expect(path.basename(serverHost.resolveServerEntry('prod', tempDir))).toBe('standalone-entry.cjs');
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('mints r1university://auth-callback PKCE authorize URLs and rejects tampered state', async () => {
    const oauth = nodeRequire(path.join(ROOT, 'desktop', 'oauth.cjs'));
    expect(oauth.OAUTH_REDIRECT_URI).toBe('r1university://auth-callback');

    const fakeSession = {
      cookies: {
        get: async () => [],
        set: async () => {},
        remove: async () => {},
      },
    };
    const instance = new oauth.DesktopAuth({
      electronSession: fakeSession,
      appOrigin: 'http://127.0.0.1:47573',
      serverRoot: ROOT,
    });

    const authorizeHref = await instance.beginGoogleSignIn('/ai-tutor');
    const url = new URL(authorizeHref);
    expect(url.searchParams.get('provider')).toBe('google');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_to')).toContain('r1university://auth-callback?state=');

    const mismatch = await instance.handleOAuthCallback(new URLSearchParams('state=wrong&code=abc'));
    expect(mismatch.ok).toBe(false);
    expect(mismatch.reason).toBe('state-mismatch');

    instance.cancelPending('test-cleanup');
  });
});

describe('Desktop onboarding route behavior', () => {
  const ORIG_DESKTOP = process.env.R1_DESKTOP;
  const ORIG_SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    if (ORIG_DESKTOP === undefined) delete process.env.R1_DESKTOP;
    else process.env.R1_DESKTOP = ORIG_DESKTOP;
    if (ORIG_SERVICE === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = ORIG_SERVICE;
    vi.restoreAllMocks();
  });

  it('uses submit_my_welcome_onboarding RPC when R1_DESKTOP=1 and SUPABASE_SERVICE_ROLE_KEY is absent', async () => {
    process.env.R1_DESKTOP = '1';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const rpcMock = vi.fn(async (_fn: string, _args: Record<string, unknown>) => ({ error: null }));
    vi.doMock('@/lib/auth/rbac', () => ({
      getVerifiedUser: vi.fn(async () => ({ user: { id: 'user-1' }, unreachable: false })),
    }));
    vi.doMock('@/lib/auth/origin', () => ({ originGuard: vi.fn(() => null) }));
    vi.doMock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({})) }));
    vi.doMock('@/lib/r1/engine', () => ({ r1TablesAvailable: vi.fn(async () => false) }));
    vi.doMock('@/lib/supabase/server', () => ({
      createServerSupabaseClient: vi.fn(() => ({ rpc: rpcMock })),
      createServiceSupabaseClient: vi.fn(() => ({})),
    }));

    const { POST } = await import('@/app/api/r1/welcome/complete/route');
    const res = await POST(
      new NextRequest('http://127.0.0.1:47573/api/r1/welcome/complete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Ada',
          lastName: 'Lovelace',
          educationLevel: 'university',
          questions: [
            {
              id: 'q1',
              subject: 'math',
              difficulty: 1,
              question_type: 'multiple_choice',
              prompt: '2+2?',
              options: ['3', '4', '5', '6'],
              correct_answer: 1,
              explanation: '4',
            },
          ],
          answers: [{ questionId: 'q1', selected: 1, correct: true, subject: 'math' }],
        }),
      })
    );

    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][0]).toBe('submit_my_welcome_onboarding');
  });

  it('preserves this binding on supabase.auth.getSession, reads chunked sb cookies, and falls back when fallbackOnAuthRejected is enabled', async () => {
    process.env.R1_DESKTOP = '1';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.R1_TRUSTED_CLOUD_ORIGIN = 'https://cloud.r1.example';

    class BoundAuthClient {
      private token = 'bound-session-jwt';
      async getSession() {
        // Detaching this method loses `this` and would throw or return undefined.
        return { data: { session: { access_token: this.token } } };
      }
    }

    vi.doMock('@/lib/supabase/server', () => ({
      createServerSupabaseClient: () => ({ auth: new BoundAuthClient() }),
    }));

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sharing: { visibility: 'private' } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);

    const mod = await import('@/lib/desktop/cloud-proxy');
    const req1 = new NextRequest('http://127.0.0.1:47573/api/presentations/123/share');
    const okRes = await mod.forwardToTrustedCloud(req1, { requireAuthToken: true });
    expect(okRes?.status).toBe(200);
    expect((fetchMock.mock.calls[0][1].headers as Headers).get('authorization')).toBe('Bearer bound-session-jwt');

    // Fallback when cloud returns 401 and route already passed local requireAuth()
    const fallbackOn401 = await mod.forwardToTrustedCloud(req1, {
      requireAuthToken: true,
      fallbackOnAuthRejected: true,
    });
    expect(fallbackOn401).toBeNull();

    // Chunked base64- Supabase auth cookie extraction
    const b64Payload =
      'base64-' +
      Buffer.from(JSON.stringify({ access_token: 'chunked-jwt-token', refresh_token: 'rt' }), 'utf8')
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    const half = Math.ceil(b64Payload.length / 2);
    const reqCookie = new NextRequest('http://127.0.0.1:47573/api/presentations/123/share', {
      headers: {
        cookie: `sb-proj-auth-token.0=${b64Payload.slice(0, half)}; sb-proj-auth-token.1=${b64Payload.slice(half)}`,
      },
    });
    expect(mod.extractAccessTokenFromRequestCookies(reqCookie)).toBe('chunked-jwt-token');
  });
});
