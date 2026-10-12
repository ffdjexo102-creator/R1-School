// =============================================================================
// R1 SCHOOL — PHASE 21 ADVERSARIAL SECURITY SUITE
// -----------------------------------------------------------------------------
// Live probes against the deployed Supabase project + the running Next server
// (http://localhost:3000), plus static source greps. Every assertion mirrors a
// finding from docs/R1_SECURITY_AUDIT.md and its remediation.
//
//   node tests/security/run-adversarial.js
//
// Audit account: r1-forensic-audit@example.com / ForensicAudit2026!x9
// (override with R1_AUDIT_EMAIL / R1_AUDIT_PASSWORD if desired)
//
// Notes:
//  - DB-level assertions (HI-03/ME-06/ME-11/ME-12/HI-04) require the revokes
//    in migration 20260815000004_reapply_security_revokes.sql to be applied in
//    the Supabase SQL editor; they FAIL until then and pass after.
//  - The Next server must be running on :3000 for the app-level probes.
//  - Probes are non-destructive (idempotent quiz ids, zero-XP RPCs). The rate
//    limiter probe fires 23 rapid requests to a single quiz id: 20 succeed,
//    3 are throttled, and only the first awards XP (idempotent).
// =============================================================================

const fs = require('fs');
const path = require('path');

(async () => {
let totalTests = 0;
let passedTests = 0;
let failedTests = 0;
const failures = [];

function assert(condition, description, detail) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ [PASS] ${description}`);
  } else {
    failedTests++;
    failures.push({ description, detail });
    console.error(`  ✗ [FAIL] ${description}${detail ? ` — ${detail}` : ''}`);
  }
}

function loadEnv() {
  const raw = fs.readFileSync(path.join(__dirname, '..', '..', '.env.local'), 'utf8');
  const get = (k) => {
    const m = raw.match(new RegExp(`^${k}=(.*)$`, 'm'));
    return m ? m[1].trim() : '';
  };
  return {
    SUPABASE_URL: get('NEXT_PUBLIC_SUPABASE_URL'),
    ANON_KEY: get('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
  };
}

const env = loadEnv();
const BASE = env.SUPABASE_URL;
const ANON = env.ANON_KEY;
const APP = 'http://localhost:3000';
const AUDIT_EMAIL = process.env.R1_AUDIT_EMAIL || 'r1-forensic-audit@example.com';
const AUDIT_PASSWORD = process.env.R1_AUDIT_PASSWORD || 'ForensicAudit2026!x9';
const AUDIT_UID = '5cbfad69-561e-4742-8ef8-242028f288dc';
const COOKIE_NAME = 'sb-' + new URL(BASE).hostname.split('.')[0] + '-auth-token';

const srcDir = path.join(__dirname, '..', '..', 'src');
const walk = (dir, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(p);
  }
  return out;
};
const files = walk(srcDir);

let accessToken = '';
let cookieHeader = '';

async function login() {
  const r = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: AUDIT_EMAIL, password: AUDIT_PASSWORD }),
  });
  const j = await r.json();
  accessToken = j.access_token || '';
  cookieHeader = `${COOKIE_NAME}=${encodeURIComponent(JSON.stringify(j))}`;
}

const authHeaders = () => ({
  apikey: ANON,
  Authorization: `Bearer ${accessToken}`,
  'Content-Type': 'application/json',
});
const anonHeaders = () => ({ apikey: ANON, 'Content-Type': 'application/json' });

async function rpc(fn, body, headers) {
  const r = await fetch(`${BASE}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body || {}),
  });
  return { status: r.status, body: await r.json() };
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('====================================================');
console.log('  R1 SCHOOL — PHASE 21 ADVERSARIAL SECURITY SUITE');
console.log('====================================================\n');

if (!BASE || !ANON) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL / ANON_KEY in .env.local');
  process.exit(2);
}

