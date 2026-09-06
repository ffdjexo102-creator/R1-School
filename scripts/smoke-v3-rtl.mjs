console.log('=== RTL + Math live verification (HTTP HTML checks) ===');

const base = 'http://localhost:3000';
async function fetchHtml(path){
  const r = await fetch(base+path, { headers:{ 'Accept':'text/html' } });
  const html = await r.text();
  return { status:r.status, html, headers:r.headers, len: html.length };
}

// 1. Check welcome page contains RTL handling and math via katex
console.log('\n1) Fetch / (homepage) check viewport and responsive classes');
let h = await fetchHtml('/');
console.log('status', h.status, 'len', h.len, 'has viewport?', h.html.includes('viewport'));
console.log('has katex CSS?', h.html.includes('katex'));
console.log('has Tailwind responsive?', h.html.includes('sm:') || h.html.includes('md:') || h.html.includes('lg:'));

// 2. Check welcome page structure for RTL dir
console.log('\n2) Fetch /welcome (should redirect to login for anon, but check HTML)');
h = await fetchHtml('/welcome');
console.log('status', h.status, 'len', h.len);
console.log('contains welcome?', h.html.toLowerCase().includes('welcome'));
console.log('contains dir rtl?', h.html.includes('dir="rtl"') || h.html.includes('dir=\\"rtl\\"'));

// 3. Check Tower page HTML for exercise types and katex/mathematics
console.log('\n3) Fetch /tower');
h = await fetchHtml('/tower');
console.log('status', h.status, 'len', h.len);
console.log('contains tower?', h.html.toLowerCase().includes('tower'));
console.log('contains katex?', h.html.includes('katex'));
console.log('contains ordering/matching?', h.html.includes('ordering') || h.html.includes('matching'));

// 4. Directly check welcome generate payload structure via code review: ordering/matching schemas exist
console.log('\n4) Check ordering/matching/tower exercise rendering via static file inspection');
import fs from 'fs';
const ordering = fs.readFileSync('src/components/exercises/OrderingExercise.tsx','utf8').slice(0,1200);
console.log('OrderingExercise contains dir?', ordering.includes('dir') || ordering.includes('rtl'));
console.log('OrderingExercise snippet', ordering.slice(0,500).replace(/\n/g,' '));
const matching = fs.readFileSync('src/components/exercises/MatchingExercise.tsx','utf8').slice(0,1200);
console.log('MatchingExercise snippet', matching.slice(0,500).replace(/\n/g,' '));
const lessonMd = fs.readFileSync('src/components/lessons/LessonMarkdown.tsx','utf8').slice(0,1500);
console.log('LessonMarkdown has katex?', lessonMd.includes('katex') || lessonMd.includes('remarkMath'));
console.log('LessonMarkdown has dir?', lessonMd.includes('dir='));
const exercisePanel = fs.readFileSync('src/components/tower/ExercisePanel.tsx','utf8').slice(0,1500);
console.log('ExercisePanel has katex?', exercisePanel.includes('katex') || exercisePanel.includes('remarkMath'));
console.log('ExercisePanel snippet', exercisePanel.slice(0,600).replace(/\n/g,' '));

// 5. Check Arabic content via generating a fallback question with Arabic specialization? Use welcome generate fallback via unauth? Instead check education lib for Arabic.
// Check globals.css for .katex dir ltr
console.log('\n5) Check globals.css for math RTL isolation');
const globals = fs.readFileSync('src/styles/globals.css','utf8');
console.log('globals contains .katex dir:ltr?', globals.includes('.katex') && globals.includes('dir:ltr'));
console.log('globals snippet', globals.slice(globals.indexOf('.katex')-50, globals.indexOf('.katex')+300).replace(/\n/g,' '));

// 6. Check that Ordering/Matching validators exist and use jsonb ordering
console.log('\n6) Check tower grading');
const grading = fs.readFileSync('src/lib/tower/grading.ts','utf8');
console.log('grading has isOrderingCorrect', grading.includes('isOrderingCorrect'));
console.log('grading has isMatchingCorrect', grading.includes('isMatchingCorrect'));

// 7. Fetch actual tower exercise via API as admin? Create user and try
console.log('\n7) Try to fetch tower exercise via API as student (should be 403 Beta)');
import { createClient } from '@supabase/supabase-js';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const svc = process.env.SUPABASE_SERVICE_ROLE_KEY;
const adminClient = createClient(url, svc, { auth:{ persistSession:false }});
const ts = Date.now();
const email = `smoke-rtl-${ts}@r1-smoke.test`;
const pass='SmokeRtl123!';
const { data: u } = await adminClient.auth.admin.createUser({ email, password: pass, email_confirm:true });
const client = createClient(url, anon, { auth:{ persistSession:false }});
await client.auth.signInWithPassword({ email, password: pass });
await adminClient.from('profiles').upsert({ id: u.user.id, email, role:'student' });
const session = (await client.auth.getSession()).data.session;
console.log('created student', u.user.id);
 // Try to hit tower exercise API
const r = await fetch(base+'/api/tower/exercise', { method:'POST', headers:{ 'Content-Type':'application/json', 'Cookie': `sb-pdioqpxvgiotuhkvbchj-auth-token=${encodeURIComponent(JSON.stringify(session))}` }, body: JSON.stringify({ slug:'test' }) });
console.log('POST /api/tower/exercise as student status', r.status, 'body', (await r.text()).slice(0,400));
await adminClient.auth.admin.deleteUser(u.user.id);
console.log('rtl done');
