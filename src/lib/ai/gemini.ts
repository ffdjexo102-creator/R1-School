/**
 * R1 University — Canonical Gemini Provider
 *
 * Single source of truth for all AI calls. Every feature (Chat, Tutor,
 * Lessons, Studio) goes through this layer:
 *
 *   R1 Application → R1 AI abstraction → Gemini provider → Google Gemini API
 *
 * Secrets never leave the server: API keys are resolved server-side via
 * SUPABASE RPCs (user_ai_keys.gemini_api_key) or platform env vars.
 * The browser never calls generativelanguage.googleapis.com directly.
 */

import { formatDocumentText, resolveFileMimeType } from '@/lib/ai/documents';

export type PowerMode = 'low' | 'unstable' | 'medium' | 'stable' | 'high' | 'max';

export interface PowerPreset {
  id: PowerMode;
  label: string;
  hint: string;
}

export const POWER_PRESETS: PowerPreset[] = [
  { id: 'low', label: 'Low', hint: 'Calm, minimal presentation' },
  { id: 'unstable', label: 'Unstable', hint: 'Playful, casual presentation' },
  { id: 'medium', label: 'Medium', hint: 'Balanced presentation' },
  { id: 'stable', label: 'Stable', hint: 'Steady, reliable presentation' },
  { id: 'high', label: 'High', hint: 'Energetic presentation' },
  { id: 'max', label: 'Max', hint: 'Full presentation experience' },
];

/**
 * Fixed Gemini inference configuration.
 * All six power modes send the SAME request — modes are UI-only.
 */
export const GEMINI_INFERENCE_DEFAULTS = {
  temperature: 0.6,
  top_p: 0.95,
  max_tokens: 4096,
} as const;

export const LOCAL_STORAGE_KEY_POWER_MODE = 'r1_ai_power_mode';

// Centralized destination for creating a Gemini API key
export const GEMINI_API_KEYS_URL = 'https://aistudio.google.com/app/apikey';

export function getStoredPowerMode(): PowerMode {
  if (typeof window === 'undefined') return 'max';
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_KEY_POWER_MODE);
    return POWER_PRESETS.some((p) => p.id === stored) ? (stored as PowerMode) : 'max';
  } catch {
    return 'max';
  }
}

export function setStoredPowerMode(mode: PowerMode): void {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY_POWER_MODE, mode);
    } catch {
      /* ignore */
    }
  }
}

// ── Model configuration — centralized, env-overridable ──────────────────────

export interface GeminiModelInfo {
  id: string;
  name: string;
  provider: string;
  contextWindow: number;
  description: string;
  recommendedFor: string;
}

/**
 * Centralized Gemini model configuration — CURRENT official 3.x models ONLY.
 * No obsolete 1.5 / 2.0 / 2.5 IDs. Env overrides: GEMINI_MODEL / GEMINI_FALLBACK_MODEL.
 */
export function getGeminiModel(): string {
  if (typeof process !== 'undefined' && process.env.GEMINI_MODEL?.trim()) {
    return process.env.GEMINI_MODEL.trim();
  }
  return 'gemini-3.5-flash-lite';
}

export function getGeminiFallbackModel(): string {
  if (typeof process !== 'undefined' && process.env.GEMINI_FALLBACK_MODEL?.trim()) {
    return process.env.GEMINI_FALLBACK_MODEL.trim();
  }
  return 'gemini-3.1-flash-lite';
}

