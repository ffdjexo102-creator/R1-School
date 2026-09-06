import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const svc = process.env.SUPABASE_SERVICE_ROLE_KEY;

const admin = createClient(url, svc, { auth: { persistSession:false }});
const anonClient = createClient(url, anon, { auth: { persistSession:false }});

console.log('=== Distributed rate-limit smoke ===');
console.log('url', url);

// 1. Direct RPC concurrency test (distributed)
const key = `smoke:rate:${Date.now()}`;
const limit = 5;
const windowMs = 60000;
console.log(`\n1) Direct RPC concurrency: key=${key} limit=${limit} window=${windowMs}`);
// clear any old bucket
await admin.from('rate_limit_buckets').delete().eq('key', key);
console.log('cleared old bucket');

// spawn 10 concurrent RPC calls from same client (simulates concurrent requests)
const rpcCalls = Array.from({length:10}, (_,i) => anonClient.rpc('check_rate_limit', { p_key: key, p_limit: limit, p_window_ms: windowMs }));
const results = await Promise.all(rpcCalls);
let allowed = 0, denied=0;
results.forEach((r,i)=>{
  const row = Array.isArray(r.data) ? r.data[0] : r.data;
  const ok = row?.allowed;
  const retry = row?.retry_after;
  console.log(`  RPC ${i}: allowed=${ok} retry_after=${retry} error=${r.error?.message||'none'}`);
  if (ok) allowed++; else denied++;
});
console.log(`RPC result: allowed=${allowed} denied=${denied} expected allowed=${limit} denied=${10-limit}`);
console.log(allowed===limit && denied===10-limit ? 'RPC CONCURRENCY PASS' : 'RPC CONCURRENCY FAIL');

// 2. Test via HTTP endpoint protected by distributed limiter
// Use welcome/generate which is 8 per minute per userId. Create a user and hit it 10 times concurrently.
console.log('\n2) HTTP endpoint concurrency via /api/r1/welcome/generate (limit 8/min per user)');
const ts = Date.now();
const email = `smoke-rate-${ts}@r1-smoke.test`;
const pass = 'SmokeRate123!';
const { data: u, error: eu } = await admin.auth.admin.createUser({ email, password: pass, email_confirm:true });
console.log('create user', eu?.message||'ok', u?.user?.id);
const client = createClient(url, anon, { auth:{ persistSession:false }});
const { data: s, error: se } = await client.auth.signInWithPassword({ email, password: pass });
console.log('signIn', se?.message||'ok');
if (!s?.session) { console.log('signin fail, skipping HTTP test'); process.exit(0); }
const token = s.session.access_token;
const userId = s.user.id;
// ensure profile exists
const { data: prof } = await admin.from('profiles').select('id').eq('id', userId).maybeSingle();
if (!prof) await admin.from('profiles').insert({ id: userId, email, role:'student' });

// need to also ensure user has AI key? welcome/generate will fallback if no key but still rate-limited before fallback, so we can hit even without key
// Clear bucket for this user namespace
const httpKey = `welcome-generate:${userId}`;
await admin.from('rate_limit_buckets').delete().eq('key', httpKey);
console.log('cleared http bucket', httpKey);

const payload = { firstName:'Test', lastName:'User', educationLevel:'university', specialization:'computer-science', academicYear:'2' };
const httpCalls = Array.from({length:10}, (_,i) =>
  fetch('http://localhost:3000/api/r1/welcome/generate', {
    method:'POST',
    headers: { 'Content-Type':'application/json', 'Authorization': `Bearer ${token}`, 'Cookie': `sb-access-token=${token}; sb-refresh-token=${s.session.refresh_token}` },
    body: JSON.stringify(payload)
  }).then(async r=>{
    const body = await r.text();
    return { status:r.status, headers: Object.fromEntries(r.headers.entries()), body: body.slice(0,400), is429: r.status===429, hasReqId: !!r.headers.get('x-request-id'), reqId: r.headers.get('x-request-id') };
  }).catch(e=>({ status:0, error:e.message }))
);

