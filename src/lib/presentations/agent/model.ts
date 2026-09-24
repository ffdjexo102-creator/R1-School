// ─── R1 Presentation Agent: model call (M3) ────────────────────────────────
// The ONLY broker touchpoint: existing resolveAiKey() precedence + existing
// generateJson() transport (same Gemini path as lessons/chat). No new keys,
// providers, SDKs, or billing. The transport is injectable for tests.

import { generateJson } from '@/lib/lessons/llm';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import type { AgentResponse } from './ops-schema';
import { parseAgentResponse } from './ops-schema';

export type ModelTransport = <T>(options: {
  systemPrompt: string;
  userPrompt: string;
  apiKey: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}) => Promise<T>;

export interface AgentModelResult {
  response: AgentResponse;
  model: string;
}

/**
 * Run one agent turn. Throws AgentError with a user-safe message on any
 * failure (no key, safety block, bad JSON, transport outage).
 */
export class AgentError extends Error {
  code: 'no_key' | 'safety' | 'bad_response' | 'transport';
  constructor(code: AgentError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

const VALID_OPS = [
  'create_slide', 'duplicate_slide', 'delete_slide', 'reorder_slide', 'rename_slide',
  'set_slide_background', 'set_slide_notes', 'toggle_slide_hidden', 'set_slide_transition',
  'add_element', 'duplicate_element', 'remove_element', 'move_element', 'resize_element',
  'rotate_element', 'update_text', 'update_run', 'update_appearance', 'set_layer',
  'set_lock', 'set_hidden', 'update_slot', 'set_crop', 'group', 'ungroup', 'align',
  'distribute', 'stack', 'update_data', 'apply_theme', 'update_title',
  'set_animation',
].join(', ');

export async function runAgentTurn(
  systemPrompt: string,
  userPrompt: string,
  transport: ModelTransport = generateJson,
  fieldGuide?: string,
  maxTokens = 6000,
): Promise<AgentModelResult> {
  const apiKey = await resolveAiKey();
  if (!apiKey) {
    throw new AgentError('no_key', 'No AI key configured. Connect your Gemini key in AI settings first.');
  }
  const call = (prompt: string, budget: number) =>
    transport<unknown>({
      systemPrompt,
      userPrompt: prompt,
      apiKey,
      temperature: 0.3,
      maxTokens: budget,
      timeoutMs: 120000,
    });
  let raw: unknown;
  try {
    raw = await call(userPrompt, maxTokens);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/safety/i.test(msg)) throw new AgentError('safety', 'The request was blocked by safety filters. Try rephrasing.');
    throw new AgentError('transport', `AI request failed: ${msg.slice(0, 200)}`);
  }
  try {
    return { response: parseAgentResponse(raw), model: 'gemini' };
  } catch (firstErr) {
    // One correction retry: show the model its schema violation plus the
    // exact op vocabulary, then re-validate strictly. Never loosens validation.
    const detail = firstErr instanceof Error ? firstErr.message : String(firstErr);
    let corrected: unknown;
    try {
      corrected = await call(
        `${userPrompt}\n\nYOUR PREVIOUS REPLY WAS REJECTED. Fix ONLY what is described below and reply with the full corrected JSON envelope, nothing else.\nRejection: ${detail.slice(0, 800)}\nValid op names (exact, snake_case): ${VALID_OPS}\nReminder: every operation needs an exact "op" from that list; add_element needs a registry "kind"; never emit HTML, URLs, or invented names.${fieldGuide ? `\n${fieldGuide}` : ''}`,
        maxTokens,
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new AgentError('transport', `AI request failed: ${msg.slice(0, 200)}`);
    }
    try {
      return { response: parseAgentResponse(corrected), model: 'gemini' };
    } catch (e) {
      throw new AgentError('bad_response', e instanceof Error ? e.message : 'The AI returned an unusable plan. Try again.');
    }
  }
}
