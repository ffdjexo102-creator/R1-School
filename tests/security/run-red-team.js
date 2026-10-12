// =============================================================================
// R1 SCHOOL — PHASE 25 RED-TEAM SECURITY SUITE
// -----------------------------------------------------------------------------
// Live probes against the deployed Supabase project + the running Next server
// (http://localhost:3000), plus static source checks. Every assertion mirrors a
// Phase 25 finding (R-1, R-2, R-5, ORACLE, MEDIUM) and its remediation in
// supabase/migrations/20260815000005_phase25_hardening.sql + the app-level
// hardening (sanitized errors, rate limits, no answer-key oracle).
//
//   node tests/security/run-red-team.js
//
// Audit account: r1-forensic-audit@example.com / ForensicAudit2026!x9
// (override with R1_AUDIT_EMAIL / R1_AUDIT_PASSWORD if desired)
//
// IMPORTANT — DB-level assertions (R-1, R-5, ORACLE, MEDIUM column revokes)
// REQUIRE migration 20260815000005_phase25_hardening.sql to be applied in the
// Supabase SQL editor; they FAIL until then and pass after. This is by design:
// running the suite before applying the migration demonstrates the live
// exploit; running it after proves the fix.
//
//   Before migration 0005:  the R-1/R-5/ORACLE probes report FAIL (exploit
//                           still open) and may award a few XP to the audit
//                           account (cap-bypass probes only).
//   After migration 0005:   those probes report PASS.
//   Static checks + regression guards pass regardless.
// =============================================================================

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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

// A real domain id used by the phase-21 adversarial suite.
const REAL_DOMAIN_ID = '6b6e759e-f140-49e1-9c96-4470075e2766';

const rootDir = path.join(__dirname, '..', '..');
const srcDir = path.join(rootDir, 'src');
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
console.log('  R1 SCHOOL — PHASE 25 RED-TEAM SECURITY SUITE');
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
console.log('\nStep 1: R-1 — award_xp per-type caps & tight whitelist (DB; requires migration 0005)');

// R-1a: cap bypass — 100 XP as diagnostic_completion is above the authoritative
// 30-XP cap. Old code accepted 1..200 (the farm vector); new code rejects.
// A fresh source_id is used each run so idempotency never masks the probe.
{
  const body = {
    p_source_type: 'diagnostic_completion',
    p_amount: 100,
    p_source_id: crypto.randomUUID(),
    p_description: 'red-team cap probe',
    p_metadata: {},
  };
  const r = await rpc('award_xp', body, authHeaders());
  assert(![200, 201].includes(r.status),
    'R-1a: award_xp rejects diagnostic_completion over the 30 XP cap',
    `got ${r.status} ${JSON.stringify(r.body).slice(0, 80)}`);
}

// R-1b: tightened whitelist — lesson_completion was removed as an XP source;
// it must be rejected outright (old code awarded it).
{
  const body = {
    p_source_type: 'lesson_completion',
    p_amount: 10,
    p_source_id: crypto.randomUUID(),
    p_description: 'red-team whitelist probe',
    p_metadata: {},
  };
  const r = await rpc('award_xp', body, authHeaders());
  assert(![200, 201].includes(r.status),
    'R-1b: award_xp rejects removed source type lesson_completion',
    `got ${r.status} ${JSON.stringify(r.body).slice(0, 80)}`);
}

