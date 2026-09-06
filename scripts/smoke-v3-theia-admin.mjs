import { WebSocket } from 'ws';
import { createClient } from '@supabase/supabase-js';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const svc = process.env.SUPABASE_SERVICE_ROLE_KEY;
const admin = createClient(url, svc, { auth:{ persistSession:false }});

async function testWs(label, opts={}) {
  const wsUrl = 'ws://localhost:3000/api/studio/theia-proxy/terminal';
  console.log(`\n--- ${label} ---`);
  return new Promise((resolve)=>{
    const ws = new WebSocket(wsUrl, { headers: { Origin: opts.origin||'http://localhost:3000', Cookie: opts.cookie||'' } });
    let done=false;
    const timer=setTimeout(()=>{ if(!done){done=true; console.log('timeout'); try{ws.terminate();}catch{} resolve({label, result:'timeout'});} }, 6000);
    ws.on('open', ()=>{ console.log('WS open'); if(!done){clearTimeout(timer); done=true; ws.close(); resolve({label, result:'open'});} });
    ws.on('unexpected-response', (req,res)=>{
      console.log(`unexpected-response ${res.statusCode}`);
      let body=''; res.on('data',d=>body+=d); res.on('end',()=>{ console.log('body',body.slice(0,300)); if(!done){clearTimeout(timer); done=true; resolve({label, status:res.statusCode, body}); } });
    });
    ws.on('error', e=>{ console.log('error',e.message); if(!done){clearTimeout(timer); done=true; resolve({label, error:e.message}); } });
    ws.on('close', (c,r)=>{ console.log(`close ${c} ${r}`); if(!done){clearTimeout(timer); done=true; resolve({label, code:c}); } });
  });
}

const ts = Date.now();
const emailAdmin = `smoke-admin2-${ts}@r1-smoke.test`;
const pass='SmokeTheia123!';
const { data: uA } = await admin.auth.admin.createUser({ email: emailAdmin, password: pass, email_confirm:true });
console.log('create admin', uA.user.id);
await admin.from('profiles').upsert({ id: uA.user.id, email: emailAdmin, role:'admin' });
const { error: roleErr } = await admin.from('user_roles').insert({ user_id: uA.user.id, role_id: '2bd51e5d-4a48-49ff-b7d4-a1c4188f09fe' });
console.log('insert user_roles admin', roleErr?.message||'ok');
const clientA = createClient(url, anon, { auth:{ persistSession:false }});
const { data: sA } = await clientA.auth.signInWithPassword({ email: emailAdmin, password: pass });
console.log('signIn admin', sA.user.id);
function makeCookie(session){
  const projectRef='pdioqpxvgiotuhkvbchj';
  const name=`sb-${projectRef}-auth-token`;
  const str=JSON.stringify(session);
  const enc=encodeURIComponent(str);
  return `${name}=${enc}; ${name}.0=${enc.slice(0,3000)}; ${name}=${session.access_token}`;
}
const cookieAdmin = makeCookie(sA.session);
console.log('cookie len', cookieAdmin.length);

// check roles via rpc with that user
const tempClient = createClient(url, anon, { auth:{ persistSession:false }, global:{ headers:{ Authorization: `Bearer ${sA.session.access_token}` } }});
const { data: roles } = await tempClient.rpc('get_my_roles');
console.log('get_my_roles', roles);
 // also try via service role using auth.getUser with cookie? The server's verify will use Cookie header we supply, not Bearer, so we need to ensure our cookie is correctly parsed.
// The server's verifyStudioWsAdmin does: createServerClient(url,anonKey,{cookies:{get(name){...}}})
// It will look for the cookie we set. Our makeCookie sets both full JSON and .0 chunk, should be found.

const r4 = await testWs('admin cookie (expect not 403, maybe 503 or open)', { cookie: cookieAdmin });
console.log('r4', r4);

const r5 = await testWs('admin + evil origin (expect 403)', { cookie: cookieAdmin, origin:'http://evil.com' });
console.log('r5', r5);

// also test HTTP GET
try{
  const r = await fetch('http://localhost:3000/api/studio/theia-proxy/terminal', { headers:{ Cookie: cookieAdmin } });
  console.log('HTTP GET with admin', r.status, await r.text().then(t=>t.slice(0,200)));
}catch(e){ console.log('HTTP GET error', e.message); }

await admin.auth.admin.deleteUser(uA.user.id);
console.log('cleanup');
