import { resolveGeminiThinkingConfig } from '@/lib/ai/gemini';
import {
  ProviderError,
  classifyHttpStatus,
  parseRetryAfterHeader,
  toProviderError,
} from './errors';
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

function connectionHeaders(connection: ResolvedConnection): Record<string, string> {
  const key = connection.apiKey.trim();
  return {
    'Content-Type': 'application/json',
    ...(key ? { 'x-goog-api-key': key } : {}),
  };
}

function withKey(url: string, connection: ResolvedConnection): string {
  const key = connection.apiKey.trim();
  if (!key) return url;
  return `${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(key)}`;
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function partsFor(content: string | ContentPart[]): Array<Record<string, unknown>> {
  if (typeof content === 'string') {
    return content.trim() ? [{ text: content }] : [];
  }
  const parts: Array<Record<string, unknown>> = [];
  for (const part of content) {
    if (part.type === 'text') {
      if (part.text?.trim()) parts.push({ text: part.text });
      continue;
    }
    const parsed = parseDataUrl(part.dataUrl || '');
    if (!parsed) continue;
    if (part.type === 'image') {
      parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
      continue;
    }
    if (part.type === 'pdf' && parsed.mimeType === 'application/pdf') {
      parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
    }
  }
  return parts;
}

function systemText(messages: CompletionMessage[]): string {
  return messages
    .filter((m) => m.role === 'system')
    .map((m) => (typeof m.content === 'string' ? m.content : ''))
    .filter(Boolean)
    .join('\n\n');
}

function buildPayload(request: CompletionRequest): Record<string, unknown> {
  const contents: Array<Record<string, unknown>> = [];
  for (const message of request.messages) {
    if (message.role === 'system') continue;
    const parts = partsFor(message.content);
    if (parts.length === 0) continue;
    contents.push({ role: message.role === 'assistant' ? 'model' : 'user', parts });
  }
  const generationConfig: Record<string, unknown> = {};
  if (typeof request.temperature === 'number') generationConfig.temperature = request.temperature;
  if (typeof request.topP === 'number') generationConfig.topP = request.topP;
  if (typeof request.maxTokens === 'number') generationConfig.maxOutputTokens = request.maxTokens;
  if (request.jsonMode) generationConfig.responseMimeType = 'application/json';
  const thinkingConfig = resolveGeminiThinkingConfig(request.model, request.thinkingBudget);
  if (thinkingConfig) generationConfig.thinkingConfig = thinkingConfig;

  const payload: Record<string, unknown> = { contents };
  if (Object.keys(generationConfig).length > 0) payload.generationConfig = generationConfig;
  const system = systemText(request.messages);
  if (system.trim()) payload.systemInstruction = { parts: [{ text: system }] };
  return payload;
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

async function requestJson(
  connection: ResolvedConnection,
  url: string,
  init: RequestInit,
  options: ProviderCallOptions,
): Promise<{ status: number; body: string; retryAfterMs?: number }> {
  const timed = timedSignal(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, options.signal);
  try {
    const res = await fetch(url, { ...init, signal: timed.signal });
    const body = await res.text().catch(() => '');
    const retryAfterMs = parseRetryAfterHeader(res.headers?.get?.('retry-after'));
    return { status: res.status, body, retryAfterMs };
  } catch (err) {
    if (timed.timeoutFired()) {
      throw new ProviderError('Provider request timed out.', {
        category: 'timeout',
        providerId: connection.providerId,
        modelId: undefined,
        cause: err,
      });
    }
    throw toProviderError(err, { providerId: connection.providerId });
  } finally {
    timed.dispose();
  }
}

function mapError(
  connection: ResolvedConnection,
  modelId: string | undefined,
  status: number,
  body: string,
  retryAfterMs?: number,
): ProviderError {
  const classified = classifyHttpStatus(status, body, {
    providerId: connection.providerId,
    modelId,
    retryAfterMs,
  });
  return classified;
}

function textFromCandidates(data: Record<string, any>, model: string, providerId: string): CompletionResult {
  const promptFeedback = data?.promptFeedback;
  if (promptFeedback?.blockReason) {
    throw new ProviderError('Provider blocked the prompt for policy reasons.', {
      category: 'content_policy',
      providerId,
      modelId: model,
      status: 422,
    });
  }
  const candidate = data?.candidates?.[0];
  if (candidate?.finishReason === 'SAFETY' || candidate?.finishReason === 'PROHIBITED_CONTENT') {
    throw new ProviderError('Provider blocked the response for policy reasons.', {
      category: 'content_policy',
      providerId,
      modelId: model,
      status: 422,
    });
  }
  const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
  const text = parts.map((part: any) => (typeof part?.text === 'string' ? part.text : '')).join('');
  const tokensUsed =
    typeof data?.usageMetadata?.totalTokenCount === 'number'
      ? data.usageMetadata.totalTokenCount
      : undefined;
  return {
    text,
    model,
    providerId,
    tokensUsed,
    finishReason: typeof candidate?.finishReason === 'string' ? candidate.finishReason : undefined,
  };
}

export function createGeminiClient(definition: ProviderDefinition): ProviderClient {
  async function listRawModels(
    connection: ResolvedConnection,
    options: ProviderCallOptions,
  ): Promise<{ status: number; models: any[] }> {
    const base = cleanBase(connection.baseUrl || definition.baseUrl);
    const url = withKey(`${base}/models?pageSize=1000`, connection);
    const result = await requestJson(connection, url, { method: 'GET', headers: connectionHeaders(connection) }, {
      ...options,
      timeoutMs: options.timeoutMs ?? LIST_TIMEOUT_MS,
    });
    if (result.status < 200 || result.status >= 300) {
      throw mapError(connection, undefined, result.status, result.body, result.retryAfterMs);
    }
    let parsed: any;
    try {
      parsed = JSON.parse(result.body);
    } catch (err) {
      throw new ProviderError('Provider returned an unreadable model list.', {
        category: 'unknown',
        providerId: connection.providerId,
        cause: err,
      });
    }
    return { status: result.status, models: Array.isArray(parsed?.models) ? parsed.models : [] };
  }

  return {
    definition,

    async testConnection(connection, options = {}): Promise<ConnectionTestResult> {
      const started = Date.now();
      try {
        const { models } = await listRawModels(connection, options);
        const usable = models.filter((model) =>
          Array.isArray(model?.supportedGenerationMethods)
            ? model.supportedGenerationMethods.includes('generateContent')
            : true,
        );
        return {
          ok: true,
          providerId: connection.providerId,
          latencyMs: Date.now() - started,
          message: 'Connection verified.',
          modelsAvailable: usable.length,
        };
      } catch (err) {
        const error = toProviderError(err, { providerId: connection.providerId });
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
      const { models } = await listRawModels(connection, options);
      return models
        .filter(
          (model) =>
            Array.isArray(model?.supportedGenerationMethods)
              ? model.supportedGenerationMethods.includes('generateContent')
              : true,
        )
        .map((model) => {
          const rawId = typeof model?.name === 'string' ? model.name.replace(/^models\//, '') : '';
          return {
            id: rawId,
            providerId: connection.providerId,
            displayName:
              typeof model?.displayName === 'string' && model.displayName ? model.displayName : rawId,
            source: 'remote' as const,
          };
        })
        .filter((model) => model.id.length > 0);
    },

    async generate(connection, request): Promise<CompletionResult> {
      const base = cleanBase(connection.baseUrl || definition.baseUrl);
      const url = withKey(
        `${base}/models/${encodeURIComponent(request.model)}:generateContent`,
        connection,
      );
      const send = (req: CompletionRequest) =>
        requestJson(
          connection,
          url,
          {
            method: 'POST',
            headers: connectionHeaders(connection),
            body: JSON.stringify(buildPayload(req)),
          },
          { timeoutMs: req.timeoutMs ?? DEFAULT_TIMEOUT_MS, signal: req.signal },
        );

      let result = await send(request);
      if (
        result.status === 400 &&
        request.jsonMode &&
        /response_?mime|response ?schema|responseMime|ResponseSchema|json ?mode|JSON mode/i.test(result.body)
      ) {
        result = await send({ ...request, jsonMode: false });
      }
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
      const completion = textFromCandidates(data, request.model, connection.providerId);
      if (!completion.text.trim()) {
        throw new ProviderError('Provider returned an empty completion.', {
          category: 'server_error',
          providerId: connection.providerId,
          modelId: request.model,
          status: 502,
        });
      }
      return completion;
    },

    async stream(connection, request, onChunk): Promise<CompletionResult> {
      const base = cleanBase(connection.baseUrl || definition.baseUrl);
      const url = withKey(
        `${base}/models/${encodeURIComponent(request.model)}:streamGenerateContent?alt=sse`,
        connection,
      );
      const timed = timedSignal(request.timeoutMs ?? 90_000, request.signal);
      let res: Response;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: connectionHeaders(connection),
          body: JSON.stringify(buildPayload(request)),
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

      try {
        const processLines = (lines: string[]) => {
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;
            let parsed: any;
            try {
              parsed = JSON.parse(payload);
            } catch {
              continue;
            }
            if (parsed?.promptFeedback?.blockReason) {
              throw new ProviderError('Provider blocked the prompt for policy reasons.', {
                category: 'content_policy',
                providerId: connection.providerId,
                modelId: request.model,
                status: 422,
              });
            }
            const candidates = Array.isArray(parsed?.candidates) ? parsed.candidates : [];
            for (const candidate of candidates) {
              if (candidate?.finishReason === 'SAFETY' || candidate?.finishReason === 'PROHIBITED_CONTENT') {
                throw new ProviderError('Provider blocked the response for policy reasons.', {
                  category: 'content_policy',
                  providerId: connection.providerId,
                  modelId: request.model,
                  status: 422,
                });
              }
              if (typeof candidate?.finishReason === 'string') finishReason = candidate.finishReason;
              const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
              for (const part of parts) {
                if (typeof part?.text === 'string' && part.text) {
                  text += part.text;
                  onChunk(part.text);
                }
              }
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

      return {
        text,
        model: request.model,
        providerId: connection.providerId,
        finishReason,
      };
    },
  };
}
