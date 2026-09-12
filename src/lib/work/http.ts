import { NextResponse } from 'next/server';
import type { ToolOutcome } from '@/lib/work/tools';

/**
 * Map a tool outcome to the correct HTTP status. Storage signals keep
 * their meaning end-to-end (quota → 413, unavailable → 503); everything
 * else falls back to the caller's content-based default.
 */
export function toolErrorResponse(
  outcome: { ok: false; error?: string; code?: string } | ToolOutcome,
  fallbackStatus: number,
  fallbackCode: string
): NextResponse {
  const code = ('code' in outcome && outcome.code) || fallbackCode;
  if (code === 'storage_quota_exceeded') {
    return NextResponse.json({ error: outcome.error, code }, { status: 413 });
  }
  if (code === 'storage_unavailable') {
    return NextResponse.json({ error: outcome.error, code }, { status: 503 });
  }
  return NextResponse.json({ error: outcome.error, code }, { status: fallbackStatus });
}
