import { ProviderError } from './errors';

export interface StreamReadTimeoutOptions {
  providerId?: string;
  modelId?: string;
  signal?: AbortSignal;
}

/**
 * Guard a Web Streams `reader.read()` call with an idle chunk timeout and outer
 * abort signal so an upstream provider stalling after HTTP 200 headers fails
 * cleanly with `category: 'timeout'` instead of hanging indefinitely.
 */
export async function readChunkWithIdleTimeout<T>(
  reader: ReadableStreamDefaultReader<T>,
  idleTimeoutMs: number,
  options: StreamReadTimeoutOptions = {},
): Promise<ReadableStreamReadResult<T>> {
  if (options.signal?.aborted) {
    void reader.cancel().catch(() => undefined);
    throw new ProviderError('Request was cancelled.', {
      category: 'cancelled',
      providerId: options.providerId,
      modelId: options.modelId,
    });
  }

  const boundedMs = Math.max(1_000, idleTimeoutMs);

  return new Promise<ReadableStreamReadResult<T>>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
    };

    const onTimeout = () => {
      if (settled) return;
      settled = true;
      cleanup();
      void reader.cancel().catch(() => undefined);
      reject(
        new ProviderError('Provider stream timed out waiting for data.', {
          category: 'timeout',
          providerId: options.providerId,
          modelId: options.modelId,
        }),
      );
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      void reader.cancel().catch(() => undefined);
      reject(
        new ProviderError('Request was cancelled.', {
          category: 'cancelled',
          providerId: options.providerId,
          modelId: options.modelId,
        }),
      );
    };

    const timer = setTimeout(onTimeout, boundedMs);
    options.signal?.addEventListener('abort', onAbort, { once: true });

    reader.read().then(
      (result) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      },
    );
  });
}
