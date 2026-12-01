/**
 * Streaming chat transport for mobile Study Assistant (`/api/ai/chat`).
 *
 * React Native's built-in `fetch` waits for the full response body before
 * resolving streams cleanly on Android OkHttp/Hermes, whereas `XMLHttpRequest`
 * emits incremental `onprogress` text slices as SSE frames flush from Next.js.
 * Using XHR with a shared cookie bridge gives instant time-to-first-token,
 * true AbortSignal cancellation, 401 refresh retry, and graceful JSON fallback.
 */

import { AppError, isAbort } from '@/lib/api/errors';
import { API_ORIGIN, IS_API_ORIGIN_CONFIGURED, SUPABASE_URL } from '@/lib/supabase/env';
import {
  buildUrl,
  parseApiErrorPayload,
  r1Fetch,
  refreshSessionDetailedForBridge,
  resolveBridgeSession,
} from '@/features/shared/r1fetch';
import { buildSessionCookieHeader, type BridgeableSession } from '@/features/shared/session-cookie';

export const CHAT_TEXT_TIMEOUT_MS = 45_000;
export const CHAT_MEDIA_TIMEOUT_MS = 95_000;
export const CHAT_HISTORY_MAX_MESSAGES = 20;
export const CHAT_HISTORY_MAX_CHARS = 28_000;

export interface ApiMessagePayload {
  role: 'user' | 'assistant' | 'system';
  content:
    | string
    | (
        | { type: 'text'; text: string }
        | { type: 'image_url'; image_url: { url: string } }
        | { type: 'pdf_url'; pdf_url: { url: string } }
      )[];
}

function messageTextLength(msg: ApiMessagePayload): number {
  if (typeof msg.content === 'string') return msg.content.length;
  let total = 0;
  for (const part of msg.content) {
    if (part.type === 'text') total += part.text.length;
  }
  return total;
}

/**
 * Bound chat history sent to `/api/ai/chat` so long sessions stay fast on mobile
 * while always preserving the latest turn and its attachments.
 */
export function trimChatHistory(
  messages: ApiMessagePayload[],
  maxMessages = CHAT_HISTORY_MAX_MESSAGES,
  maxChars = CHAT_HISTORY_MAX_CHARS,
): ApiMessagePayload[] {
  if (messages.length === 0) return [];
  const bounded = messages.slice(-Math.max(1, maxMessages));
  const kept: ApiMessagePayload[] = [];
  let totalChars = 0;

  for (let i = bounded.length - 1; i >= 0; i -= 1) {
    const msg = bounded[i];
    const len = messageTextLength(msg);
    if (kept.length > 0 && totalChars + len > maxChars) break;
    kept.unshift(msg);
    totalChars += len;
  }

  // Drop leading orphan assistant turns unless that is the only message
  while (kept.length > 1 && kept[0].role === 'assistant') {
    kept.shift();
  }
  return kept;
}

export interface StreamTutorChatOptions {
  persona: string;
  messages: ApiMessagePayload[];
  hasAttachments?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  onToken?: (accumulatedText: string, delta: string) => void;
}

export interface StreamTutorChatResult {
  text: string;
  model?: string;
  ttftMs: number | null;
  totalMs: number;
  aborted: boolean;
}

interface ParsedSseState {
  accumulated: string;
  model?: string;
  error?: string;
  errorCode?: string;
  done: boolean;
  remainder: string;
}

export function consumeSseChunk(chunk: string, state: ParsedSseState): { delta: string } {
  const combined = state.remainder + chunk;
  const lines = combined.split('\n');
  state.remainder = lines.pop() ?? '';
  let delta = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) continue;
    const rawJson = line.slice(5).trim();
    if (!rawJson) continue;
    if (rawJson === '[DONE]') {
      state.done = true;
      continue;
    }
    try {
      const frame = JSON.parse(rawJson) as {
        choices?: { delta?: { content?: string }; text?: string }[];
        delta?: string;
        token?: string;
        content?: string;
        message?: string;
        error?: string;
        code?: string;
        done?: boolean;
        model?: string;
      };
      if (typeof frame.model === 'string' && frame.model) {
        state.model = frame.model;
      }
      if (typeof frame.error === 'string' && frame.error) {
        state.error = frame.error;
      }
      if (typeof frame.code === 'string' && frame.code) {
        state.errorCode = frame.code;
      }
      const token =
        frame.choices?.[0]?.delta?.content ??
        frame.choices?.[0]?.text ??
        frame.delta ??
        frame.token ??
        frame.content ??
        '';
      if (typeof token === 'string' && token) {
        delta += token;
        state.accumulated += token;
      }
      if (frame.done) {
        state.done = true;
      }
    } catch {
      /* ignore incomplete/non-JSON comment line */
    }
  }
  return { delta };
}

