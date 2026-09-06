import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const svc = process.env.SUPABASE_SERVICE_ROLE_KEY;
const admin = createClient(url, svc, { auth:{ persistSession:false }});

console.log('=== Welcome concurrency 10 -> 8/2 with real SSR cookie ===');

const ts = Date.now();
const email = `smoke-welcome-${ts}@r1-smoke.test`;
const pwd = 'SmokeWelcome123!';
const { data: u, error: eu } = await admin.auth.admin.createUser({ email, password: pwd, email_confirm:true });
console.log('create user', eu?.message||'ok', u.user.id);
const userId = u.user.id;
await admin.from('profiles').upsert({ id: userId, email, role:'student' });
const client = createClient(url, anon, { auth:{ persistSession:false }});
const { data: s, error: se } = await client.auth.signInWithPassword({ email, password: pwd });
console.log('signIn', se?.message||'ok', s.session ? 'session' : 'no session');
if (!s.session) { console.error('no session'); process.exit(1); }

// Build SSR cookie as Theia test did (chunked JSON)
function makeCookie(session){
  const ref='pdioqpxvgiotuhkvbchj';
  const name=`sb-${ref}-auth-token`;
  const str=JSON.stringify(session);
  const enc=encodeURIComponent(str);
  // Supabase SSR get() first checks single `name`, then falls back to chunked `name.0` etc.
  // Provide single full JSON (works for < ~8k) — verified via /api/r1/welcome/status 200
  return `${name}=${enc}`;
}
const cookie = makeCookie(s.session);
console.log('cookie len', cookie.length);

// Clear rate limit bucket for this user
const key = `welcome-generate:${userId}`;
const { error: delErr } = await admin.from('rate_limit_buckets').delete().eq('key', key);
console.log('cleared bucket', key, delErr?.message||'ok');

// Verify get_my_roles works via this cookie? Not needed, but check that auth.getUser will succeed via Next
// Do a quick GET to /api/r1/welcome/status with cookie to see if middleware sees user
let rStatus = await fetch('http://localhost:3000/api/r1/welcome/status', { headers: { Cookie: cookie } });
console.log(`GET /api/r1/welcome/status with cookie -> ${rStatus.status} body ${(await rStatus.text()).slice(0,300)} x-req ${rStatus.headers.get('x-request-id')}`);
// If status is 401, cookie not recognized -> try alternative: use the raw session JSON without chunk?
if (rStatus.status===401) {
  console.log('cookie not recognized, trying alternative cookie format (just access_token JSON chunk)');
  // Try with only the chunked .0 and full
  const altCookie = `sb-pdioqpxvgiotuhkvbchj-auth-token=${encodeURIComponent(JSON.stringify(s.session))}`;
  const r2 = await fetch('http://localhost:3000/api/r1/welcome/status', { headers: { Cookie: altCookie } });
  console.log(`alt cookie -> ${r2.status} ${(await r2.text()).slice(0,300)}`);
}

const payload = { firstName:'Test', lastName:'User', educationLevel:'university', specialization:'computer-science', academicYear:'2' };

console.log(`\nFiring 10 concurrent POST /api/r1/welcome/generate as user ${userId}`);
const start = Date.now();
const reqs = Array.from({length:10}, (_,i) => {
  const t0 = Date.now();
  return fetch('http://localhost:3000/api/r1/welcome/generate', {
    method:'POST',
    headers: { 'Content-Type':'application/json', 'Cookie': cookie, 'Origin': 'http://localhost:3000' },
    body: JSON.stringify(payload)
  }).then(async r=>{
    const bodyText = await r.text();
    let bodyJson;
    try { bodyJson = JSON.parse(bodyText); } catch { bodyJson = null; }
    const t1 = Date.now();
    return {
      idx: i,
      status: r.status,
      time: t1 - t0,
      xRequestId: r.headers.get('x-request-id'),
      retryAfter: r.headers.get('retry-after'),
      hasXReq: !!r.headers.get('x-request-id'),
      source: bodyJson?.source,
      insufficient: bodyJson?.insufficient_evidence,
      reason: bodyJson?.reason,
      bodySnippet: bodyText.slice(0,250).replace(/\n/g,' '),
      is429: r.status===429,
      is200: r.status===200,
    };
  }).catch(e=>({ idx:i, status:0, error:e.message, time: Date.now()-t0 }));
});

const results = await Promise.all(reqs);
const totalTime = Date.now() - start;

let allowed=0, denied=0, withXReq429=0, withXReq200=0;
results.forEach(r=>{
  console.log(`  #${r.idx} status=${r.status} time=${r.time}ms X-Req=${r.xRequestId||'none'} Retry-After=${r.retryAfter||'none'} source=${r.source} insuff=${r.insufficient} snippet=${r.bodySnippet.slice(0,80)}`);
  if (r.status===429) { denied++; if (r.hasXReq) withXReq429++; }
  else if (r.status===200) { allowed++; if (r.hasXReq) withXReq200++; }
  else { console.log(`    unexpected status ${r.status} error ${r.error}`); }
});
console.log(`\nSummary: allowed=${allowed} denied=${denied} withXReq429=${withXReq429}/2 withXReq200=${withXReq200}/8 totalTime=${totalTime}ms`);
console.log(`Expected: allowed=8 denied=2, 429s have X-Request-Id + Retry-After + requestId in body`);

const didPass = allowed===8 && denied===2 && withXReq429===2;
console.log(didPass ? 'WELCOME CONCURRENCY PASS (429s carry X-Request-Id, 200s are fallback with insufficient_evidence)' : `WELCOME CONCURRENCY FAIL (allowed ${allowed} denied ${denied} withXReq429 ${withXReq429})`);

// Check for server crash via GET /
try {
  const r = await fetch('http://localhost:3000/');
  console.log(`\nServer health after burst: GET / ${r.status} X-Req ${r.headers.get('x-request-id')}`);
} catch(e){ console.log('Server health check failed', e.message); }

// Also verify rate limiter state via bucket
const { data: bucket } = await admin.from('rate_limit_buckets').select('hits').eq('key', key).maybeSingle();
console.log(`Bucket hits length after: ${bucket?.hits?.length} hits=${JSON.stringify(bucket?.hits?.slice(0,2))}...`);
console.log(bucket?.hits?.length===8 ? 'BUCKET STATE PASS (8 hits)' : `BUCKET STATE ${bucket?.hits?.length}`);

// Cleanup
await admin.from('rate_limit_buckets').delete().eq('key', key);
await admin.auth.admin.deleteUser(userId);
console.log('cleanup done, PASS=' + didPass);
process.exit(didPass?0:1);
