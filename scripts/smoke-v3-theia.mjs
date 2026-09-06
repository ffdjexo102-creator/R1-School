import { WebSocket } from 'ws';

console.log('=== Theia WS security smoke ===');
console.log('Testing against http://localhost:3000/api/studio/theia-proxy/terminal');

async function testWs(label, opts={}) {
  const url = 'ws://localhost:3000/api/studio/theia-proxy/terminal';
  console.log(`\n--- ${label} ---`);
  console.log('opts', JSON.stringify(opts));
  return new Promise((resolve)=>{
    const ws = new WebSocket(url, {
      headers: {
        Origin: opts.origin || 'http://localhost:3000',
        Cookie: opts.cookie || '',
        ...(opts.extraHeaders||{})
      }
    });
    let done=false;
    const timer = setTimeout(()=>{
      if (!done) { done=true; console.log('timeout (no response)'); try{ ws.terminate(); }catch{} resolve({ label, result:'timeout' }); }
    }, 5000);
    ws.on('open', ()=>{
      console.log('WS open (should only happen for admin)');
      if (!done) { clearTimeout(timer); done=true; ws.close(); resolve({ label, result:'open' }); }
    });
    ws.on('unexpected-response', (req,res)=>{
      console.log(`unexpected-response ${res.statusCode} ${res.statusMessage}`);
      let body='';
      res.on('data',d=>body+=d);
      res.on('end',()=>{
        console.log('body', body.slice(0,300));
        if (!done) { clearTimeout(timer); done=true; resolve({ label, status: res.statusCode, body }); }
      });
    });
    ws.on('error', (e)=>{
      console.log('ws error', e.message);
      if (!done) { clearTimeout(timer); done=true; resolve({ label, error:e.message }); }
    });
    ws.on('close', (code, reason)=>{
      console.log(`close code=${code} reason=${reason}`);
      if (!done) { clearTimeout(timer); done=true; resolve({ label, code, reason: reason.toString() }); }
    });
  });
}

// 1. Unauthenticated (no cookie)
const r1 = await testWs('1) unauthenticated no cookie (expect 403)');

// 2. Student cookie (create student user)
import { createClient } from '@supabase/supabase-js';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const svc = process.env.SUPABASE_SERVICE_ROLE_KEY;
const admin = createClient(url, svc, { auth:{ persistSession:false }});
const ts = Date.now();
const emailStudent = `smoke-student-${ts}@r1-smoke.test`;
const pass='SmokeTheia123!';
const { data: uS } = await admin.auth.admin.createUser({ email: emailStudent, password: pass, email_confirm:true });
const clientS = createClient(url, anon, { auth:{ persistSession:false }});
const { data: sS } = await clientS.auth.signInWithPassword({ email: emailStudent, password: pass });
const tokenS = sS.session.access_token;
// Need to get cookie string that server.mjs expects: it parses cookie header for supabase auth tokens
// The server.mjs verifyStudioWsAdmin uses createServerClient with cookies.get that looks for sb-<ref>-auth-token cookies
// We need to figure cookie name: For Supabase, cookie is sb-<project>-auth-token
// Let's try to get via supabase SSR: we can just set Cookie: sb-pdioqpxvgiotuhkvbchj-auth-token=<token> but need correct format (it stores JSON)
// Simpler: we can use the access_token as Bearer? But server.mjs only checks cookies, not Authorization. So we need to set the exact cookie that createServerClient expects.
// The createServerClient will try to parse cookie `sb-pdioqpxv...-auth-token` and `sb-...-auth-token.0` etc chunked.
// The value is base64 JSON containing access_token etc. Easiest: we can use `clientS.auth.getSession()` to get session and then try to set cookie as JSON stringified session?
// Actually supabase-js sets cookies via `set` callback, but our clientS is not using Next cookies. We can manually construct cookie header that createServerClient will parse as session.
// Let's inspect what cookie server expects: it calls supabase.auth.getUser() which will try to get user from the token stored in cookies via the `get` function we supply.
// The `get` function does: header.match for name, and also chunked `name.0`, `name.1` etc, and combines.
// So if we set a single cookie `sb-pdioqpxvgiotuhkvbchj-auth-token` with value being the access_token, it may not be enough - it expects the full session JSON?
// Let's try both: set cookie as access_token and as JSON containing access_token.
// We'll try to brute force by setting multiple cookie variants.