const httpResults = await Promise.all(httpCalls);
let hAllowed=0, hDenied=0, h429ReqId=0;
httpResults.forEach((r,i)=>{
  console.log(`  HTTP ${i}: status=${r.status} x-req=${r.reqId||'none'} hasReqId=${r.hasReqId} retryAfter=${r.headers['retry-after']||'none'} body=${r.body?.slice(0,80)}`);
  if (r.status===429) { hDenied++; if (r.hasReqId) h429ReqId++; } else if (r.status===200 || r.status===400) hAllowed++; // 200 is fallback or success, 400 would be validation but still allowed
  else if (r.status===0) console.log('  fetch error', r.error);
});
console.log(`HTTP result: allowed~${hAllowed} denied=${hDenied} 429withReqId=${h429ReqId} expected allowed=8 denied=2`);
console.log(hDenied===2 && h429ReqId===2 ? 'HTTP CONCURRENCY PASS' : `HTTP CONCURRENCY ${hDenied===2?'PARTIAL':'FAIL'} (allowed ${hAllowed} denied ${hDenied})`);

// 3. Verify X-Request-Id on normal requests
console.log('\n3) X-Request-Id on normal 200');
const rNormal = await fetch('http://localhost:3000/', { method:'GET' });
console.log(`GET / status=${rNormal.status} x-req=${rNormal.headers.get('x-request-id')||'none'} has=${!!rNormal.headers.get('x-request-id')}`);
console.log(rNormal.headers.get('x-request-id') ? 'NORMAL X-REQ PASS' : 'NORMAL X-REQ FAIL');

const rApi401 = await fetch('http://localhost:3000/api/r1/welcome/status');
console.log(`GET /api/r1/welcome/status status=${rApi401.status} x-req=${rApi401.headers.get('x-request-id')||'none'}`);
console.log(rApi401.headers.get('x-request-id') ? 'API X-REQ PASS (via middleware)' : 'API X-REQ FAIL');

// 4. Multi-process distribution: spawn 2 child node processes each doing 3 RPCs concurrently, verify shared state
console.log('\n4) Multi-process distribution (spawn 2 workers each 3 RPCs)');
const multiKey = `smoke:multi:${Date.now()}`;
await admin.from('rate_limit_buckets').delete().eq('key', multiKey);
import { spawn } from 'node:child_process';
function worker(n){
  return new Promise((res,rej)=>{
    const code = `
      import { createClient } from '@supabase/supabase-js';
      const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {auth:{persistSession:false}});
      const key='${multiKey}';
      Promise.all([1,2,3].map(()=>c.rpc('check_rate_limit',{p_key:key,p_limit:5,p_window_ms:60000}))).then(all=>{
        const rows = all.map(r=>Array.isArray(r.data)?r.data[0]:r.data);
        console.log(JSON.stringify(rows.map(r=>r.allowed)));
        process.exit(0);
      });
    `;
    const child = spawn(process.execPath, ['--input-type=module','-e', code], { env: process.env, stdio:['ignore','pipe','pipe'] });
    let out='', err='';
    child.stdout.on('data',d=>out+=d);
    child.stderr.on('data',d=>err+=d);
    child.on('close',code=>res({out, err, code}));
  });
}
const w1 = await worker(1);
const w2 = await worker(2);
console.log('worker1 out', w1.out.trim(), 'err', w1.err.trim());
console.log('worker2 out', w2.out.trim(), 'err', w2.err.trim());
// After 6 RPCs with limit 5, we should have ~5 allowed total across both workers, 1 denied. Check final bucket.
const { data: bucket } = await admin.from('rate_limit_buckets').select('hits').eq('key', multiKey).maybeSingle();
console.log('bucket hits', bucket?.hits?.length, bucket?.hits);
const totalHits = bucket?.hits?.length || 0;
console.log(totalHits===5 ? 'MULTI-PROCESS PASS (shared state)' : `MULTI-PROCESS ${totalHits===6?'FAIL - not shared, each process counted 3 (would be 6)':'PARTIAL'} hits=${totalHits}`);

// cleanup
await admin.from('rate_limit_buckets').delete().eq('key', key);
await admin.from('rate_limit_buckets').delete().eq('key', httpKey);
await admin.from('rate_limit_buckets').delete().eq('key', multiKey);
await admin.auth.admin.deleteUser(userId);
console.log('\nDone');
