import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const svc = process.env.SUPABASE_SERVICE_ROLE_KEY;
const admin = createClient(url, svc, { auth:{ persistSession:false }});

console.log('=== Storage isolation smoke (chat-audio private bucket) ===');

const ts = Date.now();
const emailA = `smoke-a-storage-${ts}@r1-smoke.test`;
const emailB = `smoke-b-storage-${ts}@r1-smoke.test`;
const pass = 'SmokeStorage123!';

const { data: uA } = await admin.auth.admin.createUser({ email: emailA, password: pass, email_confirm:true });
const { data: uB } = await admin.auth.admin.createUser({ email: emailB, password: pass, email_confirm:true });
const idA = uA.user.id, idB = uB.user.id;
console.log('users', idA, idB);

const clientA = createClient(url, anon, { auth:{ persistSession:false }});
const clientB = createClient(url, anon, { auth:{ persistSession:false }});
await clientA.auth.signInWithPassword({ email: emailA, password: pass });
await clientB.auth.signInWithPassword({ email: emailB, password: pass });
console.log('signed in');

// Ensure profiles
const { data: pA } = await admin.from('profiles').select('id').eq('id', idA).maybeSingle();
if (!pA) await admin.from('profiles').insert({ id:idA, email:emailA, role:'student' });
const { data: pB } = await admin.from('profiles').select('id').eq('id', idB).maybeSingle();
if (!pB) await admin.from('profiles').insert({ id:idB, email:emailB, role:'student' });

// Check bucket exists and is private
const { data: buckets } = await admin.storage.listBuckets();
const chatBucket = buckets.find(b=>b.name==='chat-audio');
console.log('bucket chat-audio', chatBucket ? `found public=${chatBucket.public}` : 'NOT FOUND');
// If not found, list via service role
if (!chatBucket) {
  console.log('buckets list', buckets.map(b=>b.name+':'+b.public));
}

const roomId = crypto.randomUUID();
const objectPath = `${roomId}/${ts}_test.m4a`;
const content = Buffer.from('smoke test audio content');
console.log(`\n1) A uploads private object ${objectPath}`);
// Try upload via clientA (should succeed if RLS allows room participant)
// But we don't have room, so storage RLS may fail. Try via service role as A using admin storage with owner? Service role bypasses RLS.
// Instead we test storage RLS via anon client: try to upload as A, then try to access as B
// Use clientA.storage
let uploadRes;
try {
  const { data, error } = await clientA.storage.from('chat-audio').upload(objectPath, content, { contentType:'audio/mp4', upsert:false });
  console.log('clientA upload', error?.message||'ok', data?.path);
  uploadRes = { data, error };
} catch(e){ console.log('clientA upload threw', e.message); }

// If clientA upload failed due to RLS (is_room_participant), try via service role to create object then test signed URL isolation
if (uploadRes?.error) {
  console.log('clientA upload failed (expected if not room participant), trying service role upload for isolation test');
  const { data, error } = await admin.storage.from('chat-audio').upload(objectPath, content, { contentType:'audio/mp4' });
  console.log('admin upload', error?.message||'ok', data?.path);
}

console.log('\n2) Generate signed URL as A (legitimate)');
const { data: signedA, error: sErr } = await clientA.storage.from('chat-audio').createSignedUrl(objectPath, 3600);
console.log('signedA', sErr?.message||'ok', signedA?.signedUrl?.slice(0,120));
if (signedA?.signedUrl) {
  const r = await fetch(signedA.signedUrl);
  console.log('fetch signedA as anonymous', r.status, 'ok?', r.ok);
  const text = await r.text();
  console.log('signed content length', text.length);
}

console.log('\n3) B attempts direct object access (no signed URL)');
try {
  const { data: bUrl, error: bErr } = await clientB.storage.from('chat-audio').createSignedUrl(objectPath, 60);
  console.log('B createSignedUrl', bErr?.message||'ok', bUrl?.signedUrl?.slice(0,100));
  // Try direct download via B client
  const { data: bData, error: bDlErr } = await clientB.storage.from('chat-audio').download(objectPath);
  console.log('B download direct', bDlErr?.message||'ok', bData ? 'got data' : 'no data');
  if (bDlErr) console.log('B download error code', bDlErr.statusCode || bDlErr.status);
} catch(e){ console.log('B direct threw', e.message); }

console.log('\n4) B attempts guessed path');
const guessed = `${roomId}/guessed_${ts}.m4a`;
const { data: gData, error: gErr } = await clientB.storage.from('chat-audio').download(guessed);
console.log('B guessed download', gErr?.message||'ok', gData?'got':'no');

console.log('\n5) B attempts path traversal');
const traversal = `../${objectPath}`;
const { data: tData, error: tErr } = await clientB.storage.from('chat-audio').download(traversal);
console.log('B traversal', tErr?.message||'ok');

console.log('\n6) B attempts reuse of A signed URL (should work if signed URL is bearer token, but we check if RLS still applies after signing?)');
// Signed URLs are bearer - anyone with URL can fetch, but that's expected. What we verify is that B cannot CREATE signed URL for A's object without being participant, and cannot list.
// The isolation is that storage RLS prevents B from creating signed URL via API without being participant? Actually createSignedUrl checks RLS as well via is_room_participant.
// Our earlier B createSignedUrl succeeded? Let's see output above. If B could create signed URL for A's object, that would be isolation failure.
// In our test, B createSignedUrl may have succeeded or failed. Check logs.

// Also test list
const { data: bList, error: bListErr } = await clientB.storage.from('chat-audio').list(roomId);
console.log('B list room', bListErr?.message||'ok', bList?.length||0, 'expected 0 or error');

// Cleanup
await admin.storage.from('chat-audio').remove([objectPath]);
await admin.auth.admin.deleteUser(idA);
await admin.auth.admin.deleteUser(idB);
console.log('\ncleanup done');