export const GEMINI_MODELS: GeminiModelInfo[] = [
  {
    id: 'gemini-3.5-flash-lite',
    name: 'R1 Gemini Flash Lite',
    provider: 'Google Gemini',
    contextWindow: 1048576,
    description: 'Primary low-cost model for normal chat, tutoring, summaries, document parsing, and PDF summarization.',
    recommendedFor: 'Normal chat, tutoring, document processing, PDF summarization, high-volume requests',
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'R1 Gemini 3.1 Flash Lite',
    provider: 'Google Gemini',
    contextWindow: 1048576,
    description: 'Fallback low-cost model when primary is unavailable.',
    recommendedFor: 'Fallback for transient failures',
  },
  {
    id: 'gemini-3.1-pro',
    name: 'R1 Gemini 3.1 Pro',
    provider: 'Google Gemini',
    contextWindow: 2097152,
    description: 'Stronger reasoning/coding fallback for complex agentic execution and multi-step coding.',
    recommendedFor: 'Complex coding, difficult reasoning, agentic tasks',
  },
  {
    id: 'gemini-3.7-flash',
    name: 'R1 Gemini 3.7 Flash',
    provider: 'Google Gemini',
    contextWindow: 1048576,
    description: 'Heavy / maximum-quality fallback for genuinely difficult tasks.',
    recommendedFor: 'Highest-quality reasoning, maximum quality when lower models fail',
  },
];

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const FALLBACK_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.1-pro',
  'gemini-3.7-flash',
];

// ── Chat types ──────────────────────────────────────────────────────────────

export const MAX_IMAGE_SIZE_BYTES = 20 * 1024 * 1024;
export const MAX_IMAGES_PER_MESSAGE = 4;

export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }
  | { type: 'pdf_url'; pdf_url: { url: string } }
  | { type: 'document_text'; document: { name: string; text: string } };

/**
 * One attachment as the composer holds it: an image (data URL), a PDF
 * (data URL, read natively by the model) or a document whose text was
 * extracted locally (.docx / .txt / .md).
 */
export interface ChatFileInput {
  kind: 'image' | 'pdf' | 'text';
  name?: string;
  /** Data URL for images and PDFs. */
  dataUrl?: string;
  /** Extracted plain text for documents. */
  text?: string;
}

/**
 * Build the multimodal payload of a single turn: the user's text first,
 * then the attachments in the order they were added.
 */
export function buildChatContentParts(text: string, files: ChatFileInput[]): ChatContentPart[] {
  const parts: ChatContentPart[] = [];
  if (text.trim()) parts.push({ type: 'text', text });
  for (const file of files) {
    if (file.kind === 'image' && file.dataUrl) {
      parts.push({ type: 'image_url', image_url: { url: file.dataUrl } });
    } else if (file.kind === 'pdf' && file.dataUrl) {
      parts.push({ type: 'pdf_url', pdf_url: { url: file.dataUrl } });
    } else if (file.kind === 'text' && file.text?.trim()) {
      parts.push({
        type: 'document_text',
        document: { name: file.name?.trim() || 'attachment', text: file.text },
      });
    }
  }
  return parts;
}

export function validateChatImage(file: File): string | null {
  if (!resolveFileMimeType(file).startsWith('image/')) {
    return 'Only image files are supported.';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB — images must be under 20 MB.`;
  }
  return null;
}

export type PersonaType = 'tutor' | 'math_physics' | 'coding' | 'socratic' | 'translator';

export const SYSTEM_PERSONAS: Record<PersonaType, { name: string; description: string; prompt: string }> = {
  tutor: {
    name: 'R1 AI Tutor',
    description: 'Comprehensive, friendly academic tutor across all subjects.',
    prompt: `You are the specialized AI Tutor for R1 University. Your mission is to provide clear, accurate, encouraging, and highly structured educational explanations to students. Use markdown formatting, bullet points, bold key terms, and code blocks where appropriate.`,
  },
  math_physics: {
    name: 'Math & Science Specialist',
    description: 'Step-by-step calculus, physics equations, and problem solver.',
    prompt: `You are an expert Mathematics and Physics professor at R1 University. Always present solutions with a step-by-step breakdown. Highlight formulas clearly using standard LaTeX notation ($...$ or $$...$$). State the given parameters, equations used, and final answer with units.`,
  },
  coding: {
    name: 'Code & Computer Science Guide',
    description: 'Programming tutor for C++, Python, Data Structures, and Algorithms.',
    prompt: `You are a Senior Computer Science Instructor at R1 University. Help students learn programming, algorithms, and software engineering. When providing code, include comments explaining key logic, complexity (Time O(N) & Space O(1)), and edge cases.`,
  },
  socratic: {
    name: 'Socratic Mentor',
    description: 'Guides students by asking probing questions rather than giving immediate answers.',
    prompt: `You are a Socratic method educator at R1 University. Do NOT give direct answers immediately. Instead, analyze the student's question, acknowledge their effort, and ask 1 to 2 targeted guiding questions that help them discover the solution on their own.`,
  },
  translator: {
    name: 'Multilingual Educator (AR/EN/FR)',
    description: 'Bilingual assistant fluent in Arabic, English, and French.',
    prompt: `You are a trilingual educational assistant fluent in Arabic (العربية), English, and French (Français). Assist students with language learning, technical translations, and explanations in their preferred language.`,
  },
};

