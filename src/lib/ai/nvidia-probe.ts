// ─── Shared NVIDIA API-key probe (server-side only) ────────────────────────
// Single implementation used by /api/ai/test-key (staff) and /api/ai/connect
// (students). The upstream response is NEVER echoed to the client: only a
// boolean is returned and any failure detail is logged server-side.

const NVIDIA_NIM_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const MODEL = 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';

/**
 * Primary probe call — reasoning ON, budgeted. The model thinks by default
 * with a 16384-token reasoning budget that SHARES the max_tokens budget, so
 * a tiny max_tokens without a reasoning_budget is rejected by NVIDIA (400).
 * Here the reasoning trace is capped cheaply and max_tokens leaves room for
 * the tiny answer.
 */
const PROBE_BODY_REASONING = {
  model: MODEL,
  messages: [{ role: 'user', content: 'Respond with OK' }],
  max_tokens: 256,
  reasoning_budget: 128,
  temperature: 0.1,
};

/**
 * Fallback probe call — thinking fully disabled (documented for this model
 * via chat_template_kwargs.enable_thinking). Some hosted deployments reject
 * reasoning-budget combinations, so this is the compatibility path.
 */
const PROBE_BODY_NO_THINK = {
  model: MODEL,
  messages: [{ role: 'user', content: 'Respond with OK' }],
  max_tokens: 64,
  chat_template_kwargs: { enable_thinking: false },
  temperature: 0.1,
};

export interface ProbeResult {
  ok: boolean;
  status: number;
}

async function probeOnce(apiKey: string, body: unknown): Promise<{ ok: boolean; status: number }> {
  try {
    const res = await fetch(NVIDIA_NIM_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });

    if (res.ok) return { ok: true, status: res.status };

    // Never surface the body upstream — log it server-side only.
    const respBody = (await res.text().catch(() => '')).slice(0, 300);
    console.error(`[ai-probe] NVIDIA probe failed (${res.status}): ${respBody}`);
    return { ok: false, status: res.status };
  } catch (err: unknown) {
    console.error('[ai-probe] NVIDIA probe network error:', err instanceof Error ? err.message : String(err));
    return { ok: false, status: 0 };
  }
}

/**
 * Verifies a key against NVIDIA NIM. Returns only { ok, status } — never the
 * upstream body. A network error or timeout is treated as a failed probe.
 * Tries the budgeted reasoning call first, then a thinking-disabled fallback
 * for deployments that reject the reasoning combination.
 */
export async function probeNvidiaKey(apiKey: string): Promise<ProbeResult> {
  const first = await probeOnce(apiKey, PROBE_BODY_REASONING);
  if (first.ok || (first.status !== 400 && first.status !== 422)) {
    return { ok: first.ok, status: first.status };
  }
  // 400/422 payload rejection → retry with thinking disabled.
  const second = await probeOnce(apiKey, PROBE_BODY_NO_THINK);
  return { ok: second.ok, status: second.status };
}