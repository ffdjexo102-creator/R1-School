import { z } from 'zod';

export const ModelCapabilitySchema = z.enum(['structured_json', 'vision', 'fast_repair']);
export type ModelCapability = z.infer<typeof ModelCapabilitySchema>;

export const ApiErrorKindSchema = z.enum([
  'RATE_LIMIT_RPM',
  'QUOTA_EXHAUSTED_RPD',
  'SERVICE_UNAVAILABLE',
  'NETWORK_ERROR',
  'SCHEMA_INVALID',
]);
export type ApiErrorKind = z.infer<typeof ApiErrorKindSchema>;

export const CallCategorySchema = z.enum(['primary', 'conditional_repair']);
export type CallCategory = z.infer<typeof CallCategorySchema>;

export const CallAccountingRecordSchema = z
  .object({
    geminiPrimaryCalls: z.number().int().nonnegative(),
    geminiConditionalRepairCalls: z.number().int().nonnegative(),
    pexelsApiCalls: z.number().int().nonnegative(),
    retryRequests: z.number().int().nonnegative(),
  })
  .strict();
export type CallAccountingRecord = z.infer<typeof CallAccountingRecordSchema>;

export interface IModelRouter {
  execute<T>(task: {
    capability: ModelCapability;
    prompt: string;
    images?: Uint8Array[];
    schema: z.ZodType<T, z.ZodTypeDef, unknown>;
    callCategory: CallCategory;
  }): Promise<{ data: T; modelUsed: string; retries: number }>;
}
