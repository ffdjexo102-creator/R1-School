// Verification for the R1 University voice-message bug:
//   [chat:audio] upload/send failed Error: Invalid room id
//
// Root cause: the room-id validator in src/lib/supabase/social.ts used a
// malformed 4-group UUID pattern (8-4-4-12) that rejected EVERY valid room
// UUID (8-4-4-4-12), so `uploadChatAudio` always threw before uploading.
//
// This script extracts the LIVE regex from social.ts and asserts:
//   1. the production room id from the bug report is accepted,
//   2. validation is still strict (local ids / null / garbage rejected),
//   3. the full-setup.sql RPC column bug is gone.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

let failures = 0;
function check(name, actual, expected) {
  const ok = actual === expected;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} (got ${actual}, want ${expected})`);
  if (!ok) failures++;
}

// Extract the live isChatRoomId pattern straight from the shipped source.
const social = fs.readFileSync(path.join(root, 'src', 'lib', 'supabase', 'social.ts'), 'utf8');
const m = social.match(/\/\^\[0-9a-f\][^\n]*?\$\\?\/i/);
if (!m) { console.error('FAIL  could not locate UUID regex in social.ts'); process.exit(1); }
console.log(`live pattern in social.ts: ${m[0]}`);
// eslint-disable-next-line no-eval
const uuidRe = eval(m[0]);
const isChatRoomId = (v) => typeof v === 'string' && uuidRe.test(v);

// 1. The exact id from the production console log must validate.
check(
  'production room id 7375114b-633e-4c91-a95c-6f52bb8782a9 accepted',
  isChatRoomId('7375114b-633e-4c91-a95c-6f52bb8782a9'),
  true,
);
check('arbitrary valid UUID accepted', isChatRoomId('123e4567-e89b-12d3-a456-426614174000'), true);

// 2. Validation stays strict — NOT weakened.
check('local room_dm_* id rejected', isChatRoomId(`room_dm_${Date.now()}`), false);
check('local room_group_* id rejected', isChatRoomId('room_group_1720000000000'), false);
check('null rejected', isChatRoomId(null), false);
check('undefined rejected', isChatRoomId(undefined), false);
check('empty string rejected', isChatRoomId(''), false);
check('truncated UUID (old 8-4-4-12 shape) rejected', isChatRoomId('7375114b-633e-4c91-6f52bb8782a9'), false);
check('path traversal rejected', isChatRoomId('../secret'), false);
check('non-string object rejected', isChatRoomId({}), false);

// 3. RPC contract: setup script must reference the real pk column.
const setup = fs.readFileSync(path.join(root, 'supabase', 'setup', 'full-setup.sql'), 'utf8');
check(
  'full-setup.sql no longer selects non-existent chat_rooms.room_id',
  !/SELECT room_id FROM public\.chat_rooms/.test(setup),
  true,
);

if (failures > 0) { console.error(`\n${failures} check(s) FAILED`); process.exit(1); }
console.log('\nAll voice-message fix checks passed.');