// 0. BOOTSTRAP ────────────────────────────────────────────────────────────────
console.log('Step 0: Authenticate audit account');
try {
  await login();
  assert(!!accessToken, 'Audit account login obtains a JWT');
} catch (e) {
  assert(false, 'Audit account login', String(e && e.message));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nStep 1: CRITICAL findings — XP backdoor & progression forgery');

// CR-01: add_xp_to_user (7-arg) must be revoked for anon + authenticated.
{
  const body = {
    p_user_id: AUDIT_UID, p_amount: 0, p_source_type: 'probe',
    p_source_id: '00000000-0000-0000-0000-0000000000a1',
    p_description: 'probe', p_actor: null, p_metadata: {},
  };
  const anon = await rpc('add_xp_to_user', body, anonHeaders());
  const auth = await rpc('add_xp_to_user', body, authHeaders());
  assert(anon.status === 401 || anon.status === 403 || anon.status === 404,
    'CR-01: add_xp_to_user NOT callable by anon',
    `got ${anon.status} ${JSON.stringify(anon.body).slice(0, 60)}`);
  assert(auth.status === 401 || auth.status === 403 || auth.status === 404,
    'CR-01: add_xp_to_user NOT callable by authenticated student',
    `got ${auth.status} ${JSON.stringify(auth.body).slice(0, 60)}`);
}

// CR-04: direct REST writes to learner tables must be denied.
{
  const cases = [
    ['r1_learner_placements', { user_id: AUDIT_UID, domain_id: '6b6e759e-f140-49e1-9c96-4470075e2766', stage_number: 6, level_number: 5, mastery_pct: 99 }],
    ['r1_learner_profiles', { user_id: AUDIT_UID, domain_id: '6b6e759e-f140-49e1-9c96-4470075e2766' }],
    ['r1_learner_progress_events', { user_id: AUDIT_UID, domain_id: '6b6e759e-f140-49e1-9c96-4470075e2766', dimension_code: 'knowledge', value: 100 }],
    ['r1_assessment_attempts', { user_id: AUDIT_UID, domain_id: '6b6e759e-f140-49e1-9c96-4470075e2766', status: 'completed' }],
  ];
  for (const [table, row] of cases) {
    const r = await fetch(`${BASE}/rest/v1/${table}`, { method: 'POST', headers: authHeaders(), body: JSON.stringify(row) });
    assert(r.status === 401 || r.status === 403 || r.status === 404,
      `CR-04: direct INSERT into ${table} denied`,
      `got ${r.status}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nStep 2: Edge functions — auth-gated (CR-02 / CR-03)');

for (const fn of ['gamification-engine', 'push-notifications', 'gemini-llm-chat']) {
  const url = `${BASE}/functions/v1/${fn}`;
  const anon = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
  assert([401, 403, 404].includes(anon.status),
    `CR-0x: ${fn} rejects unauthenticated callers`,
    `got ${anon.status}`);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nStep 3: DB-level revokes from migration 0003/0004');

// HI-03: profiles PII columns must NOT be selectable.
{
  const r = await fetch(`${BASE}/rest/v1/profiles?select=email,phone_number,date_of_birth,last_seen_at&limit=3`, { headers: authHeaders() });
  assert(r.status === 401 || r.status === 403 || r.status === 400 || r.status === 406,
    'HI-03: profiles PII columns (email/phone/dob) unreadable',
    `got ${r.status}`);
}

// ME-11: profiles integrity columns must NOT be self-writable.
{
  const r = await fetch(`${BASE}/rest/v1/profiles?id=eq.${AUDIT_UID}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({ xp_total: 0, current_level: 1, flowers_count: 0 }),
  });
  assert(r.status === 401 || r.status === 403,
    'ME-11: profiles xp_total/current_level/flowers_count not self-writable',
    `got ${r.status}`);
}

// ME-12: is_admin / is_teacher must NOT be anon-executable.
{
  for (const fn of ['is_admin', 'is_teacher']) {
    const anon = await rpc(fn, {}, anonHeaders());
    assert(anon.status === 401 || anon.status === 403 || anon.status === 404,
      `ME-12: ${fn} not anon-executable`,
      `got ${anon.status}`);
  }
}

// HI-04: match_course_embeddings must NOT be anon-executable.
{
  const r = await rpc('match_course_embeddings', { query_embedding: new Array(1536).fill(0), match_count: 5 }, anonHeaders());
  assert(r.status === 401 || r.status === 403 || r.status === 404,
    'HI-04: match_course_embeddings not anon-executable',
    `got ${r.status}`);
}

// ME-06: messages content columns must NOT be participant-writable.
{
  const r = await fetch(`${BASE}/rest/v1/messages?id=eq.00000000-0000-0000-0000-000000000001`, {
    method: 'PATCH', headers: authHeaders(), body: JSON.stringify({ message_text: 'x' }),
  });
  assert(r.status === 401 || r.status === 403 || r.status === 404,
    'ME-06: messages.message_text not writable via REST',
    `got ${r.status}`);
}

// HI-07 / HI-08: views must NOT be anon-readable.
{
  for (const view of ['view_student_subject_performance', 'view_global_leaderboard']) {
    const r = await fetch(`${BASE}/rest/v1/${view}?select=*`, { headers: anonHeaders() });
    assert(r.status === 401 || r.status === 403 || r.status === 404,
      `${view} not anon-readable`,
      `got ${r.status}`);
  }
}

// ME-14: chat_rooms direct REST insert must be bound (self-owned + group).
{
  const r = await fetch(`${BASE}/rest/v1/chat_rooms`, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ creator_id: AUDIT_UID, name: '', is_group: true }) });
  assert(r.status === 401 || r.status === 403 || r.status === 400,
    'ME-14: chat_rooms direct INSERT constrained',
    `got ${r.status}`);
}

