// ─── Chat AI: fallback on an unavailable model ──────────────────────────────
// Regression: HTTP 404 (invalid_model) was treated as terminal in the chat
// route, so selecting a model id the provider no longer serves failed the whole
// turn instead of degrading to the configured fallback. The provider errors
// layer already classifies invalid_model as fallback-eligible, and llm.ts
// already fell through on 404 — the chat route was the odd one out.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { classifyHttpStatus, isFallbackEligible } from '@/lib/ai/providers/errors';

const route = readFileSync(
  join(__dirname, 'route.ts'),
  'utf8',
);

describe('AI chat fallback policy', () => {
  it('continues to the next model on transient statuses', () => {
    expect(route).toMatch(/\[500, 502, 503, 504, 429, 404\]\.includes\(geminiRes\.status\)/);
  });

  it('no longer treats 404 as a terminal, non-fallback status', () => {
    expect(route).not.toMatch(/treat 404 as terminal/);
    expect(route).not.toMatch(/permanent errors \(400,401,403,404\)/i);
  });

  it('still surfaces an error once every candidate model has failed', () => {
    expect(route).toMatch(/All Gemini models are currently unavailable/);
  });
});

describe('provider status classification', () => {
  it('maps a 404 to invalid_model and keeps it fallback-eligible', () => {
    const err = classifyHttpStatus(404, 'models/gemini-x is not found');
    expect(err.category).toBe('invalid_model');
    expect(isFallbackEligible(err.category)).toBe(true);
  });

  it('maps a 503 to provider_unavailable, NOT invalid_model', () => {
    // The reported `gemini-3.7-flash` 503 is provider-side/transient and must
    // never be reported as a bad model id.
    const err = classifyHttpStatus(503, 'Service Unavailable');
    expect(err.category).toBe('provider_unavailable');
    expect(err.category).not.toBe('invalid_model');
    expect(isFallbackEligible(err.category)).toBe(true);
  });

  it('keeps authentication failures terminal', () => {
    expect(isFallbackEligible(classifyHttpStatus(401, 'API_KEY_INVALID').category)).toBe(false);
    expect(isFallbackEligible(classifyHttpStatus(400, '').category)).toBe(false);
  });
});