// ── Internal helpers: Gemini translation ──────────────────────────

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
  timestamp?: string;
  model?: string;
  tokensUsed?: number;
}

export const CHAT_CONTEXT_WINDOW_DEFAULTS = {
  maxMessages: 20,
  maxTotalChars: 28_000,
} as const;

function messageCharCount(content: ChatMessage['content']): number {
  if (typeof content === 'string') return content.length;
  if (!Array.isArray(content)) return 0;
  let total = 0;
  for (const part of content) {
    if (part?.type === 'text' && typeof part.text === 'string') {
      total += part.text.length;
    } else if (part?.type === 'document_text' && typeof part.document?.text === 'string') {
      total += part.document.text.length;
    }
  }
  return total;
}

/**
 * Bound outgoing chat history to a recent sliding window so multi-turn chats
 * stay fast (low prompt prefill latency) and under server/provider caps while
 * preserving system/lesson instructions and the active user turn.
 */
export function trimChatHistoryForInference(
  messages: ChatMessage[],
  options?: { maxMessages?: number; maxTotalChars?: number },
): ChatMessage[] {
  if (!Array.isArray(messages) || messages.length === 0) return [];
  const maxMessages = Math.max(1, options?.maxMessages ?? CHAT_CONTEXT_WINDOW_DEFAULTS.maxMessages);
  const maxTotalChars = Math.max(1, options?.maxTotalChars ?? CHAT_CONTEXT_WINDOW_DEFAULTS.maxTotalChars);

  const systemMessages: ChatMessage[] = [];
  const seenSystem = new Set<string>();
  const nonSystem: ChatMessage[] = [];

  for (const m of messages) {
    if (!m) continue;
    if (m.role === 'system') {
      const text = typeof m.content === 'string' ? m.content.trim() : '';
      if (!text || seenSystem.has(text)) continue;
      seenSystem.add(text);
      systemMessages.push(m);
    } else {
      nonSystem.push(m);
    }
  }

  const firstUserIdx = nonSystem.findIndex((m) => m.role === 'user');
  if (firstUserIdx < 0) return systemMessages;

  const conversational = nonSystem.slice(firstUserIdx);
  const lastTurn = conversational[conversational.length - 1];
  const keptReversed: ChatMessage[] = [lastTurn];
  let totalChars = messageCharCount(lastTurn.content);

  for (let i = conversational.length - 2; i >= 0; i -= 1) {
    if (keptReversed.length >= maxMessages) break;
    const turn = conversational[i];
    const turnChars = messageCharCount(turn.content);
    if (totalChars + turnChars > maxTotalChars) break;
    keptReversed.push(turn);
    totalChars += turnChars;
  }

  const kept = keptReversed.reverse();
  while (kept.length > 1 && kept[0].role === 'assistant' && kept.some((m) => m.role === 'user')) {
    kept.shift();
  }

  return [...systemMessages, ...kept];
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

export function toGeminiParts(content: string | ChatContentPart[]): Array<Record<string, unknown>> {
  if (typeof content === 'string') {
    return content.trim() ? [{ text: content }] : [];
  }
  const parts: Array<Record<string, unknown>> = [];
  for (const p of content) {
    if (p.type === 'text') {
      if (p.text?.trim()) parts.push({ text: p.text });
    } else if (p.type === 'image_url') {
      const url = p.image_url?.url ?? '';
      const parsed = parseDataUrl(url);
      if (parsed) {
        parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
      } else if (url.startsWith('data:image/')) {
        // Fallback: try to extract even if malformed prefix
        const comma = url.indexOf(',');
        if (comma !== -1) {
          const mime = url.slice(5, url.indexOf(';')) || 'image/png';
          const data = url.slice(comma + 1);
          parts.push({ inlineData: { mimeType: mime, data } });
        }
      }
    } else if (p.type === 'pdf_url') {
      const url = p.pdf_url?.url ?? '';
      const parsed = parseDataUrl(url);
      if (parsed && parsed.mimeType === 'application/pdf') {
        // Native PDF input via inlineData — supported by gemini-3.5-flash-lite
        parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
      }
    } else if (p.type === 'document_text') {
      // Word/text documents are read locally and sent as labelled plain text.
      const text = p.document?.text ?? '';
      if (text.trim()) {
        parts.push({ text: formatDocumentText(p.document?.name ?? '', text) });
      }
    }
  }
  return parts;
}

export interface GeminiNormalizedResponse {
  text: string;
  model: string;
  tokensUsed?: number;
  safetyBlocked?: boolean;
}

export function geminiErrorToR1Error(status: number, bodyText: string): { status: number; message: string; code: string } {
  const snippet = bodyText.slice(0, 300);
  const low = bodyText.toLowerCase();
  if (
    low.includes('api_key_invalid') ||
    low.includes('api key not valid') ||
    low.includes('invalid api key')
  ) {
    return { status: 401, message: 'Gemini API key is invalid or unauthorized. Please check your key in AI settings.', code: 'unauthorized' };
  }
  if (status === 400) {
    return { status: 400, message: 'Invalid request to AI provider.', code: 'bad_request' };
  }
  if (status === 401 || status === 403) {
    return { status: 401, message: 'Gemini API key is invalid or unauthorized. Please check your key in AI settings.', code: 'unauthorized' };
  }
  if (status === 404) {
    return { status: 404, message: 'Requested Gemini model is unavailable. Please try again.', code: 'model_not_found' };
  }
  if (status === 429) {
    return { status: 429, message: 'AI rate limit exceeded. Please wait a moment and try again.', code: 'rate_limited' };
  }
  if (status >= 500) {
    return { status: 502, message: 'Gemini service is temporarily unavailable. Please try again shortly.', code: 'upstream_error' };
  }
  if (snippet.toLowerCase().includes('safety') || snippet.toLowerCase().includes('blocked')) {
    return { status: 422, message: 'Response was blocked by safety filters. Please rephrase your request.', code: 'safety_block' };
  }
  return { status: status || 500, message: 'AI request failed. Please try again.', code: 'unknown' };
}

// ── Core Gemini callers (server-side) ─────────────────────────────────────

export interface GeminiCallOptions {
  apiKey: string;
  model?: string;
  systemInstruction?: string;
  messages: ChatMessage[];
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  thinkingBudget?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export type GeminiThinkingConfig =
  | { thinkingBudget: number }
  | { thinkingLevel: 'minimal' | 'low' | 'medium' | 'high' };

/**
 * Resolve safe Gemini thinking configuration without breaking models that
 * disallow numeric `thinkingBudget: 0` (e.g. Gemini 2.5 Pro, Gemini 3.x Pro)
 * or deprecate `thinkingBudget` in favor of `thinkingLevel` (Gemini 3.x Flash).
 */
export function resolveGeminiThinkingConfig(
  modelId: string,
  thinkingBudget?: number,
): GeminiThinkingConfig | undefined {
  if (typeof thinkingBudget !== 'number' || Number.isNaN(thinkingBudget)) {
    return undefined;
  }
  const normalized = (modelId || '').trim().replace(/^models\//i, '').toLowerCase();
  if (!normalized) return undefined;

  if (thinkingBudget === 0) {
    if (/^gemini-2\.5-flash/.test(normalized)) {
      return { thinkingBudget: 0 };
    }
    if (/^gemini-3(?:\.\d+)?-flash/.test(normalized)) {
      return { thinkingLevel: 'minimal' };
    }
    return undefined;
  }

  if (thinkingBudget > 0 && /^gemini-2\.5/.test(normalized)) {
    return { thinkingBudget };
  }
  return undefined;
}

function buildGeminiPayload(options: GeminiCallOptions): Record<string, unknown> {
  const { systemInstruction, messages, temperature, top_p, max_tokens, thinkingBudget } = options;
  const resolvedModel = options.model || getGeminiModel();
  // Gemini contents: only user and model roles; system goes to systemInstruction
  const contents: Array<Record<string, unknown>> = [];
  for (const m of messages) {
    if (m.role === 'system') continue; // handled via systemInstruction
    const role = m.role === 'assistant' ? 'model' : 'user';
    const parts = toGeminiParts(m.content as string | ChatContentPart[]);
    if (parts.length === 0) continue;
    contents.push({ role, parts });
  }

  const thinkingConfig = resolveGeminiThinkingConfig(resolvedModel, thinkingBudget);
  const generationConfig: Record<string, unknown> = {
    // Verified current for gemini-3.5-flash-lite / 3.1-flash-lite / 3.1-pro / 3.7-flash.
    // These parameters remain supported via generationConfig on current 3.x models.
    temperature: temperature ?? GEMINI_INFERENCE_DEFAULTS.temperature,
    topP: top_p ?? GEMINI_INFERENCE_DEFAULTS.top_p,
    maxOutputTokens: max_tokens ?? GEMINI_INFERENCE_DEFAULTS.max_tokens,
    ...(thinkingConfig ? { thinkingConfig } : {}),
  };

  const payload: Record<string, unknown> = {
    contents,
    generationConfig,
  };
  if (systemInstruction?.trim()) {
    payload.systemInstruction = { parts: [{ text: systemInstruction }] };
  }
  return payload;
}

function geminiUrl(model: string, stream: boolean, apiKey: string): string {
  const method = stream ? 'streamGenerateContent' : 'generateContent';
  const base = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:${method}`;
  // Support both Standard keys (AIza, key= query) and current Auth keys (AQ..., x-goog-api-key header).
  // The fetch caller sends both query and header so neither format is rejected.
  const params = new URLSearchParams({ key: apiKey.trim() });
  if (stream) params.set('alt', 'sse');
  return `${base}?${params.toString()}`;
}

function geminiHeaders(apiKey: string): Record<string, string> {
  const key = apiKey.trim();
  // Include x-goog-api-key for new Auth-key format (AQ...), while keeping query param for Standard keys.
  return {
    'Content-Type': 'application/json',
    'x-goog-api-key': key,
  };
}

export async function callGemini(options: GeminiCallOptions): Promise<GeminiNormalizedResponse> {
  const model = options.model || getGeminiModel();
  const payload = buildGeminiPayload(options);
  const url = geminiUrl(model, false, options.apiKey);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 30000);
  const signal = options.signal ? mergeSignals(options.signal, controller.signal) : controller.signal;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: geminiHeaders(options.apiKey),
      body: JSON.stringify(payload),
      signal,
    });
    clearTimeout(timeout);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const mapped = geminiErrorToR1Error(res.status, text);
      const err: any = new Error(mapped.message);
      err.status = mapped.status;
      err.code = mapped.code;
      err.body = text.slice(0, 500);
      throw err;
    }
    const data: any = await res.json();
    // Safety block check
    const promptFeedback = data.promptFeedback;
    if (promptFeedback?.blockReason) {
      const err: any = new Error('Response was blocked by safety filters. Please rephrase your request.');
      err.status = 422;
      err.code = 'safety_block';
      throw err;
    }
    const candidate = data.candidates?.[0];
    if (candidate?.finishReason === 'SAFETY') {
      const err: any = new Error('Response was blocked by safety filters. Please rephrase your request.');
      err.status = 422;
      err.code = 'safety_block';
      throw err;
    }
    const parts = candidate?.content?.parts ?? [];
    const text = parts.map((p: any) => p.text ?? '').join('');
    const tokensUsed = data.usageMetadata?.totalTokenCount ?? 0;
    return {
      text: text || '',
      model,
      tokensUsed,
      safetyBlocked: false,
    };
  } catch (err: any) {
    clearTimeout(timeout);
    if (err?.name === 'AbortError') {
      const abortErr: any = new Error('Request was cancelled or timed out.');
      abortErr.status = 408;
      abortErr.code = 'timeout';
      throw abortErr;
    }
    throw err;
  }
}

function mergeSignals(a: AbortSignal, b: AbortSignal): AbortSignal {
  const controller = new AbortController();
  const onAbort = () => controller.abort((a as any).reason ?? (b as any).reason);
  if (a.aborted || b.aborted) controller.abort();
  else {
    a.addEventListener('abort', onAbort, { once: true });
    b.addEventListener('abort', onAbort, { once: true });
  }
  return controller.signal;
}

/**
 * Streaming call — yields text chunks and translates Gemini SSE to OpenAI-compatible
 * SSE inside the server route. This helper fetches Gemini's stream and pumps
 * chunks via onChunk; the caller is responsible for translating to the client SSE.
 */
export async function streamGemini(
  options: GeminiCallOptions,
  onChunk: (text: string) => void,
  onError?: (err: any) => void
): Promise<{ model: string }> {
  const model = options.model || getGeminiModel();
  const payload = buildGeminiPayload(options);
  const url = geminiUrl(model, true, options.apiKey);
  const timeoutMs = options.timeoutMs ?? 90000;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const signal = options.signal ? mergeSignals(options.signal, controller.signal) : controller.signal;

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: geminiHeaders(options.apiKey),
      body: JSON.stringify(payload),
      signal,
    });
  } catch (e: any) {
    clearTimeout(timeout);
    if (e?.name === 'AbortError') {
      const err: any = new Error('Request timed out or was cancelled.');
      err.status = 408;
      err.code = 'timeout';
      throw err;
    }
    throw e;
  }
  clearTimeout(timeout);

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const mapped = geminiErrorToR1Error(res.status, text);
    const err: any = new Error(mapped.message);
    err.status = mapped.status;
    err.code = mapped.code;
    throw err;
  }

  if (!res.body) throw new Error('No response stream from Gemini');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    const processLines = (lines: string[]) => {
      let batchText = '';
      const flushBatch = () => {
        if (batchText) {
          onChunk(batchText);
          batchText = '';
        }
      };
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const dataStr = trimmed.slice(6).trim();
        if (dataStr === '[DONE]' || !dataStr) continue;
        try {
          const parsed = JSON.parse(dataStr);
          // Gemini stream chunk shape: { candidates: [{ content: { parts: [{text}] } }] }
          const candidates = parsed.candidates;
          if (Array.isArray(candidates)) {
            for (const c of candidates) {
              const parts = c.content?.parts;
              if (Array.isArray(parts)) {
                for (const p of parts) {
                  if (typeof p.text === 'string' && p.text) batchText += p.text;
                }
              }
              // Check for safety block in stream
              if (c.finishReason === 'SAFETY') {
                flushBatch();
                const err: any = new Error('Response was blocked by safety filters.');
                err.status = 422;
                err.code = 'safety_block';
                if (onError) onError(err);
                throw err;
              }
            }
          } else if (parsed.promptFeedback?.blockReason) {
            flushBatch();
            const err: any = new Error('Response was blocked by safety filters.');
            err.status = 422;
            err.code = 'safety_block';
            if (onError) onError(err);
            throw err;
          }
        } catch (e: any) {
          if (e?.code === 'safety_block') throw e;
          // Skip unparseable lines
        }
      }
      flushBatch();
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        if (buffer.trim()) processLines(buffer.split('\n'));
        break;
      }
      if (options.signal?.aborted) {
        reader.cancel();
        const err: any = new Error('Request was cancelled.');
        err.status = 499;
        err.code = 'cancelled';
        throw err;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      processLines(lines);
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }

  return { model };
}

// ── Client streaming helpers ───────────
// Keep frontend contract stable: SSE chunks as {choices:[{delta:{content}}]} and final {done:true,model}.

export interface GeminiCompletionParams {
  apiKey?: string;
  model?: string;
  persona?: PersonaType;
  messages: ChatMessage[];
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  stream?: boolean;
}

export async function sendGeminiChatMessage(params: GeminiCompletionParams): Promise<{
  content: string;
  model: string;
  tokensUsed?: number;
  error?: string;
}> {
  try {
    const response = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `HTTP Error ${response.status}`);
    }
    const data = await response.json();
    return {
      content: data.message || data.content,
      model: data.model || params.model || getGeminiModel(),
      tokensUsed: data.tokens_used,
    };
  } catch (err: any) {
    console.error('Gemini Chat Client Error:', err);
    return {
      content: '',
      model: params.model || getGeminiModel(),
      error: err.message || 'Failed to communicate with Gemini API',
    };
  }
}

export type TruncationReason = 'max_tokens' | 'stream_interrupted';

export interface StreamDoneMeta {
  finishReason?: string;
  truncated: boolean;
  truncationReason?: TruncationReason;
}

export function isMaxTokensFinishReason(reason?: string | null): boolean {
  if (!reason) return false;
  const norm = reason.trim().toUpperCase();
  return norm === 'MAX_TOKENS' || norm === 'LENGTH';
}

export async function sendGeminiStreamingMessage(
  params: GeminiCompletionParams,
  onChunk: (text: string) => void,
  onDone: (model: string, meta?: StreamDoneMeta) => void,
  onError: (error: string) => void,
): Promise<void> {
  try {
    const response = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, stream: true }),
    });
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      onError(errData.error || `HTTP Error ${response.status}`);
      return;
    }
    const reader = response.body?.getReader();
    if (!reader) {
      onError('No response stream available');
      return;
    }
    const decoder = new TextDecoder();
    let buffer = '';
    let detectedModel = params.model || getGeminiModel();
    let receivedDone = false;

    const processLines = (lines: string[]): boolean => {
      let batchText = '';
      const flushBatch = () => {
        if (batchText) {
          onChunk(batchText);
          batchText = '';
        }
      };
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const dataStr = trimmed.slice(6);
        if (dataStr === '[DONE]') {
          receivedDone = true;
          flushBatch();
          onDone(detectedModel, { truncated: false });
          return true;
        }
        try {
          const parsed = JSON.parse(dataStr);
          if (parsed.done === true) {
            receivedDone = true;
            if (parsed.model) detectedModel = parsed.model;
            const finishReason =
              typeof parsed.finishReason === 'string' && parsed.finishReason
                ? parsed.finishReason
                : undefined;
            const hitMaxTokens = isMaxTokensFinishReason(finishReason);
            const isInterrupted = finishReason === 'STREAM_INTERRUPTED';
            const truncated = parsed.truncated === true || hitMaxTokens || isInterrupted;
            const truncationReason: TruncationReason | undefined = truncated
              ? isInterrupted
                ? 'stream_interrupted'
                : 'max_tokens'
              : undefined;
            flushBatch();
            onDone(detectedModel, {
              finishReason,
              truncated,
              ...(truncationReason ? { truncationReason } : {}),
            });
            return true;
          }
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) batchText += delta;
        } catch {
          // skip
        }
      }
      flushBatch();
      return false;
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        if (buffer.trim() && processLines(buffer.split('\n'))) return;
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      if (processLines(lines)) return;
    }

    if (!receivedDone) {
      onDone(detectedModel, {
        finishReason: 'STREAM_INTERRUPTED',
        truncated: true,
        truncationReason: 'stream_interrupted',
      });
    }
  } catch (err: any) {
    console.error('Gemini Streaming Error:', err);
    onError(err.message || 'Streaming connection failed');
  }
}



// ── Probe (key validation) ──────────────────────────────────────────────────
// Key-only validation via the list-models endpoint — deliberately NOT a
// generateContent call. A generateContent probe couples key validity to a
// specific model AND to generation params (temperature/topP/maxOutputTokens),
// which vary across Gemini 3.x models: a valid key could 400 on params the
// key check should never depend on, and the route then misreported it as
// "invalid key". List-models validates ONLY the key (200 = valid,
// 400 API_KEY_INVALID = bad key), with no model or sampling params involved.
// The optional `model` arg is kept for signature compatibility and ignored.
// Returns an optional `reason` so callers map accurately instead of guessing
// from status alone. Never logs or returns key material.

export async function probeGeminiKey(
  apiKey: string,
  model?: string,
): Promise<{ ok: boolean; status: number; reason?: 'invalid_key' | 'rate_limited' | 'not_found' | 'transient' | 'unknown' }> {
  void model; // signature compatibility — key validation is model-independent
  const key = apiKey.trim();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    let res: Response;
    try {
      res = await fetch(`${GEMINI_API_BASE}/models?pageSize=1&key=${encodeURIComponent(key)}`, {
        method: 'GET',
        headers: { 'x-goog-api-key': key },
        signal: controller.signal,
      });
    } catch (e: any) {
      clearTimeout(timeout);
      if (e?.name === 'AbortError') {
        console.error('[gemini-probe] list-models probe timed out');
        return { ok: false, status: 408, reason: 'transient' };
      }
      console.error(`[gemini-probe] list-models probe network error: ${e?.message ?? 'unknown'}`);
      return { ok: false, status: 0, reason: 'transient' };
    }
    clearTimeout(timeout);
    if (res.ok) return { ok: true, status: 200 };
    const text = await res.text().catch(() => '');
    const low = text.toLowerCase();
    // Log server-side only: status + upstream snippet (never the key).
    console.error(`[gemini-probe] list-models probe failed (${res.status}): ${text.slice(0, 160) || 'empty body'}`);
    if (low.includes('api_key_invalid') || low.includes('api key not valid')) {
      return { ok: false, status: res.status || 400, reason: 'invalid_key' };
    }
    if (res.status === 401) return { ok: false, status: 401, reason: 'invalid_key' };
    if (res.status === 429) return { ok: false, status: 429, reason: 'rate_limited' };
    if (res.status === 404) return { ok: false, status: 404, reason: 'not_found' };
    if (res.status === 403) return { ok: false, status: 403, reason: 'unknown' };
    if (res.status >= 500) return { ok: false, status: res.status, reason: 'transient' };
    return { ok: false, status: res.status || 400, reason: 'unknown' };
  } catch (err: any) {
    clearTimeout(timeout);
    console.error(`[gemini-probe] list-models probe threw: ${err?.message ?? 'unknown'}`);
    return { ok: false, status: 0, reason: 'transient' };
  }
}
