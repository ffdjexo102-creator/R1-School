/**
 * Server-Sent Events parsing for `POST /api/ai/chat` with `stream: true`.
 *
 * The route emits an OpenAI-compatible SSE stream:
 *   data: {"choices":[{"delta":{"content":"..."}}]}
 *   data: {"done":true,"model":"..."}
 *
 * `SseParser` is a pure, incremental parser (no streams, no timers) so the
 * protocol decoding is fully unit-testable. `readSseStream` is the thin
 * transport glue and degrades gracefully when the platform's fetch cannot
 * expose a streaming body.
 */

export type SseEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; model?: string }
  | { type: 'error'; message: string };

interface ChatStreamChunk {
  choices?: Array<{ delta?: { content?: string | null } }>;
  done?: boolean;
  model?: string;
  error?: unknown;
}

function decodeChatChunk(payload: string): SseEvent | null {
  let parsed: ChatStreamChunk;
  try {
    parsed = JSON.parse(payload) as ChatStreamChunk;
  } catch {
    return null;
  }

  if (parsed.done) return { type: 'done', model: parsed.model };
  if (parsed.error !== undefined) {
    const message =
      typeof parsed.error === 'string'
        ? parsed.error
        : ((parsed.error as { message?: string })?.message ?? 'The assistant stream failed.');
    return { type: 'error', message };
  }

  const text = parsed.choices?.[0]?.delta?.content;
  if (typeof text === 'string' && text.length > 0) return { type: 'delta', text };
  return null;
}

/** Incremental SSE decoder: feed it chunks, get complete events back. */
export class SseParser {
  private buffer = '';

  push(chunk: string): SseEvent[] {
    this.buffer += chunk;
    const events: SseEvent[] = [];
    let separatorIndex = this.buffer.indexOf('\n\n');

    while (separatorIndex !== -1) {
      const rawEvent = this.buffer.slice(0, separatorIndex);
      this.buffer = this.buffer.slice(separatorIndex + 2);
      const event = this.parseEvent(rawEvent);
      if (event) events.push(event);
      separatorIndex = this.buffer.indexOf('\n\n');
    }

    return events;
  }

  /** Flush a final event that arrived without a trailing blank line. */
  flush(): SseEvent[] {
    if (!this.buffer.trim()) {
      this.buffer = '';
      return [];
    }
    const event = this.parseEvent(this.buffer);
    this.buffer = '';
    return event ? [event] : [];
  }

  private parseEvent(rawEvent: string): SseEvent | null {
    const dataLines: string[] = [];
    for (const line of rawEvent.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith(':')) continue;
      if (trimmed.startsWith('data:')) {
        dataLines.push(trimmed.slice(5).trimStart());
      }
    }
    if (!dataLines.length) return null;
    const payload = dataLines.join('\n');
    if (payload === '[DONE]') return { type: 'done' };
    return decodeChatChunk(payload);
  }
}

export interface SseReadOptions {
  signal?: AbortSignal;
  onEvent: (event: SseEvent) => void;
}

export interface StreamBodyLike {
  getReader?: () => {
    read: () => Promise<{ done: boolean; value?: Uint8Array }>;
    cancel?: () => Promise<void> | void;
  };
}

function toText(value: Uint8Array | undefined): string {
  if (!value) return '';
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(value);
  // Minimal UTF-8 fallback for runtimes without TextDecoder.
  let out = '';
  for (const byte of value) out += String.fromCharCode(byte);
  return out;
}

/**
 * Consume an SSE response. Prefers a true streaming body; when the runtime
 * cannot stream (some React Native fetch builds buffer the whole body), the
 * full text is parsed in one pass and the same events are emitted.
 */
export async function readSseStream(response: Response, options: SseReadOptions): Promise<void> {
  const parser = new SseParser();
  const body = (response as unknown as { body?: StreamBodyLike }).body;

  if (body?.getReader) {
    const reader = body.getReader();
    try {
      for (;;) {
        if (options.signal?.aborted) break;
        const { done, value } = await reader.read();
        if (done) break;
        for (const event of parser.push(toText(value))) options.onEvent(event);
      }
      for (const event of parser.flush()) options.onEvent(event);
      return;
    } finally {
      try {
        await reader.cancel?.();
      } catch {
        // Reader already finished.
      }
    }
  }

  const text = await response.text();
  for (const event of parser.push(text)) options.onEvent(event);
  for (const event of parser.flush()) options.onEvent(event);
}

/**
 * Whether this runtime can stream a response body. Used to decide between the
 * streaming and the single-shot chat call — streaming is used "only where
 * supported", per the mobile brief.
 */
export function canStreamResponse(response: Response): boolean {
  const body = (response as unknown as { body?: StreamBodyLike }).body;
  return typeof body?.getReader === 'function';
}