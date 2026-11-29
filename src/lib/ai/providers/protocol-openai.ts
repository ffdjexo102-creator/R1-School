import { ProviderError, classifyHttpStatus, parseRetryAfterHeader, toProviderError } from './errors';
import { readChunkWithIdleTimeout } from './stream-timeout';
import type {
  CompletionMessage,
  CompletionRequest,
  CompletionResult,
  ConnectionTestResult,
  ContentPart,
  ModelDefinition,
  ProviderCallOptions,
  ProviderClient,
  ProviderDefinition,
  ResolvedConnection,
} from './types';

const DEFAULT_TIMEOUT_MS = 60_000;
const LIST_TIMEOUT_MS = 15_000;

function cleanBase(baseUrl: string): string {
  return (baseUrl || '').replace(/\/+$/, '');
}

function connectionHeaders(
  connection: ResolvedConnection,
  definition: ProviderDefinition,
): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const key = connection.apiKey.trim();
  if (key && definition.auth === 'bearer') headers.Authorization = `Bearer ${key}`;
  return headers;
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function messageContent(content: string | ContentPart[], allowPdf: boolean): unknown {
  if (typeof content === 'string') return content;
  const parts: unknown[] = [];
  for (const part of content) {
    if (part.type === 'text') {
      if (part.text?.trim()) parts.push({ type: 'text', text: part.text });
      continue;
    }
    if (part.type === 'image') {
      parts.push({ type: 'image_url', image_url: { url: part.dataUrl } });
      continue;
    }
    if (part.type === 'pdf') {
      if (allowPdf) {
        parts.push({
          type: 'file',
          file: { filename: 'attachment.pdf', file_data: part.dataUrl },
        });
      } else {
        parts.push({
          type: 'text',
          text: '[A PDF attachment was included in the original request but this provider does not accept PDF inputs.]',
        });
      }
    }
  }
  return parts.length > 0 ? parts : '';
}

function buildPayload(
  request: CompletionRequest,
  definition: ProviderDefinition,
): Record<string, unknown> {
  const allowPdf = definition.capabilities.pdfInput === true;
  const messages = request.messages.map((message: CompletionMessage) => ({
    role: message.role,
    content: messageContent(message.content, allowPdf),
  }));
  const payload: Record<string, unknown> = { model: request.model, messages };
  if (typeof request.temperature === 'number') payload.temperature = request.temperature;
  if (typeof request.topP === 'number') payload.top_p = request.topP;
  if (typeof request.maxTokens === 'number') payload.max_tokens = request.maxTokens;
  return payload;
}

function extractText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part: any) => {
        if (typeof part?.text === 'string') return part.text;
        if (typeof part?.content === 'string') return part.content;
        return '';
      })
      .join('');
  }
  return '';
}

interface TimedFetch {
  signal: AbortSignal;
  timeoutFired: () => boolean;
  dispose: () => void;
}

function timedSignal(timeoutMs: number, outer?: AbortSignal): TimedFetch {
  const controller = new AbortController();
  let fired = false;
  const timer = setTimeout(() => {
    fired = true;
    controller.abort();
  }, timeoutMs);
  const onOuterAbort = () => controller.abort();
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener('abort', onOuterAbort, { once: true });
  }
  return {
    signal: controller.signal,
    timeoutFired: () => fired,
    dispose: () => {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onOuterAbort);
    },
  };
}

async function postJson(
  connection: ResolvedConnection,
  definition: ProviderDefinition,
  url: string,
  payload: unknown,
  options: ProviderCallOptions,
): Promise<{ status: number; body: string; retryAfterMs?: number }> {
  const timed = timedSignal(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, options.signal);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: connectionHeaders(connection, definition),
      body: JSON.stringify(payload),
      signal: timed.signal,
    });
    const body = await res.text().catch(() => '');
    const retryAfterMs = parseRetryAfterHeader(res.headers?.get?.('retry-after'));
    return { status: res.status, body, retryAfterMs };
  } catch (err) {
    if (timed.timeoutFired()) {
      throw new ProviderError('Provider request timed out.', {
        category: 'timeout',
        providerId: connection.providerId,
        cause: err,
      });
    }
    throw toProviderError(err, { providerId: connection.providerId });
  } finally {
    timed.dispose();
  }
}