// R-1c: regression — a legitimate at-cap quiz award still succeeds (5 XP here
// to avoid consuming budget; the real product reward is 15 XP <= cap 15).
{
  const body = {
    p_source_type: 'quiz_completion',
    p_amount: 5,
    p_source_id: crypto.randomUUID(),
    p_description: 'red-team regression probe',
    p_metadata: {},
  };
  const r = await rpc('award_xp', body, authHeaders());
  assert([200, 201].includes(r.status),
    'R-1c: award_xp still accepts a legitimate quiz_completion award',
    `got ${r.status} ${JSON.stringify(r.body).slice(0, 80)}`);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nStep 2: R-5 + ORACLE — onboarding bypass & answer-key oracle (DB; requires migration 0005)');

// R-5: r1_set_onboarded is dead code; authenticated EXECUTE must be revoked.
{
  const r = await rpc('r1_set_onboarded', {}, authHeaders());
  assert(r.status === 401 || r.status === 403 || r.status === 404,
    'R-5: r1_set_onboarded not callable by authenticated',
    `got ${r.status} ${JSON.stringify(r.body).slice(0, 80)}`);
}

// ORACLE: r1_grade_responses is the answer-key oracle; learners must not be
// able to execute it directly (revoked to internal-only).
{
  const probe = { p_attempt_id: '00000000-0000-0000-0000-0000000000ff', p_answers: [] };
  const auth = await rpc('r1_grade_responses', probe, authHeaders());
  assert(auth.status === 401 || auth.status === 403 || auth.status === 404,
    'ORACLE: r1_grade_responses NOT callable by authenticated',
    `got ${auth.status} ${JSON.stringify(auth.body).slice(0, 80)}`);
  const anon = await rpc('r1_grade_responses', probe, anonHeaders());
  assert(anon.status === 401 || anon.status === 403 || anon.status === 404,
    'ORACLE: r1_grade_responses NOT callable by anon',
    `got ${anon.status} ${JSON.stringify(anon.body).slice(0, 80)}`);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nStep 3: Regression guards — legit surfaces still work');

// R-2 regression: r1_record_progress_event remains callable by authenticated
// (it reports observations; it no longer moves placements — covered statically).
{
  const r = await rpc('r1_record_progress_event', {
    p_domain_id: REAL_DOMAIN_ID,
    p_source: 'lesson',
    p_observations: [{ dimension: 'focus', value: 50 }],
    p_meta: {},
  }, authHeaders());
  assert([200, 201, 400].includes(r.status),
    'R-2: r1_record_progress_event still reachable (no regressions)',
    `got ${r.status} ${JSON.stringify(r.body).slice(0, 80)}`);
}

// MEDIUM regression: a plain learner cannot INSERT a course with a forged
// teacher_id (self-ownership + role check on the INSERT policy).
{
  const r = await fetch(`${BASE}/rest/v1/courses`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      title: 'red-team probe course',
      subject: 'General',
      stage: 1,
      level: 1,
      language: 'en',
      teacher_id: AUDIT_UID,
    }),
  });
  assert(r.status === 401 || r.status === 403 || r.status === 400 || r.status === 404,
    'MEDIUM: courses INSERT denied for non-teacher',
    `got ${r.status}`);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nStep 4: App-level probes (Next server must be on :3000)');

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

// ME-10: CSRF — cross-origin state-changing POST blocked.
{
  const r = await app('/api/ai/test-key', {
    method: 'POST',
    body: { apiKey: 'sk-or-v1-red-team-probe' },
    origin: 'https://evil.example',
  });
  assert(r.status === 403, 'ME-10: cross-origin state-changing POST blocked (403)');
}

// Sanitized errors: an unauthenticated /api/r1/me must return 401, not a 500
// with stack noise.
{
  const r = await fetch(`${APP}/api/r1/me`, { redirect: 'manual' });
  assert(r.status === 401, 'App: /api/r1/me unauthenticated -> 401');
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nStep 5: Static source assertions (Phase 25 code)');

// Phase 25: no raw error.message / err.message reaches a client response.
// Server-side console.* logging is excluded: logging the real error to the
// server log is the intended behavior, not a client leak.
{
  const leaks = [];
  for (const f of files) {
    if (!f.includes(`${path.sep}api${path.sep}`)) continue;
    const s = fs.readFileSync(f, 'utf8');
    const nonLog = s
      .split(/\r?\n/)
      .filter((line) => !/^\s*console\.(log|warn|error|info|debug)\b/.test(line))
      .join('\n');
    if (/error\.message\s*\}|:\s*err\.message|instanceof\s+Error\s*\?\s*err\.message/.test(nonLog)) {
      leaks.push(f.replace(srcDir + path.sep, ''));
    }
  }
  assert(leaks.length === 0, 'PH25: no raw error.message leaks in API responses', leaks.join(', ') || undefined);
}

// PH25: apiError helper exists and returns a generic message (never the real error).
{
  const p = path.join(srcDir, 'lib', 'api-error.ts');
  const s = fs.readFileSync(p, 'utf8');
  assert(s.includes('apiError') && s.includes('{ error: fallback') && s.includes('status: 500') && s.includes('err.stack'),
    'PH25: src/lib/api-error.ts sanitizes errors (generic 500 body, stack logged server-side)');
}

