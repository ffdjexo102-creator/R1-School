// Shared Gemini key probe (server-side only) — single implementation used by
// /api/ai/connect and /api/ai/test-key. Upstream detail never reaches client.
import { probeGeminiKey } from '@/lib/ai/gemini';

export interface ProbeResult {
  ok: boolean;
  status: number;
  reason?: 'invalid_key' | 'rate_limited' | 'not_found' | 'transient' | 'unknown';
}

export async function probeGeminiKeyWithFallback(apiKey: string): Promise<ProbeResult> {
  const first = await probeGeminiKey(apiKey);
  // Key-only list-models probe is definitive — no model fallback needed.
  return first;
}