export function createOpenAiClient(definition: ProviderDefinition): ProviderClient {
  function endpoint(connection: ResolvedConnection, path: string): string {
    return `${cleanBase(connection.baseUrl || definition.baseUrl)}${path}`;
  }

  function mapError(
    connection: ResolvedConnection,
    modelId: string | undefined,
    status: number,
    body: string,
    retryAfterMs?: number,
  ): ProviderError {
    return classifyHttpStatus(status, body, {
      providerId: connection.providerId,
      modelId,
      retryAfterMs,
    });
  }

  async function listRemoteModels(
    connection: ResolvedConnection,
    options: ProviderCallOptions,
  ): Promise<ModelDefinition[]> {
    const timed = timedSignal(options.timeoutMs ?? LIST_TIMEOUT_MS, options.signal);
    let status: number;
    let body: string;
    let retryAfterMs: number | undefined;
    try {
      const res = await fetch(endpoint(connection, '/models'), {
        method: 'GET',
        headers: connectionHeaders(connection, definition),
        signal: timed.signal,
      });
      status = res.status;
      retryAfterMs = parseRetryAfterHeader(res.headers?.get?.('retry-after'));
      body = await res.text().catch(() => '');
    } catch (err) {
      if (timed.timeoutFired()) {
        throw new ProviderError('Provider request timed out.', {
          category: 'timeout',
          providerId: connection.providerId,
          cause: err,
        });
      }
      throw toProviderError(err, { providerId: connection.providerId });
    } finally {
      timed.dispose();
    }

    if (status < 200 || status >= 300) {
      throw mapError(connection, undefined, status, body, retryAfterMs);
    }
    let parsed: any;
    try {
      parsed = JSON.parse(body);
    } catch (err) {
      throw new ProviderError('Provider returned an unreadable model list.', {
        category: 'unknown',
        providerId: connection.providerId,
        cause: err,
      });
    }
    const rows = Array.isArray(parsed?.data) ? parsed.data : Array.isArray(parsed?.models) ? parsed.models : [];
    return rows
      .map((row: any) => {
        const id = typeof row?.id === 'string' ? row.id : typeof row?.name === 'string' ? row.name : '';
        return {
          id,
          providerId: connection.providerId,
          displayName:
            typeof row?.name === 'string' && row.name ? row.name : id,
          contextWindow: typeof row?.context_window === 'number' ? row.context_window : undefined,
          vision:
            typeof row?.architecture?.input_modalities === 'object' && row?.architecture?.input_modalities
              ? Array.isArray(row.architecture.input_modalities) &&
                row.architecture.input_modalities.includes('image')
              : undefined,
          source: 'remote' as const,
        } satisfies ModelDefinition;
      })
      .filter((model: ModelDefinition) => model.id.length > 0);
  }

  return {
    definition,

    async testConnection(connection, options = {}): Promise<ConnectionTestResult> {
      const started = Date.now();
      try {
        const models = await listRemoteModels(connection, options);
        if (models.length > 0) {
          return {
            ok: true,
            providerId: connection.providerId,
            latencyMs: Date.now() - started,
            message: 'Connection verified.',
            modelsAvailable: models.length,
            modelTested: options.modelId,
          };
        }
        if (!options.modelId) {
          return {
            ok: true,
            providerId: connection.providerId,
            latencyMs: Date.now() - started,
            message: 'Endpoint reachable, but the provider returned no models.',
            modelsAvailable: 0,
          };
        }
        return await probeGenerate(connection, options.modelId, options, started);
      } catch (err) {
        const error = toProviderError(err, { providerId: connection.providerId });
        if (error.category === 'invalid_model' || error.category === 'invalid_request') {
          if (options.modelId) {
            return await probeGenerate(connection, options.modelId, options, started).catch(
              (probeErr: unknown) => {
                const probe = toProviderError(probeErr, { providerId: connection.providerId });
                return {
                  ok: false,
                  providerId: connection.providerId,
                  latencyMs: Date.now() - started,
                  message: probe.toClientMessage(),
                  category: probe.category,
                };
              },
            );
          }
        }
        return {
          ok: false,
          providerId: connection.providerId,
          latencyMs: Date.now() - started,
          message: error.toClientMessage(),
          category: error.category,
        };
      }
    },

    async listModels(connection, options = {}): Promise<ModelDefinition[]> {
      return listRemoteModels(connection, options);
    },

    async generate(connection, request): Promise<CompletionResult> {
      const result = await postJson(
        connection,
        definition,
        endpoint(connection, '/chat/completions'),
        buildPayload(request, definition),
        { timeoutMs: request.timeoutMs ?? DEFAULT_TIMEOUT_MS, signal: request.signal },
      );
      if (result.status < 200 || result.status >= 300) {
        throw mapError(connection, request.model, result.status, result.body, result.retryAfterMs);
      }
      let data: any;
      try {
        data = JSON.parse(result.body);
      } catch (err) {
        throw new ProviderError('Provider returned an unreadable response.', {
          category: 'unknown',
          providerId: connection.providerId,
          modelId: request.model,
          cause: err,
        });
      }
      const choice = Array.isArray(data?.choices) ? data.choices[0] : undefined;
      const text = extractText(choice?.message?.content ?? choice?.text);
      if (!text.trim()) {
        throw new ProviderError('Provider returned an empty completion.', {
          category: 'server_error',
          providerId: connection.providerId,
          modelId: request.model,
          status: 502,
        });
      }
      const tokensUsed =
        typeof data?.usage?.total_tokens === 'number' ? data.usage.total_tokens : undefined;
      return {
        text,
        model: typeof data?.model === 'string' && data.model ? data.model : request.model,
        providerId: connection.providerId,
        tokensUsed,
        finishReason: typeof choice?.finish_reason === 'string' ? choice.finish_reason : undefined,
      };
    },

    async stream(connection, request, onChunk): Promise<CompletionResult> {
      const timed = timedSignal(request.timeoutMs ?? 90_000, request.signal);
      let res: Response;
      try {
        res = await fetch(endpoint(connection, '/chat/completions'), {
          method: 'POST',
          headers: connectionHeaders(connection, definition),
          body: JSON.stringify({ ...buildPayload(request, definition), stream: true }),
          signal: timed.signal,
        });
      } catch (err) {
        if (timed.timeoutFired()) {
          throw new ProviderError('Provider stream timed out.', {
            category: 'timeout',
            providerId: connection.providerId,
            modelId: request.model,
            cause: err,
          });
        }
        throw toProviderError(err, { providerId: connection.providerId, modelId: request.model });
      } finally {
        timed.dispose();
      }

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        const retryAfterMs = parseRetryAfterHeader(res.headers?.get?.('retry-after'));
        throw mapError(connection, request.model, res.status, body, retryAfterMs);
      }
      if (!res.body) {
        throw new ProviderError('Provider returned no response stream.', {
          category: 'provider_unavailable',
          providerId: connection.providerId,
          modelId: request.model,
        });
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let text = '';
      let finishReason: string | undefined;
      let sawDone = false;

      try {
        const processLines = (lines: string[]) => {
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload) continue;
            if (payload === '[DONE]') {
              sawDone = true;
              continue;
            }
            let parsed: any;
            try {
              parsed = JSON.parse(payload);
            } catch {
              continue;
            }
            if (parsed?.error) {
              const status =
                typeof parsed.error.code === 'number' ? parsed.error.code : 500;
              throw mapError(connection, request.model, status, JSON.stringify(parsed.error));
            }
            const choice = Array.isArray(parsed?.choices) ? parsed.choices[0] : undefined;
            if (typeof choice?.finish_reason === 'string' && choice.finish_reason) {
              finishReason = choice.finish_reason;
            }
            const delta = choice?.delta?.content ?? choice?.text;
            const chunk = extractText(delta);
            if (chunk) {
              text += chunk;
              onChunk(chunk);
            }
            if (parsed?.usage?.total_tokens && !Number.isNaN(parsed.usage.total_tokens)) {
              /* usage is optional in streaming responses */
            }
          }
        };

        const idleTimeoutMs = Math.min(request.timeoutMs ?? 30_000, 30_000);
        for (;;) {
          const { done, value } = await readChunkWithIdleTimeout(reader, idleTimeoutMs, {
            providerId: connection.providerId,
            modelId: request.model,
            signal: request.signal,
          });
          if (done) {
            buffer += decoder.decode();
            if (buffer.trim()) processLines(buffer.split('\n'));
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          processLines(lines);
        }
      } finally {
        try {
          reader.releaseLock();
        } catch {
          /* ignore */
        }
      }

      if (!sawDone && !text.trim()) {
        throw new ProviderError('Provider stream ended without content.', {
          category: 'provider_unavailable',
          providerId: connection.providerId,
          modelId: request.model,
        });
      }

      return {
        text,
        model: request.model,
        providerId: connection.providerId,
        finishReason,
      };
    },
  };

  async function probeGenerate(
    connection: ResolvedConnection,
    modelId: string,
    options: ProviderCallOptions,
    started: number,
  ): Promise<ConnectionTestResult> {
    try {
      await this_generate(connection, modelId, options);
      return {
        ok: true,
        providerId: connection.providerId,
        latencyMs: Date.now() - started,
        message: 'Connection verified with a live completion.',
        modelTested: modelId,
      };
    } catch (err) {
      const error = toProviderError(err, { providerId: connection.providerId });
      return {
        ok: false,
        providerId: connection.providerId,
        latencyMs: Date.now() - started,
        message: error.toClientMessage(),
        category: error.category,
        modelTested: modelId,
      };
    }
  }

  async function this_generate(
    connection: ResolvedConnection,
    modelId: string,
    options: ProviderCallOptions,
  ): Promise<void> {
    const result = await postJson(
      connection,
      definition,
      endpoint(connection, '/chat/completions'),
      {
        model: modelId,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        max_tokens: 16,
        stream: false,
      },
      { timeoutMs: options.timeoutMs ?? 20_000, signal: options.signal },
    );
    if (result.status < 200 || result.status >= 300) {
      throw mapError(connection, modelId, result.status, result.body);
    }
  }
}