function parseErrorPayload(status: number, bodyText: string): AppError {
  return parseApiErrorPayload('/api/ai/chat', status, bodyText);
}

interface XhrAuthHeaders {
  cookieHeader: string | null;
  authorizationHeader: string | null;
}

function buildXhrAuthHeaders(session: BridgeableSession | null): XhrAuthHeaders {
  return {
    cookieHeader: buildSessionCookieHeader(session, SUPABASE_URL),
    authorizationHeader: session?.access_token ? `Bearer ${session.access_token}` : null,
  };
}

function extractSessionUserId(session: BridgeableSession | null | undefined): string | null {
  const uid = (session?.user as { id?: unknown } | undefined)?.id;
  return typeof uid === 'string' && uid ? uid : null;
}

interface XhrAttemptOutcome {
  status: number;
  text: string;
  model?: string;
  ttftMs: number | null;
  aborted: boolean;
}

function runXhrStreamAttempt(
  url: string,
  authHeaders: XhrAuthHeaders,
  bodyJson: string,
  timeoutMs: number,
  startedAt: number,
  signal?: AbortSignal,
  onToken?: (accumulatedText: string, delta: string) => void,
): Promise<XhrAttemptOutcome> {
  return new Promise<XhrAttemptOutcome>((resolve, reject) => {
    if (signal?.aborted) {
      resolve({ status: 499, text: '', ttftMs: null, aborted: true });
      return;
    }

    const xhr = new XMLHttpRequest();
    let cursor = 0;
    let settled = false;
    let ttftMs: number | null = null;
    const state: ParsedSseState = { accumulated: '', done: false, remainder: '' };

    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const finish = (outcome: XhrAttemptOutcome) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(outcome);
    };

    const drainIncremental = () => {
      const full = xhr.responseText || '';
      if (full.length <= cursor) return;
      const slice = full.slice(cursor);
      cursor = full.length;

      // Only parse SSE incrementally if response looks like event-stream data
      if (!state.accumulated && !full.trimStart().startsWith('data:')) {
        return;
      }

      const { delta } = consumeSseChunk(slice, state);
      if (delta) {
        if (ttftMs === null) ttftMs = Date.now() - startedAt;
        onToken?.(state.accumulated, delta);
      }
    };

    const onAbort = () => {
      drainIncremental();
      try {
        xhr.abort();
      } catch {
        /* ignore */
      }
      finish({
        status: xhr.status || 499,
        text: state.accumulated,
        model: state.model,
        ttftMs,
        aborted: true,
      });
    };

    const timer = setTimeout(() => {
      try {
        xhr.abort();
      } catch {
        /* ignore */
      }
      fail(new AppError('timeout', { detail: `/api/ai/chat timed out after ${timeoutMs}ms` }));
    }, timeoutMs);

    signal?.addEventListener('abort', onAbort, { once: true });

    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.setRequestHeader('Accept', 'text/event-stream, application/json');
    if (authHeaders.authorizationHeader) {
      xhr.setRequestHeader('Authorization', authHeaders.authorizationHeader);
    }
    if (authHeaders.cookieHeader) {
      xhr.setRequestHeader('Cookie', authHeaders.cookieHeader);
    }
    xhr.withCredentials = false;

    xhr.onprogress = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        drainIncremental();
      }
    };

    xhr.onload = () => {
      if (settled) return;
      const status = xhr.status;
      const bodyText = xhr.responseText || '';

      if (status === 401) {
        finish({ status: 401, text: bodyText, ttftMs, aborted: false });
        return;
      }
      if (status < 200 || status >= 300) {
        fail(parseErrorPayload(status, bodyText));
        return;
      }

      const contentType = xhr.getResponseHeader('content-type') || '';
      if (contentType.includes('application/json') || bodyText.trimStart().startsWith('{')) {
        try {
          const parsed = JSON.parse(bodyText) as {
            message?: string;
            model?: string;
            error?: string;
            code?: string;
          };
          if (parsed.error && !parsed.message) {
            fail(
              parseErrorPayload(
                parsed.code === 'ai_key_missing' || parsed.code === 'invalid_ai_key' ? 400 : 502,
                bodyText,
              ),
            );
            return;
          }
          const reply = (parsed.message ?? '').trim();
          if (ttftMs === null) ttftMs = Date.now() - startedAt;
          if (reply) onToken?.(reply, reply);
          finish({ status, text: reply, model: parsed.model, ttftMs, aborted: false });
          return;
        } catch {
          /* fall through to SSE parse */
        }
      }

      drainIncremental();
      if (state.remainder.trim()) {
        const { delta } = consumeSseChunk('\n', state);
        if (delta) {
          if (ttftMs === null) ttftMs = Date.now() - startedAt;
          onToken?.(state.accumulated, delta);
        }
      }

      if (state.error && !state.accumulated.trim()) {
        const errStatus =
          state.errorCode === 'ai_key_missing' || state.errorCode === 'invalid_ai_key' ? 400 : 502;
        fail(
          parseErrorPayload(
            errStatus,
            JSON.stringify({ error: state.error, ...(state.errorCode ? { code: state.errorCode } : {}) }),
          ),
        );
        return;
      }

      finish({
        status,
        text: state.accumulated,
        model: state.model,
        ttftMs,
        aborted: false,
      });
    };

    xhr.onerror = () => {
      if (signal?.aborted) {
        onAbort();
        return;
      }
      fail(new AppError('offline', { detail: 'Network error communicating with AI Tutor.' }));
    };

    xhr.send(bodyJson);
  });
}

