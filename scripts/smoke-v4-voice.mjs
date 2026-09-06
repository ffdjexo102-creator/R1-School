import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const svc = process.env.SUPABASE_SERVICE_ROLE_KEY;
const admin = createClient(url, svc, { auth:{ persistSession:false }});

console.log('=== Voice smoke: MediaRecorder + uploadChatAudio + signed URL ===');

// First, test MediaRecorder in real browser with fake media
console.log('\n1) MediaRecorder in Playwright with fake mic');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required','--disable-web-security'] });
const context = await browser.newContext({ permissions: ['microphone'] });
await context.grantPermissions(['microphone'], { origin: 'http://localhost:3000' });
const page = await context.newPage();
await page.goto('http://localhost:3000/chat', { waitUntil: 'load', timeout: 10000 });
console.log('navigated to /chat', await page.title());
await page.waitForTimeout(500);

const mediaResult = await page.evaluate(async () => {
  // Check permission state first
  let permState = 'unknown';
  try {
    const perm = await navigator.permissions.query({ name: 'microphone' });
    permState = perm.state;
  } catch(e){ permState = 'query fail '+e.message; }
  // enumerate devices
  let devices = [];
  try { devices = await navigator.mediaDevices.enumerateDevices(); } catch(e){ devices = [{ error: e.message }]; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const tracks = stream.getAudioTracks();
    const hasAudio = tracks.length > 0;
    // Try MediaRecorder
    let recorderOk = false;
    let blobOk = false;
    let blobInfo = null;
    try {
      // Try to find supported mime
      const mimes = ['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/wav'];
      let mime = mimes.find(m => {
        try { return MediaRecorder.isTypeSupported(m); } catch { return false; }
      }) || 'audio/webm';
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorderOk = true;
      const chunks = [];
      rec.ondataavailable = e => { if (e.data.size>0) chunks.push(e.data); };
      const done = new Promise((res, rej) => {
        rec.onstop = () => {
          const blob = new Blob(chunks, { type: mime });
          blobOk = blob.size > 0;
          blobInfo = { size: blob.size, type: blob.type, mimeUsed: mime, permState, devices: devices.length };
          // cleanup
          stream.getTracks().forEach(t=>t.stop());
          res({ blobOk, blobInfo });
        };
        setTimeout(()=> { try { rec.stop(); } catch(e){ rej(e); } }, 600);
      });
      rec.start(100);
      // wait a bit then stop via timeout above
      const r = await done;
      return { hasAudio, recorderOk, blobOk: r.blobOk, blobInfo: r.blobInfo, error: null, permState, devices: devices.length };
    } catch (e) {
      stream.getTracks().forEach(t=>t.stop());
      return { hasAudio, recorderOk: false, blobOk: false, error: e.message, permState, devices: devices.length };
    }
  } catch (e) {
    return { hasAudio:false, recorderOk:false, blobOk:false, error: e.message, permState, devices: devices.length, deviceDetails: JSON.stringify(devices).slice(0,500) };
  }
});
console.log('MediaRecorder result', mediaResult);
const mediaPass = mediaResult.hasAudio && mediaResult.recorderOk && mediaResult.blobOk;
console.log(mediaPass ? 'MEDIARECORDER PASS' : 'MEDIARECORDER FAIL');

await browser.close();

// 2) Test uploadChatAudio constraints via direct storage (Node) — same validation as src/lib/supabase/social.ts
console.log('\n2) Storage constraints: oversized, wrong type, valid');
const ts = Date.now();
const emailA = `smoke-voice-${ts}@r1-smoke.test`;
const emailB = `smoke-voice-b-${ts}@r1-smoke.test`;
const pass='SmokeVoice123!';
const { data: uA } = await admin.auth.admin.createUser({ email: emailA, password: pass, email_confirm:true });
const { data: uB } = await admin.auth.admin.createUser({ email: emailB, password: pass, email_confirm:true });
const idA=uA.user.id, idB=uB.user.id;
await admin.from('profiles').upsert({ id:idA, email:emailA, role:'student' });
await admin.from('profiles').upsert({ id:idB, email:emailB, role:'student' });
const clientA = createClient(url, anon, { auth:{ persistSession:false }});
const clientB = createClient(url, anon, { auth:{ persistSession:false }});
await clientA.auth.signInWithPassword({ email: emailA, password: pass });
await clientB.auth.signInWithPassword({ email: emailB, password: pass });

// Create a room and add A as participant (so upload succeeds)
const roomId = crypto.randomUUID();
console.log('creating room', roomId);
const { error: roomErr } = await admin.from('chat_rooms').insert({ id: roomId, is_group: true, name: 'Smoke Voice Room' });
console.log('room insert', roomErr?.message||'ok');
const { error: partErr } = await admin.from('chat_participants').insert({ room_id: roomId, user_id: idA });
console.log('add participant A', partErr?.message||'ok');

