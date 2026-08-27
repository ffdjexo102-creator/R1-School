// Shared Gemini key probe (server-side only) — single implementation used by
// /api/ai/connect and /api/ai/test-key. Upstream detail never reaches client.
import { probeGeminiKey } from '@/lib/ai/gemini';

export interface ProbeResult {
  ok: boolean;
  status: number;
}

export async function probeGeminiKeyWithFallback(apiKey: string): Promise<ProbeResult> {
  const first = await probeGeminiKey(apiKey);
  if (first.ok) return first;
  if (first.status === 401 || first.status === 403) return first;
  // No second model fallback needed for key check; one attempt is enough.
  return first;
}


