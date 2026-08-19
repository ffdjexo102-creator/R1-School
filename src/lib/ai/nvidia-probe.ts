// ─── Shared NVIDIA API-key probe (server-side only) ────────────────────────
// Single implementation used by /api/ai/test-key (staff) and /api/ai/connect
// (students). The upstream response is NEVER echoed to the client: only a
// boolean is returned and any failure detail is logged server-side.

const NVIDIA_NIM_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

/**
 * Fixed, minimal probe call — small budget so it is cheap to run.
 *
 * The model is a REASONING model: thinking is enabled by default with a
 * 16384-token reasoning budget, and reasoning shares the max_tokens budget.
 * Sending a tiny max_tokens without a reasoning_budget is rejected by NVIDIA
 * (400), so the probe explicitly caps the reasoning budget and leaves enough
 * max_tokens for both thinking and the tiny answer.
 */
const PROBE_BODY = {
  model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  messages: [{ role: 'user', content: 'Respond with OK' }],
  max_tokens: 256,
  reasoning_budget: 128,
  temperature: 0.1,
};

export interface ProbeResult {
  ok: boolean;
  status: number;
}

/**
 * Verifies a key against NVIDIA NIM. Returns only { ok, status } — never the
 * upstream body. A network error or timeout is treated as a failed probe.
 */
export async function probeNvidiaKey(apiKey: string): Promise<ProbeResult> {
  try {
    const res = await fetch(NVIDIA_NIM_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(PROBE_BODY),
      signal: AbortSignal.timeout(15000),
    });

    if (res.ok) return { ok: true, status: res.status };

    // Never surface the body upstream — log it server-side only.
    const body = (await res.text().catch(() => '')).slice(0, 300);
    console.error(`[ai-probe] NVIDIA probe failed (${res.status}): ${body}`);
    return { ok: false, status: res.status };
  } catch (err: unknown) {
    console.error('[ai-probe] NVIDIA probe network error:', err instanceof Error ? err.message : String(err));
    return { ok: false, status: 0 };
  }
}