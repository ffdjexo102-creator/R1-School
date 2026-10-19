import type { R1ApiError } from './errors';
import {
  apiErrorFromResponse,
  cancelledError,
  configurationError,
  isAbortError,
  networkError,
  timeoutError,
  R1ApiError as ApiError,
} from './errors';
import { validateConfig, type MobileConfig } from './config';
import { buildSessionCookieHeader, type BridgeableSession } from './session-cookie';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export type QueryValue = string | number | boolean | undefined | null;

export interface RequestOptions {
  method?: HttpMethod;
  /** JSON body. Mutually exclusive with `formData`. */
  body?: unknown;
  query?: Record<string, QueryValue>;
  headers?: Record<string, string>;
  /** Caller-controlled cancellation (composer stop buttons, screen unmount). */
  signal?: AbortSignal;
  /** Per-request budget. Defaults to DEFAULT_TIMEOUT_MS. */
  timeoutMs?: number;
  /** Multipart body (R1Tube uploads). Mutually exclusive with `body`. */
  formData?: FormData;
  /** Skip JSON parsing and return the raw Response (streaming, HTML export). */
  raw?: boolean;
}

export interface AuthProvider {
  /** Current Supabase session, or null when signed out. */
  getSession(): Promise<BridgeableSession | null>;
}

export const DEFAULT_TIMEOUT_MS = 45000;
/** Generation endpoints are LLM-backed and legitimately slow. */
export const GENERATION_TIMEOUT_MS = 180000;

type FetchLike = typeof fetch;

/**
 * Thin, dependency-free HTTP client for the R1 School API.
 *
 * Responsibilities kept deliberately small and testable:
 *  - builds URLs with query strings,
 *  - attaches the SSR session cookie (and, harmlessly, the bearer token the
 *    one bearer-aware route accepts),
 *  - maps every outcome to a typed `R1ApiError`,
 *  - never sends an `Origin` header (the web API's CSRF guard allows clients
 *    that omit it, which is the documented mobile case).
 */
export class R1Api {
  private readonly config: MobileConfig;
  private readonly auth: AuthProvider;
  private readonly fetchImpl: FetchLike;

  constructor(config: MobileConfig, auth: AuthProvider, fetchImpl?: FetchLike) {
    this.config = config;
    this.auth = auth;
    this.fetchImpl = fetchImpl ?? ((...args) => fetch(...args));
  }

  get baseUrl(): string {
    return this.config.apiBaseUrl;
  }

  buildUrl(path: string, query?: Record<string, QueryValue>): string {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const base = this.config.apiBaseUrl;
    if (!query) return `${base}${normalizedPath}`;

    const parts: string[] = [];
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
    }
    return parts.length ? `${base}${normalizedPath}?${parts.join('&')}` : `${base}${normalizedPath}`;
  }

  /** Absolute URL for static assets served by the web app (sims, media). */
  assetUrl(pathOrUrl: string): string {
    if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
    const path = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
    return `${this.config.apiBaseUrl}${path}`;
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const response = await this.send(path, options);
    if (options.raw) return response as unknown as T;
    return (await this.parseJson(response)) as T;
  }

  /** Raw Response access for streaming (SSE) and attachment downloads. */
  async send(path: string, options: RequestOptions = {}): Promise<Response> {
    const problems = validateConfig(this.config);
    if (problems.length) throw configurationError(problems);

    const method = options.method ?? 'GET';
    const controller = new AbortController();
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onExternalAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onExternalAbort);

    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        ...options.headers,
      };

      const session = await this.auth.getSession();
      const cookieHeader = buildSessionCookieHeader(session, this.config.supabaseUrl);
      if (cookieHeader) headers.Cookie = cookieHeader;
      if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;

      let body: BodyInit | undefined;
      if (options.formData) {
        body = options.formData;
        // Let fetch set the multipart boundary.
      } else if (options.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(options.body);
      }

      let response: Response;
      try {
        response = await this.fetchImpl(this.buildUrl(path, options.query), {
          method,
          headers,
          body,
          signal: controller.signal,
        });
      } catch (error) {
        if (timedOut) throw timeoutError();
        if (isAbortError(error)) throw cancelledError();
        throw networkError(error);
      }

      if (!response.ok) {
        throw apiErrorFromResponse(response.status, await this.readBodySafely(response), response.headers);
      }
      return response;
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  private async readBodySafely(response: Response): Promise<unknown> {
    try {
      const text = await response.text();
      if (!text) return undefined;
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    } catch {
      return undefined;
    }
  }

  private async parseJson(response: Response): Promise<unknown> {
    if (response.status === 204) return undefined;
    const text = await response.text();
    if (!text) return undefined;
    try {
      return JSON.parse(text);
    } catch {
      throw new ApiError({
        kind: 'server',
        status: response.status,
        message: 'The server returned a malformed response.',
      });
    }
  }
}

/** Type guard used by screens to keep `instanceof` checks in one place. */
export function isR1ApiError(error: unknown): error is R1ApiError {
  return error instanceof ApiError;
}

export { ApiError as R1ApiHttpError };