// ME-16: friend_requests status must only change via RPC.
{
  const r = await fetch(`${BASE}/rest/v1/friend_requests?id=eq.00000000-0000-0000-0000-000000000001`, {
    method: 'PATCH', headers: authHeaders(), body: JSON.stringify({ status: 'accepted' }),
  });
  assert(r.status === 401 || r.status === 403 || r.status === 404,
    'ME-16: friend_requests status not directly updatable',
    `got ${r.status}`);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nStep 4: App-level API hardening (server must be on :3000)');

async function app(pathname, { method = 'GET', body, headers = {}, origin } = {}) {
  const h = { Cookie: cookieHeader, ...headers };
  if (origin) h.Origin = origin;
  const r = await fetch(`${APP}${pathname}`, {
    method,
    headers: h,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, text: await r.text() };
}

// ME-19: security headers present on every response.
{
  const r = await fetch(`${APP}/auth/login`);
  const csp = r.headers.get('content-security-policy') || '';
  assert(r.status === 200, 'ME-19: /auth/login renders (200)');
  assert(csp.includes("default-src 'self'") && csp.includes("object-src 'none'"),
    'ME-19: CSP present with safe defaults');
  assert(r.headers.get('strict-transport-security') && r.headers.get('strict-transport-security').includes('max-age=63072000'),
    'ME-19: HSTS present (2-year)');
  assert(r.headers.get('x-content-type-options') === 'nosniff', 'ME-19: X-Content-Type-Options nosniff');
  assert(r.headers.get('x-frame-options') === 'SAMEORIGIN', 'ME-19: X-Frame-Options SAMEORIGIN');
  assert(r.headers.get('referrer-policy') === 'strict-origin-when-cross-origin', 'ME-19: Referrer-Policy');
  assert(!r.headers.get('x-powered-by'), 'ME-19: X-Powered-By disabled');
}

// ME-10: CSRF — cross-origin state-changing POST blocked, same-origin allowed.
{
  const evil = await app('/api/quiz/complete', { method: 'POST', body: { quiz_id: 'csrf-probe', score: 1 }, origin: 'https://evil.example' });
  assert(evil.status === 403, 'ME-10: cross-origin state-changing POST blocked (403)');
  const ok = await app('/api/quiz/complete', { method: 'POST', body: { quiz_id: 'csrf-probe-ok', score: 1 }, origin: 'http://localhost:3000' });
  assert(ok.status === 200, 'ME-10: same-origin POST allowed');
}

// ME-05: rate limiting — 23 rapid quiz POSTs must be throttled (a few slots may
// already be consumed by the same-origin CSRF probe in this step's window, so
// assert the throttling threshold holds rather than an exact 20/3 split).
{
  let statuses = [];
  for (let i = 0; i < 23; i++) {
    const r = await app('/api/quiz/complete', { method: 'POST', body: { quiz_id: 'ratelimit-probe', score: 50 } });
    statuses.push(r.status);
  }
  const okCount = statuses.filter((s) => s === 200).length;
  const limited = statuses.filter((s) => s === 429).length;
  assert(okCount + limited === 23 && limited >= 3 && okCount <= 20,
    'ME-05: rate limit throttles (20 allowed/60s window, rest 429)',
    `got ${okCount}x200 + ${limited}x429`);
}

// ME-02: middleware uses getUser (forged cookie → redirect to login).
{
  const r = await fetch(`${APP}/teacher`, { headers: { Cookie: `${COOKIE_NAME}=garbage` }, redirect: 'manual' });
  assert(r.status === 307 && (r.headers.get('location') || '').includes('/auth/login'),
    'ME-02: forged session cookie rejected by middleware (redirect to login)',
    `got ${r.status} ${r.headers.get('location')}`);
}

// ME-03/ME-04: enumeration-neutral auth errors are implemented client-side in
// AuthContext.tsx (GoTrue's own messages never reach the user). Static check.
{
  const p = path.join(srcDir, 'context', 'AuthContext.tsx');
  const s = fs.readFileSync(p, 'utf8');
  assert(s.includes('Could not create the account. If you already have one, sign in instead.'),
    'ME-04: signup maps every account-level failure to one generic message');
  assert(s.includes('Invalid email or password. Please check your credentials.'),
    'ME-04: signin maps wrong-password/not-confirmed/invalid-credentials to one generic message');
  // Check that the signup and signin functions specifically do not pass through raw error.message
  const signUpFn = s.slice(s.indexOf('const signUpWithEmail ='), s.indexOf('const signInWithGoogle ='));
  assert(!signUpFn.includes('error: error.message'),
    'ME-04: raw GoTrue error.message is never passed through in signUpWithEmail or signInWithEmail');
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nStep 5: Static source assertions');


// HI-06: no public Gemini key fallback inlined into the client bundle.
{
  const hits = files.filter((f) => /src[\\/]lib[\\/](lessons[\\/]llm\.ts|supabase[\\/]lessons\.ts|ai[\\/]gemini\.ts)/.test(f));
  let clean = true;
  for (const f of hits) {
    const src = fs.readFileSync(f, 'utf8');
    if (/NEXT_PUBLIC_NVIDIA_API_KEY/.test(src)) { clean = false; break; }
  }
  assert(clean, 'HI-06: no NEXT_PUBLIC_NVIDIA_API_KEY fallback in client/server key resolution');
}

// XSS: no eval / new Function anywhere in src (zero exceptions), and
// dangerouslySetInnerHTML only in the single audited chart renderer.
// ElementView.tsx injects SVG built by renderChartSvg(), whose every dynamic
// interpolation is escapeHtml()-escaped or schema-validated numeric (see the
// stored-XSS regression test "neutralizes attribute-breakout payloads" in
// src/lib/presentations/html-mapping.test.ts). Any NEW dangerouslySetInnerHTML
// site fails this gate until it is audited the same way.
{
  const dynamicCode = files.filter((f) => {
    const s = fs.readFileSync(f, 'utf8');
    return /\beval\s*\(|new\s+Function\s*\(/.test(s);
  });
  assert(dynamicCode.length === 0, 'XSS: no eval/new Function in src', dynamicCode.join(', ') || undefined);
  // Match actual JSX prop usage (dangerouslySetInnerHTML={...}), not mere
  // mentions of the name in comments or test descriptions.
  const htmlInjection = files.filter((f) => {
    const s = fs.readFileSync(f, 'utf8');
    return /dangerouslySetInnerHTML\s*=\s*\{/.test(s);
  });
  const allowedHtmlInjection = [
    `src${path.sep}features${path.sep}presentations${path.sep}ElementView.tsx`,
  ];
  const unaudited = htmlInjection.filter(
    (f) => !allowedHtmlInjection.some((a) => f.endsWith(a))
  );
  assert(unaudited.length === 0, 'XSS: dangerouslySetInnerHTML only in audited ElementView.tsx', unaudited.join(', ') || undefined);
}

// ME-01/ME-10: hardened cookie options in both supabase adapters.
{
  for (const f of ['server.ts', 'middleware.ts']) {
    const p = path.join(srcDir, 'lib', 'supabase', f);
    const s = fs.readFileSync(p, 'utf8');
    assert(s.includes('httpOnly: true') && s.includes("sameSite: 'lax'"),
      `ME-01: hardened cookie flags (httpOnly, sameSite=lax) in ${f}`);
    // merge-order guard: hardened flags must be spread AFTER ssr defaults
    // (both branches of cookieOptions() keep defaults-first ordering)
    assert(/\.\.\.options,\s*\.\.\.HARDENED_COOKIE_OPTIONS/.test(s),
      `ME-01: hardened flags override ssr defaults in ${f}`);
  }
}

// CR-05: quiz completion XP uses server-issued idempotent source ids.
{
  const p = path.join(srcDir, 'app', 'api', 'quiz', 'complete', 'route.ts');
  const s = fs.readFileSync(p, 'utf8');
  assert(/quizSourceId\(user\.id, quizId\)/.test(s) && /createHash\('sha256'\)/.test(s),
    'INF-03: quiz XP source id is server-derived (deterministic, not client-minted)');
}

// ME-10: every state-changing API route imports originGuard.
{
  const apiDir = path.join(srcDir, 'app', 'api');
  const routes = walk(apiDir).filter((f) => f.endsWith('route.ts'));
  let unguarded = [];
  for (const f of routes) {
    const s = fs.readFileSync(f, 'utf8');
    if (/export (async )?function (POST|DELETE|PUT|PATCH)\b/.test(s) && !/originGuard/.test(s)) {
      unguarded.push(f.replace(srcDir + path.sep, ''));
    }
  }
  assert(unguarded.length === 0, 'ME-10: all state-changing API routes carry originGuard', unguarded.join(', ') || undefined);
}

// ME-02: middleware must NOT use getSession (cookie-trust).
{
  const p = path.join(srcDir, 'middleware.ts');
  const s = fs.readFileSync(p, 'utf8');
  assert(!/getSession\(\)/.test(s) && /auth\.getUser\(\)/.test(s),
    'ME-02: middleware uses getUser() (server-validated), never getSession()');
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n====================================================');
console.log(`SUMMARY: ${passedTests}/${totalTests} Tests Passed (${failedTests} Failed)`);
console.log('====================================================\n');

if (failedTests > 0) {
  console.log('Failures:');
  for (const f of failures) console.log(`  - ${f.description}${f.detail ? ` [${f.detail}]` : ''}`);
  process.exit(1);
} else {
  process.exit(0);
}
})().catch((err) => {
  console.error('Adversarial suite crashed:', err);
  process.exit(2);
});
