// ─── Shared OpenRouter API-key probe (server-side only) ─────────────────────
// Single implementation used by /api/ai/test-key (staff) and /api/ai/connect
// (students). The upstream response is NEVER echoed to the client: only a
// boolean is returned and any failure detail is logged server-side.

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const MODEL = 'google/gemma-4-26b-a4b-it:free';

/**
 * Primary probe call — a tiny completion. The probe is only a key-validity
 * check, so the request stays small and fast. OpenRouter validates the key
 * against the requested model and answers in a second or two.
 */
const PROBE_BODY_FAST = {
  model: MODEL,
  messages: [{ role: 'user', content: 'Respond with OK' }],
  max_tokens: 8,
  temperature: 0.1,
};

/**
 * Fallback probe call — slightly larger budget in case the fast call is
 * rejected by the free tier's limits.
 */
const PROBE_BODY_FALLBACK = {
  model: MODEL,
  messages: [{ role: 'user', content: 'Respond with OK' }],
  max_tokens: 64,
  temperature: 0.1,
};

// OpenRouter can take a while under load; a key check must not fail just
// because the model was slow to answer.
const PROBE_TIMEOUT_MS = 60_000;

export interface ProbeResult {
  ok: boolean;
  status: number;
}

async function probeOnce(apiKey: string, body: unknown): Promise<{ ok: boolean; status: number }> {
  try {
    const res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://r1-university.app',
        'X-Title': 'R1 University',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });

    if (res.ok) return { ok: true, status: res.status };

    // Never surface the body upstream — log it server-side only.
    const respBody = (await res.text().catch(() => '')).slice(0, 300);
    console.error(`[ai-probe] OpenRouter probe failed (${res.status}): ${respBody}`);
    return { ok: false, status: res.status };
  } catch (err: unknown) {
    console.error('[ai-probe] OpenRouter probe network error:', err instanceof Error ? err.message : String(err));
    return { ok: false, status: 0 };
  }
}

/**
 * Verifies an OpenRouter key (sk-or-v1-...) against the R1 flagship model.
 * Returns only { ok, status } — never the upstream body. A network error or
 * timeout is treated as a failed probe. Tries the small completion first,
 * then a slightly larger fallback.
 */
export async function probeOpenRouterKey(apiKey: string): Promise<ProbeResult> {
  const first = await probeOnce(apiKey, PROBE_BODY_FAST);
  if (first.ok) return { ok: true, status: first.status };

  // Auth errors (401/403) won't be fixed by a different payload — fail fast.
  if (first.status === 401 || first.status === 403) {
    return { ok: false, status: first.status };
  }

  const second = await probeOnce(apiKey, PROBE_BODY_FALLBACK);
  return { ok: second.ok, status: second.status };
}