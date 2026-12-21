import type {
  ApiErrorKind,
  CallAccountingRecord,
  CallCategory,
  IModelRouter,
  ModelCapability,
} from '@r1/contracts';
import type { z } from 'zod';
import { CallAccountingLedger } from './call-accounting';
import { classifyApiError, nextUtcMidnightMs } from './error-classifier';
import {
  DEFAULT_MODEL_REGISTRY,
  selectCapableModels,
  type ModelCapabilityConfig,
} from './model-registry';
import { RequestQueue } from './queue';

export const RPM_MAX_RETRIES = 2;
export const RPM_BASE_DELAY_MS = 1000;
export const RPM_COOLDOWN_MS = 60_000;
export const SERVICE_UNAVAILABLE_MAX_RETRIES = 1;
export const SERVICE_UNAVAILABLE_DELAY_MS = 3_000;
export const NETWORK_MAX_RETRIES = 1;
export const NETWORK_RETRY_DELAY_MS = 1_000;

export interface ModelProviderRequest {
  modelId: string;
  capability: ModelCapability;
  prompt: string;
  images?: Uint8Array[];
  maxOutputTokens: number;
  callCategory: CallCategory;
}

export type ModelProviderFn = (req: ModelProviderRequest) => Promise<unknown>;

export interface ModelHealthState {
  modelId: string;
  cooldownUntilMs: number;
  disabledUntilUtcMidnightMs: number;
  available: boolean;
  lastErrorKind?: ApiErrorKind;
}

export interface TypedModelRouterOptions {
  provider: ModelProviderFn;
  registry?: readonly ModelCapabilityConfig[];
  accounting?: CallAccountingLedger;
  maxConcurrent?: number;
  clock?: () => number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

export class ModelRouterExhaustedError extends Error {
  readonly kind: ApiErrorKind;
  readonly attempts: Array<{ modelId: string; kind: ApiErrorKind; message: string }>;

  constructor(
    kind: ApiErrorKind,
    message: string,
    attempts: Array<{ modelId: string; kind: ApiErrorKind; message: string }>,
  ) {
    super(message);
    this.name = 'ModelRouterExhaustedError';
    this.kind = kind;
    this.attempts = attempts;
  }
}

/**
 * Deterministic Typed Model Router enforcing Spec §4.1 Error Policy Matrix:
 * - 429 RPM: max 2 exponential-backoff + jitter retries -> 60s cooldown -> fallback
 * - 429 RPD: 0 retries -> disable until next UTC midnight -> immediate fallback
 * - 500–504: max 1 retry after 3s -> immediate fallback
 * - Network/Timeout: max 1 retry -> deterministic classification & fallback
 */
export class TypedModelRouter implements IModelRouter {
  private readonly provider: ModelProviderFn;
  private readonly registry: readonly ModelCapabilityConfig[];
  readonly accounting: CallAccountingLedger;
  private readonly queue: RequestQueue;
  private readonly clock: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly health = new Map<
    string,
    { cooldownUntilMs: number; disabledUntilUtcMidnightMs: number; lastErrorKind?: ApiErrorKind }
  >();

  constructor(options: TypedModelRouterOptions) {
    this.provider = options.provider;
    this.registry = options.registry ?? DEFAULT_MODEL_REGISTRY;
    this.accounting = options.accounting ?? new CallAccountingLedger();
    this.queue = new RequestQueue(options.maxConcurrent ?? 1);
    this.clock = options.clock ?? (() => Date.now());
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.random = options.random ?? (() => Math.random());
  }

  getModelHealth(modelId: string): ModelHealthState {
    const now = this.clock();
    const entry = this.health.get(modelId);
    const cooldownUntilMs = entry?.cooldownUntilMs ?? 0;
    const disabledUntilUtcMidnightMs = entry?.disabledUntilUtcMidnightMs ?? 0;
    return {
      modelId,
      cooldownUntilMs,
      disabledUntilUtcMidnightMs,
      available: now >= cooldownUntilMs && now >= disabledUntilUtcMidnightMs,
      lastErrorKind: entry?.lastErrorKind,
    };
  }

  getAccounting(): CallAccountingRecord {
    return this.accounting.getRecord();
  }

