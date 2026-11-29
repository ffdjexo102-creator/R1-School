// ─── R1 Presentation Agent: progressive NDJSON stream protocol ───────────────
//
// Shared wire contract between POST /api/presentations/agent and client UIs
// (AgentPanel & MobilePresentationGenerator). Backwards-compatible: callers
// that omit `stream: true` receive standard application/json responses, and
// client readers fall back transparently to res.json() when Content-Type is
// not application/x-ndjson (including fetch test stubs without headers/body).

import type { Presentation } from '../schema';

export const AGENT_STREAM_CONTENT_TYPE = 'application/x-ndjson; charset=utf-8';

export type AgentStreamPhase = 'thinking' | 'planning' | 'editing' | 'validating';

export type AgentStreamEvent =
  | {
      type: 'draft';
      phase: AgentStreamPhase;
      document: Presentation;
      completedSlides: number;
      totalSlides: number;
      detail?: string;
    }
  | {
      type: 'progress';
      phase: AgentStreamPhase;
      document: Presentation;
      completedSlides: number;
      totalSlides: number;
      shardIndex: number;
      usedFallback?: boolean;
      detail?: string;
    }
  | {
      type: 'done';
      status: number;
      payload: Record<string, unknown>;
    }
  | {
      type: 'error';
      status: number;
      payload: Record<string, unknown>;
    };

const encoder = new TextEncoder();

export function encodeNdjsonLine(event: AgentStreamEvent): Uint8Array {
  return encoder.encode(`${JSON.stringify(event)}\n`);
}

export interface AgentStreamHandlers {
  onDraft?: (event: Extract<AgentStreamEvent, { type: 'draft' }>) => void;
  onProgress?: (event: Extract<AgentStreamEvent, { type: 'progress' }>) => void;
}

/**
 * Read either an NDJSON progressive stream or a standard JSON response from
 * `/api/presentations/agent`. Never throws on non-streaming responses or
 * test Response stubs lacking `.headers` / `.body`.
 */
export async function readAgentResponse(
  res: Response,
  handlers: AgentStreamHandlers = {},
): Promise<{ status: number; data: Record<string, unknown> | null; streamed: boolean; interrupted?: boolean }> {
  const contentType = res.headers?.get?.('content-type') ?? '';
  if (!contentType.includes('application/x-ndjson') || !res.body) {
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: res.status, data, streamed: false };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalStatus = res.status;
  let finalPayload: Record<string, unknown> | null = null;
  let sawTerminal = false;
  let streamFailed = false;

  const consumeLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line) return;
    let parsed: AgentStreamEvent;
    try {
      parsed = JSON.parse(line) as AgentStreamEvent;
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== 'object') return;
    if (parsed.type === 'draft') {
      handlers.onDraft?.(parsed);
      return;
    }
    if (parsed.type === 'progress') {
      handlers.onProgress?.(parsed);
      return;
    }
    if (parsed.type === 'done' || parsed.type === 'error') {
      sawTerminal = true;
      finalStatus = typeof parsed.status === 'number' ? parsed.status : res.status;
      finalPayload = parsed.payload && typeof parsed.payload === 'object' ? parsed.payload : null;
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        for (const line of buffer.split('\n')) consumeLine(line);
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) consumeLine(line);
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    if (err instanceof Error && err.name === 'AbortError') throw err;
    streamFailed = true;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore already released lock */
    }
  }

  if (!sawTerminal || streamFailed) {
    return {
      status: finalStatus >= 400 ? finalStatus : 502,
      data: finalPayload ?? {
        status: 'error',
        code: 'stream_interrupted',
        retryable: true,
        errors: [
          {
            index: -1,
            op: '*',
            message:
              'Generation stream was interrupted before completion. Your prompt is preserved — tap Retry to continue.',
          },
        ],
      },
      streamed: true,
      interrupted: true,
    };
  }

  return { status: finalStatus, data: finalPayload, streamed: true };
}