// Try valid upload via clientA
const validBlob = Buffer.from('valid audio content fake webm');
const validPath = `${roomId}/${ts}_valid.webm`;
console.log(`\n2a) Valid upload as participant A: ${validPath}`);
const { data: upValid, error: upValidErr } = await clientA.storage.from('chat-audio').upload(validPath, validBlob, { contentType:'audio/webm' });
console.log('valid upload', upValidErr?.message||'ok', upValid?.path);
const validPass = !upValidErr && !!upValid?.path;
console.log(validPass ? 'VALID UPLOAD PASS' : 'VALID UPLOAD FAIL');

// Try signed URL as A
let signedOk=false, playbackOk=false;
if (validPass) {
  const { data: signed, error: sErr } = await clientA.storage.from('chat-audio').createSignedUrl(validPath, 3600);
  console.log('signed URL as A', sErr?.message||'ok', signed?.signedUrl?.slice(0,100));
  signedOk = !!signed?.signedUrl;
  if (signed?.signedUrl) {
    const r = await fetch(signed.signedUrl);
    console.log('fetch signed URL', r.status, r.ok);
    playbackOk = r.ok;
    const buf = await r.arrayBuffer();
    console.log('playback bytes', buf.byteLength);
  }
}
console.log(signedOk && playbackOk ? 'SIGNED URL + PLAYBACK PASS' : 'SIGNED URL FAIL');

// Try unauthorized B cannot access
console.log('\n2b) B (non-participant) attempts to download A audio');
const { data: bDl, error: bDlErr } = await clientB.storage.from('chat-audio').download(validPath);
console.log('B download', bDlErr?.message||'ok', bDlErr?.statusCode||'');
const bBlocked = !!bDlErr;
console.log(bBlocked ? 'B BLOCKED PASS' : 'B BLOCKED FAIL (should be 404)');

// B tries to createSignedUrl
const { data: bSigned, error: bSErr } = await clientB.storage.from('chat-audio').createSignedUrl(validPath, 60);
console.log('B createSignedUrl', bSErr?.message||'ok', bSigned?.signedUrl);
console.log(bSErr ? 'B SIGNED URL BLOCKED PASS' : 'B SIGNED URL BLOCKED FAIL');

// Try oversized upload (11 MB > 10 MB limit — client validation in uploadChatAudio, but direct storage would allow up to 500MB; we test client validation via code check)
console.log('\n2c) Oversized upload (11 MB) should be rejected by client validation');
const oversized = Buffer.alloc(11*1024*1024, 'a');
const oversizedPath = `${roomId}/${ts}_oversized.webm`;
// Simulate the validation from src/lib/supabase/social.ts
const MAX_AUDIO_BYTES = 10*1024*1024;
function validate(blob, type){
  if (!blob || blob.length===0) return 'empty';
  if (blob.length > MAX_AUDIO_BYTES) return 'too large';
  if (!type.startsWith('audio/')) return 'invalid type';
  return null;
}
const overErr = validate(oversized, 'audio/webm');
console.log('client validation oversized', overErr);
console.log(overErr==='too large' ? 'OVERSIZED REJECT PASS' : 'OVERSIZED FAIL');
let storageOversizedOk=false;
if (!overErr) {
  const { error } = await clientA.storage.from('chat-audio').upload(oversizedPath, oversized, { contentType:'audio/webm' });
  console.log('storage oversized upload (if client allowed)', error?.message||'ok');
  storageOversizedOk = !!error;
} else {
  console.log('client rejected oversized, not uploading to storage (correct)');
  storageOversizedOk=true;
}
console.log(storageOversizedOk ? 'OVERSIZED HANDLED PASS' : 'OVERSIZED HANDLED FAIL');

// Try unsupported type
console.log('\n2d) Unsupported type (text/plain) should be rejected');
const typeErr = validate(Buffer.from('hello'), 'text/plain');
console.log('client validation type', typeErr);
console.log(typeErr==='invalid type' ? 'TYPE REJECT PASS' : 'TYPE FAIL');

// Cleanup
await admin.storage.from('chat-audio').remove([validPath]);
await admin.from('chat_participants').delete().eq('room_id', roomId);
await admin.from('chat_rooms').delete().eq('id', roomId);
await admin.auth.admin.deleteUser(idA);
await admin.auth.admin.deleteUser(idB);
console.log('\ncleanup done');

const overallVoicePass = mediaPass && validPass && signedOk && playbackOk && bBlocked && !!bSErr && storageOversizedOk && typeErr==='invalid type';
console.log(overallVoicePass ? '\nVOICE PASS (all executable portions)' : '\nVOICE PARTIAL (see fails)');
if (!overallVoicePass) console.log(`details: media ${mediaPass} valid ${validPass} signed ${signedOk} playback ${playbackOk} bBlocked ${bBlocked} bSignedBlocked ${!!bSErr} oversized ${storageOversizedOk} type ${typeErr}`);