// ORACLE (app): submit routes must NOT invoke r1_grade_responses as an RPC
// (a comment explaining the removal is fine).
{
  const bad = [];
  for (const f of files) {
    if (!f.includes(`${path.sep}assessment${path.sep}`) && !f.includes(`${path.sep}assessments${path.sep}`)) continue;
    if (!f.endsWith('route.ts')) continue;
    const s = fs.readFileSync(f, 'utf8');
    if (/\.rpc\(\s*['"]r1_grade_responses/.test(s)) bad.push(f.replace(srcDir + path.sep, ''));
  }
  assert(bad.length === 0, 'ORACLE: submit routes never invoke r1_grade_responses', bad.join(', ') || undefined);
}

// ORACLE (app): correct_answer must never be SHIPPED in an API response (doc
// comments that explicitly say the client never receives it are fine).
{
  const bad = [];
  for (const f of files) {
    if (!f.includes(`${path.sep}assessment${path.sep}`) && !f.includes(`${path.sep}assessments${path.sep}`)) continue;
    if (!f.endsWith('route.ts')) continue;
    const s = fs.readFileSync(f, 'utf8');
    const nonComment = s
      .split(/\r?\n/)
      .filter((line) => {
        const t = line.trim();
        return !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*') && !t.startsWith('*/');
      })
      .join('\n');
    if (/correct_answer/.test(nonComment)) bad.push(f.replace(srcDir + path.sep, ''));
  }
  assert(bad.length === 0, 'ORACLE: correct_answer never shipped in assessment routes', bad.join(', ') || undefined);
}

// R-2 (app): r1/progress route must not reference r1_learner_placements writes.
{
  const p = path.join(srcDir, 'app', 'api', 'r1', 'progress', 'route.ts');
  const s = fs.readFileSync(p, 'utf8');
  assert(!/from\('r1_learner_placements'\)\s*\.(update|upsert|insert)/.test(s),
    'R-2: r1/progress route performs no placement writes');
}

// PH25: rate limits present on the new surfaces.
{
  const cases = [
    ['lessons', 'blueprint', 'lessons-blueprint'],
    ['lessons', 'part', 'lessons-part'],
    ['ai', 'test-key', 'ai-test-key'],
    ['r1', 'progress', 'r1-progress'],
    ['r1', 'assessments', 'r1-assessments-start'],
  ];
  for (const [dir1, dir2, ns] of cases) {
    const p = path.join(srcDir, 'app', 'api', dir1, dir2, 'route.ts');
    const s = fs.readFileSync(p, 'utf8');
    assert(s.includes(`rateLimit(`) && s.includes(`'${ns}'`),
      `PH25: rate limit (${ns}) wired in ${dir1}/${dir2}/route.ts`);
  }
}

// PH25: ai/test-key never echoes the upstream error body to the client.
{
  const p = path.join(srcDir, 'app', 'api', 'ai', 'test-key', 'route.ts');
  const s = fs.readFileSync(p, 'utf8');
  assert(!/\$\{parsedErr\}/.test(s), 'PH25: ai/test-key does not echo upstream error body');
}

// ME-10: every state-changing API route carries originGuard (regression).
{
  const apiDir = path.join(srcDir, 'app', 'api');
  const routes = walk(apiDir).filter((f) => f.endsWith('route.ts'));
  const unguarded = [];
  for (const f of routes) {
    const s = fs.readFileSync(f, 'utf8');
    if (/export (async )?function (POST|DELETE|PUT|PATCH)\b/.test(s) && !/originGuard/.test(s)) {
      unguarded.push(f.replace(srcDir + path.sep, ''));
    }
  }
  assert(unguarded.length === 0, 'ME-10: all state-changing API routes carry originGuard', unguarded.join(', ') || undefined);
}

// HI-06 (regression): no public Gemini key fallback in the client bundle.
{
  const hits = files.filter((f) => /src[\\/]lib[\\/](lessons[\\/]llm\.ts|supabase[\\/]lessons\.ts|ai[\\/]gemini\.ts)/.test(f));
  let clean = true;
  for (const f of hits) {
    const src = fs.readFileSync(f, 'utf8');
    if (/NEXT_PUBLIC_NVIDIA_API_KEY/.test(src)) { clean = false; break; }
  }
  assert(clean, 'HI-06: no NEXT_PUBLIC_NVIDIA_API_KEY fallback in key resolution');
}

// Migration 0005 exists and carries the authoritative hardening markers.
{
  const p = path.join(rootDir, 'supabase', 'migrations', '20260815000005_phase25_hardening.sql');
  const s = fs.readFileSync(p, 'utf8');
  const markers = [
    "WHEN 'diagnostic_completion' THEN 30",
    "WHEN 'yearly_assessment' THEN 250",
    'Daily XP budget exceeded',
    'NO placement write here',
    'REVOKE ALL ON FUNCTION public.r1_grade_responses(UUID, JSONB) FROM PUBLIC, anon, authenticated',
    'REVOKE EXECUTE ON FUNCTION public.r1_set_onboarded() FROM authenticated',
    'REVOKE UPDATE (likes_count, comments_count, is_pinned)',
    'teacher_id = auth.uid()',
    'owner_id = auth.uid()::text',
  ];
  const missing = markers.filter((m) => !s.includes(m));
  assert(missing.length === 0, 'PH25: migration 0005 contains all hardening markers', missing.join(' | ') || undefined);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n====================================================');
console.log(`SUMMARY: ${passedTests}/${totalTests} Tests Passed (${failedTests} Failed)`);
console.log('====================================================\n');
console.log('NOTE: DB-level assertions (Step 1-2) require migration');
console.log('20260815000005_phase25_hardening.sql to be applied in the Supabase');
console.log('SQL editor. They are expected to FAIL until then.\n');

if (failedTests > 0) {
  console.log('Failures:');
  for (const f of failures) console.log(`  - ${f.description}${f.detail ? ` [${f.detail}]` : ''}`);
  process.exit(1);
} else {
  process.exit(0);
}
})().catch((err) => {
  console.error('Red-team suite crashed:', err);
  process.exit(2);
});
