/**
 * Live-database health check for the Mandatory R1 Welcome gate.
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY from
 * .env.local and probes the LIVE Supabase REST API (read-only, no session
 * required — schema errors are visible even under RLS).
 *
 *   node scripts/check-r1-gate.js
 *
 * Exit code 0 = gate schema is provisioned (gate is live).
 * Exit code 1 = schema missing — run the R1 migrations in the Supabase
 *               dashboard (SQL editor) and re-run this script:
 *                 supabase/migrations/20260814000001_r1_native_learning_engine.sql
 *                 supabase/migrations/20260814000002_fix_avatars_bucket_rls.sql
 *                 supabase/migrations/20260814000003_mandatory_welcome_gate.sql
 */
const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '..', '.env.local');
if (!fs.existsSync(envPath)) {
  console.error('[FAIL] .env.local not found — cannot determine the live Supabase project.');
  process.exit(1);
}

const env = {};
for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
  const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2];
}

const base = (env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
if (!base || !key) {
  console.error('[FAIL] NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY missing from .env.local.');
  process.exit(1);
}

const headers = { apikey: key, Authorization: `Bearer ${key}` };

async function probe(label, url) {
  try {
    const res = await fetch(url, { headers });
    if (res.ok) {
      console.log(`  [PASS] ${label}`);
      return true;
    }
    const body = await res.json().catch(() => ({}));
    console.log(`  [FAIL] ${label} — HTTP ${res.status}: ${body.message || ''}`);
    return false;
  } catch (err) {
    console.log(`  [FAIL] ${label} — request error: ${err.message}`);
    return false;
  }
}

async function main() {
  console.log(`R1 Welcome gate — live schema check for ${base}\n`);

  const colOk = await probe(
    'profiles.r1_onboarded column exists (gate flag)',
    `${base}/rest/v1/profiles?select=r1_onboarded&limit=1`
  );
  const tblOk = await probe(
    'r1_domains table exists (R1 engine provisioned)',
    `${base}/rest/v1/r1_domains?select=slug&limit=1`
  );

  console.log('');
  if (colOk && tblOk) {
    console.log('OK — the R1 Welcome gate is provisioned and LIVE in this database.');
    console.log('New accounts (r1_onboarded = FALSE) are now blocked until they complete Welcome.');
    process.exit(0);
  }

  console.log('MISSING — the R1 migrations have NOT been applied to the live database.');
  console.log('Without them the gate is deliberately inert (it cannot read a flag that does not');
  console.log('exist), so every user enters the app normally — this is the bug you observed.');
  console.log('');
  console.log('Fix — Supabase Dashboard → SQL Editor → run these files IN ORDER:');
  console.log('  1. supabase/migrations/20260814000001_r1_native_learning_engine.sql');
  console.log('  2. supabase/migrations/20260814000002_fix_avatars_bucket_rls.sql');
  console.log('  3. supabase/migrations/20260814000003_mandatory_welcome_gate.sql');
  console.log('Then re-run:  node scripts/check-r1-gate.js');
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