  async execute<T>(task: {
    capability: ModelCapability;
    prompt: string;
    images?: Uint8Array[];
    schema: z.ZodType<T, z.ZodTypeDef, unknown>;
    callCategory: CallCategory;
  }): Promise<{ data: T; modelUsed: string; retries: number }> {
    return this.queue.enqueue(async () => {
      const candidates = selectCapableModels(this.registry, task.capability);
      if (candidates.length === 0) {
        throw new ModelRouterExhaustedError(
          'SERVICE_UNAVAILABLE',
          `No registered model supports capability "${task.capability}"`,
          [],
        );
      }

      const attempts: Array<{ modelId: string; kind: ApiErrorKind; message: string }> = [];
      let totalRetries = 0;

      for (const model of candidates) {
        const currentHealth = this.getModelHealth(model.id);
        if (!currentHealth.available) {
          continue;
        }

        let rpmRetriesUsed = 0;
        let unavailableRetriesUsed = 0;
        let networkRetriesUsed = 0;
        let isRetry = false;

        while (true) {
          try {
            const rawResponse = await this.provider({
              modelId: model.id,
              capability: task.capability,
              prompt: task.prompt,
              images: task.images,
              maxOutputTokens: model.maxOutputTokens,
              callCategory: task.callCategory,
            });

            const parsedJson =
              typeof rawResponse === 'string' ? safeJsonParse(rawResponse) : rawResponse;
            const validated = task.schema.safeParse(parsedJson);

            if (!validated.success) {
              this.accounting.recordGeminiCall({
                callCategory: task.callCategory,
                modelId: model.id,
                isRetry,
                outcome: 'failed',
                errorKind: 'SCHEMA_INVALID',
                timestampMs: this.clock(),
              });
              attempts.push({
                modelId: model.id,
                kind: 'SCHEMA_INVALID',
                message: `Response failed schema validation on ${model.id}`,
              });
              break; // Fallback to next model
            }

            this.accounting.recordGeminiCall({
              callCategory: task.callCategory,
              modelId: model.id,
              isRetry,
              outcome: 'ok',
              timestampMs: this.clock(),
            });

            return {
              data: validated.data,
              modelUsed: model.id,
              retries: totalRetries,
            };
          } catch (err) {
            const kind = classifyApiError(err);
            const message = err instanceof Error ? err.message : String(err);

            this.accounting.recordGeminiCall({
              callCategory: task.callCategory,
              modelId: model.id,
              isRetry,
              outcome: 'failed',
              errorKind: kind,
              timestampMs: this.clock(),
            });
            attempts.push({ modelId: model.id, kind, message });

            const entry = this.health.get(model.id) ?? {
              cooldownUntilMs: 0,
              disabledUntilUtcMidnightMs: 0,
            };
            entry.lastErrorKind = kind;

            if (kind === 'QUOTA_EXHAUSTED_RPD') {
              // ZERO retries — disable until next UTC midnight and immediately fallback
              entry.disabledUntilUtcMidnightMs = nextUtcMidnightMs(this.clock());
              this.health.set(model.id, entry);
              break;
            }

            if (kind === 'RATE_LIMIT_RPM') {
              if (rpmRetriesUsed < RPM_MAX_RETRIES) {
                const backoff = RPM_BASE_DELAY_MS * Math.pow(2, rpmRetriesUsed);
                const jitter = Math.floor(this.random() * 250);
                rpmRetriesUsed += 1;
                totalRetries += 1;
                isRetry = true;
                await this.sleep(backoff + jitter);
                continue;
              }
              // Cooldown 60s then fallback
              entry.cooldownUntilMs = this.clock() + RPM_COOLDOWN_MS;
              this.health.set(model.id, entry);
              break;
            }

            if (kind === 'SERVICE_UNAVAILABLE') {
              if (unavailableRetriesUsed < SERVICE_UNAVAILABLE_MAX_RETRIES) {
                unavailableRetriesUsed += 1;
                totalRetries += 1;
                isRetry = true;
                await this.sleep(SERVICE_UNAVAILABLE_DELAY_MS);
                continue;
              }
              this.health.set(model.id, entry);
              break;
            }

            if (kind === 'NETWORK_ERROR') {
              if (networkRetriesUsed < NETWORK_MAX_RETRIES) {
                networkRetriesUsed += 1;
                totalRetries += 1;
                isRetry = true;
                await this.sleep(NETWORK_RETRY_DELAY_MS);
                continue;
              }
              this.health.set(model.id, entry);
              break;
            }

            this.health.set(model.id, entry);
            break;
          }
        }
      }

      const lastKind = attempts[attempts.length - 1]?.kind ?? 'SERVICE_UNAVAILABLE';
      throw new ModelRouterExhaustedError(
        lastKind,
        `All capable models failed or are cooling down for "${task.capability}"`,
        attempts,
      );
    });
  }
}

function safeJsonParse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}