function makeCookieHeaders(session){
  // Try to mimic what @supabase/ssr sets: it stores the session as JSON stringified and base64?
  // Actually it stores as base64-encoded JSON chunks. Let's just try setting the access token directly and also the full session.
  const projectRef = 'pdioqpxvgiotuhkvbchj';
  const cookieName = `sb-${projectRef}-auth-token`;
  const sessionStr = JSON.stringify(session);
  const encoded = encodeURIComponent(sessionStr);
  // Also chunk if > 3000?
  const headers = [
    `${cookieName}=${encoded}`,
    `${cookieName}.0=${encoded.slice(0,3000)}`,
    `${cookieName}=${session.access_token}`,
  ];
  return headers.join('; ');
}

const cookieStudent = makeCookieHeaders(sS.session);
console.log('student cookie sample', cookieStudent.slice(0,200));
const r2 = await testWs('2) student cookie (expect 403)', { cookie: cookieStudent });

// 3. Teacher (create with teacher role)
const emailTeacher = `smoke-teacher-${ts}@r1-smoke.test`;
const { data: uT } = await admin.auth.admin.createUser({ email: emailTeacher, password: pass, email_confirm:true });
await admin.from('profiles').upsert({ id: uT.user.id, email: emailTeacher, role:'teacher' });
const clientT = createClient(url, anon, { auth:{ persistSession:false }});
const { data: sT } = await clientT.auth.signInWithPassword({ email: emailTeacher, password: pass });
const cookieTeacher = makeCookieHeaders(sT.session);
const r3 = await testWs('3) teacher cookie (expect 403 admin-only)', { cookie: cookieTeacher });

// 4. Admin
const emailAdmin = `smoke-admin-${ts}@r1-smoke.test`;
const { data: uA } = await admin.auth.admin.createUser({ email: emailAdmin, password: pass, email_confirm:true });
await admin.from('profiles').upsert({ id: uA.user.id, email: emailAdmin, role:'admin' });
await admin.from('user_roles').insert({ user_id: uA.user.id, role:'admin' }).catch(()=>{});
// Also ensure get_my_roles returns admin
const clientA = createClient(url, anon, { auth:{ persistSession:false }});
const { data: sA } = await clientA.auth.signInWithPassword({ email: emailAdmin, password: pass });
const cookieAdmin = makeCookieHeaders(sA.session);
console.log('admin roles check');
const tempClient = createClient(url, anon, { auth:{ persistSession:false }, global:{ headers:{ Authorization: `Bearer ${sA.session.access_token}` } }});
const { data: roles } = await tempClient.rpc('get_my_roles');
console.log('admin get_my_roles via anon client with Bearer', roles);
const r4 = await testWs('4) admin cookie (expect 101 or 503 if Theia not running, but not 403)', { cookie: cookieAdmin });

// 5. Origin mismatch (admin cookie but evil origin)
const r5 = await testWs('5) admin cookie + evil origin (expect 403)', { cookie: cookieAdmin, origin: 'http://evil.com' });

// 6. Direct HTTP upgrade check via fetch (should be 426 or 403)
console.log('\n--- 6) HTTP GET to WS endpoint (expect 403 or 426) ---');
try {
  const r = await fetch('http://localhost:3000/api/studio/theia-proxy/terminal', { headers:{ Cookie: cookieAdmin } });
  console.log('HTTP GET status', r.status, await r.text().then(t=>t.slice(0,200)));
} catch(e){ console.log('HTTP GET error', e.message); }

// cleanup
await admin.auth.admin.deleteUser(uS.user.id);
await admin.auth.admin.deleteUser(uT.user.id);
await admin.auth.admin.deleteUser(uA.user.id);
console.log('\ncleanup done');
console.log('\nSummary:');
console.log('1 unauth', r1);
console.log('2 student', r2);
console.log('3 teacher', r3);
console.log('4 admin', r4);
console.log('5 evil origin', r5);
