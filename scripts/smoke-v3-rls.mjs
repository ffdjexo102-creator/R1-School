import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://pdioqpxvgiotuhkvbchj.supabase.co';
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_Hx0b5j1N-F00qM9LdiLmIA_jWnSXuhj';
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!service) { console.error('no service key'); process.exit(1); }

const admin = createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } });

async function main() {
  console.log('=== RLS smoke ===');
  console.log('supabase', url);

  // Try to list policies directly via service role querying pg_policies
  const { data: pols, error: pe } = await admin.from('pg_policies').select('*').eq('tablename','ai_lessons').limit(5);
  // This likely fails because pg_policies is not exposed via PostgREST. Try via rpc or direct sql.
  console.log('pg_policies query', pe?.message || 'no error', pols);

  // Instead try to check via service role fetching ai_lessons with auth.uid() simulation not possible, so we do two-account test
  const ts = Date.now();
  const emailA = `smoke-a-${ts}@r1-smoke.test`;
  const emailB = `smoke-b-${ts}@r1-smoke.test`;
  const pass = 'SmokeTest123!';

  console.log('creating users', emailA, emailB);
  const { data: uA, error: eA } = await admin.auth.admin.createUser({ email: emailA, password: pass, email_confirm: true });
  console.log('create A', eA?.message || 'ok', uA?.user?.id);
  const { data: uB, error: eB } = await admin.auth.admin.createUser({ email: emailB, password: pass, email_confirm: true });
  console.log('create B', eB?.message || 'ok', uB?.user?.id);
  if (eA || eB || !uA?.user || !uB?.user) {
    console.log('user creation failed, trying fallback signUp via anon');
    // fallback: signUp via anon client
  }
  const idA = uA?.user?.id;
  const idB = uB?.user?.id;

  // create clients for A and B via signIn
  const clientA = createClient(url, anon, { auth: { autoRefreshToken: false, persistSession: false } });
  const clientB = createClient(url, anon, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: sA, error: sAe } = await clientA.auth.signInWithPassword({ email: emailA, password: pass });
  console.log('signIn A', sAe?.message || 'ok', sA?.user?.id, 'token', !!sA?.session?.access_token);
  const { data: sB, error: sBe } = await clientB.auth.signInWithPassword({ email: emailB, password: pass });
  console.log('signIn B', sBe?.message || 'ok', sB?.user?.id);

  if (!sA?.session || !sB?.session) {
    console.error('signin failed');
    process.exit(1);
  }

  // A creates a lesson via PostgREST directly using its token
  // ai_lessons schema: need to check required fields. Try to insert via service role as A then test RLS read.
  // Use admin to insert with creator_id = idA to simulate AI lesson creation (as if via service role)
  const lessonId = crypto.randomUUID ? crypto.randomUUID() : `00000000-0000-4000-a000-${String(ts).slice(-12).padStart(12,'0')}`;
  // Try to inspect ai_lessons columns via service role select limit 0
  const { data: sample, error: se } = await admin.from('ai_lessons').select('*').limit(1);
  console.log('sample ai_lessons', se?.message || 'ok', sample?.[0] ? Object.keys(sample[0]) : 'empty');

  // Ensure profiles rows exist (auth trigger may not have created them in this env)
  const { data: profA } = await admin.from('profiles').select('id').eq('id', idA).maybeSingle();
  console.log('profile A exists', !!profA);
  if (!profA) {
    const { error: pErr } = await admin.from('profiles').insert({ id: idA, email: emailA, role: 'student' });
    console.log('create profile A', pErr?.message || 'ok');
  }
  const { data: profB } = await admin.from('profiles').select('id').eq('id', idB).maybeSingle();
  if (!profB) {
    const { error: pErr } = await admin.from('profiles').insert({ id: idB, email: emailB, role: 'student' });
    console.log('create profile B', pErr?.message || 'ok');
  }

  // Insert a lesson as service role with creator_id = A (bypasses RLS via service role)
  let inserted = null;
  const baseAttempt = { id: lessonId, creator_id: idA, title: `Smoke ${ts}`, subject: 'Mathematics', stage: 'Stage 1', level: 1, language: 'en', blueprint: [], status: 'new' };
  for (const attempt of [
    baseAttempt,
    { creator_id: idA, title: `Smoke ${ts}`, subject: 'Mathematics' },
  ]) {
    const { data, error } = await admin.from('ai_lessons').insert(attempt).select().single();
    console.log('insert attempt', JSON.stringify(attempt).slice(0,250), error?.message || 'ok', data?.id);
    if (!error && data) { inserted = data; break; }
  }
  if (!inserted) {
    console.log('could not insert lesson, trying via API /api/lessons as A');
    // try via HTTP API
    const res = await fetch('http://localhost:3000/api/lessons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sA.session.access_token}`, 'Cookie': `sb-access-token=${sA.session.access_token}` },
      body: JSON.stringify({ title: `Smoke HTTP ${ts}`, subject: 'math', educationLevel: 'university' })
    });
    console.log('POST /api/lessons status', res.status, await res.text().then(t=>t.slice(0,500)));
  }

  // Now test RLS: B tries to SELECT A's lesson
  const { data: bRead, error: bErr } = await clientB.from('ai_lessons').select('*').eq('id', lessonId).maybeSingle();
  console.log('B SELECT A lesson id', lessonId, 'data', bRead, 'error', bErr?.message || bErr?.code || 'none', 'expected: null (RLS deny)');

  const { data: bRead2, error: bErr2 } = await clientB.from('ai_lessons').select('*').eq('creator_id', idA);
  console.log('B SELECT where creator_id=A count', bRead2?.length, 'error', bErr2?.message || 'none');

  const { data: aRead, error: aErr } = await clientA.from('ai_lessons').select('*').eq('id', lessonId).maybeSingle();
  console.log('A SELECT own lesson', aRead?.id || 'none', 'error', aErr?.message || 'none', 'expected: found');

  // Also test lesson parts if inserted
  if (inserted) {
    const partId = crypto.randomUUID();
    const { data: pIns, error: pErr } = await admin.from('ai_lesson_parts').insert({ id: partId, lesson_id: inserted.id, part_number: 1, title: 'Part 1', summary: 'test', content: { blocks: [] }, status: 'ready' }).select().single();
    console.log('insert part', pErr?.message || 'ok', pIns?.id);
    const { data: bPart, error: bpErr } = await clientB.from('ai_lesson_parts').select('*').eq('lesson_id', inserted.id).maybeSingle();
    console.log('B SELECT part of A lesson', bPart, bpErr?.message || 'none', 'expected: null');
    const { data: aPart, error: apErr } = await clientA.from('ai_lesson_parts').select('*').eq('lesson_id', inserted.id).maybeSingle();
    console.log('A SELECT own part', aPart?.id || 'none', apErr?.message || 'none');
    // also test direct PostgREST for parts
    const rPart = await fetch(`${url}/rest/v1/ai_lesson_parts?lesson_id=eq.${inserted.id}&select=*`, { headers: { 'apikey': anon, 'Authorization': `Bearer ${sB.session.access_token}` } });
    console.log('Direct PostgREST B parts fetch', rPart.status, (await rPart.text()).slice(0,400));
  }

  // Direct PostgREST via fetch with B token (raw)
  const postgrestUrl = `${url}/rest/v1/ai_lessons?id=eq.${lessonId}&select=*`;
  const r = await fetch(postgrestUrl, { headers: { 'apikey': anon, 'Authorization': `Bearer ${sB.session.access_token}` } });
  console.log('Direct PostgREST B fetch status', r.status, 'body', (await r.text()).slice(0,500));

  // Cleanup
  await admin.from('ai_lesson_parts').delete().eq('lesson_id', lessonId);
  await admin.from('ai_lessons').delete().eq('id', lessonId);
  await admin.auth.admin.deleteUser(idA);
  await admin.auth.admin.deleteUser(idB);
  console.log('cleanup done');

  const passed = !bRead && !bRead2?.length && !!aRead;
  console.log(passed ? 'RLS PASS' : 'RLS FAIL');
}

main().catch(e=>{ console.error(e); process.exit(1); });
