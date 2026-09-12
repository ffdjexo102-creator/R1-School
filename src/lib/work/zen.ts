// ─── Work Mode Zen gate — server-only ───────────────────────────────────────
// Work Mode is completely unavailable without the user's own OpenCode API
// key (Zen). Presence is checked per request against the server-side store
// (user_faat_keys via SECURITY DEFINER RPC) — never client flags, React
// state, URLs, or cookies. The key itself is validated when the user saves
// it (connect route probes Zen); engine 401s encountered later are mapped
// back to zen_key_required so an expired/revoked key re-locks Work.

import { NextResponse } from 'next/server';
import { hasMyFaatKey } from '@/lib/faat/key-store';

export const ZEN_KEY_REQUIRED = {
  error: 'Work Mode requires your OpenCode API key. Connect it to continue.',
  code: 'zen_key_required',
} as const;

/**
 * Enforce the Zen requirement. Returns null when allowed, otherwise the
 * 401 response to return directly.
 */
export async function requireZen(): Promise<NextResponse | null> {
  let connected = false;
  try {
    connected = await hasMyFaatKey();
  } catch {
    connected = false;
  }
  if (connected) return null;
  return NextResponse.json(
    { error: ZEN_KEY_REQUIRED.error, code: ZEN_KEY_REQUIRED.code },
    { status: 401 }
  );
}