export async function streamTutorChat(
  options: StreamTutorChatOptions,
): Promise<StreamTutorChatResult> {
  if (!IS_API_ORIGIN_CONFIGURED) {
    throw new AppError('unknown', {
      detail: 'EXPO_PUBLIC_R1_API_ORIGIN is not configured.',
    });
  }

  const startedAt = Date.now();
  const timeoutMs =
    options.timeoutMs ?? (options.hasAttachments ? CHAT_MEDIA_TIMEOUT_MS : CHAT_TEXT_TIMEOUT_MS);
  const trimmedMessages = trimChatHistory(options.messages);

  const payload = {
    persona: options.persona,
    stream: true,
    messages: trimmedMessages,
  };

  if (typeof XMLHttpRequest === 'undefined') {
    const res = await r1Fetch<{ message?: string; model?: string }>('/api/ai/chat', {
      method: 'POST',
      body: { ...payload, stream: false },
      timeoutMs,
      signal: options.signal,
    });
    const text = (res?.message ?? '').trim();
    if (text) options.onToken?.(text, text);
    const totalMs = Date.now() - startedAt;
    return { text, model: res?.model, ttftMs: totalMs, totalMs, aborted: false };
  }

  const resolved = await resolveBridgeSession();
  if (!resolved.session) {
    if (resolved.networkError) {
      throw new AppError('offline', { detail: 'Network unavailable while refreshing session.' });
    }
    throw new AppError('unauthorized', {
      status: 401,
      code: 'session_expired',
      detail: 'Your session has expired. Please sign in again.',
    });
  }

  const initialAuth = buildXhrAuthHeaders(resolved.session);
  if (!initialAuth.cookieHeader && !initialAuth.authorizationHeader) {
    throw new AppError('unauthorized', {
      status: 401,
      code: 'session_expired',
      detail: 'Your session has expired. Please sign in again.',
    });
  }

  const url = buildUrl('/api/ai/chat', undefined, API_ORIGIN);
  const bodyJson = JSON.stringify(payload);

  try {
    let outcome = await runXhrStreamAttempt(
      url,
      initialAuth,
      bodyJson,
      timeoutMs,
      startedAt,
      options.signal,
      options.onToken,
    );

    if (outcome.status === 401 && !outcome.aborted) {
      const initialErr = parseErrorPayload(401, outcome.text);
      // Do NOT trigger session refresh or mask AI provider key failures as session expiration.
      if (initialErr.kind !== 'unauthorized') {
        throw initialErr;
      }

      const refreshed = await refreshSessionDetailedForBridge(extractSessionUserId(resolved.session));
      if (refreshed.networkError) {
        throw new AppError('offline', { detail: 'Network unavailable while refreshing session.' });
      }
      const nextAuth = buildXhrAuthHeaders(refreshed.session);
      if (!refreshed.session?.access_token || (!nextAuth.cookieHeader && !nextAuth.authorizationHeader)) {
        throw new AppError('unauthorized', {
          status: 401,
          code: 'session_expired',
          detail: initialErr.message,
          requestId: initialErr.requestId,
        });
      }

      outcome = await runXhrStreamAttempt(
        url,
        nextAuth,
        bodyJson,
        timeoutMs,
        startedAt,
        options.signal,
        options.onToken,
      );
      if (outcome.status === 401 && !outcome.aborted) {
        const retryErr = parseErrorPayload(401, outcome.text);
        throw retryErr;
      }
    }

    return {
      text: outcome.text,
      model: outcome.model,
      ttftMs: outcome.ttftMs,
      totalMs: Date.now() - startedAt,
      aborted: outcome.aborted,
    };
  } catch (err) {
    if (isAbort(err) || options.signal?.aborted) {
      return {
        text: '',
        ttftMs: null,
        totalMs: Date.now() - startedAt,
        aborted: true,
      };
    }
    throw err;
  }
}
