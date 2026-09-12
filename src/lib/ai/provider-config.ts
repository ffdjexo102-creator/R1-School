/**
 * Admin AI Provider Configuration — shared types & validation
 *
 * Provider configs belong to R1 University administration (ai_provider_configs),
 * NOT to student profiles. All validation is server-enforced; API routes must
 * call validateProviderConfigInput() before any DB write.
 */

export const PROVIDERS = ['openai', 'openrouter', 'nvidia', 'gemini'] as const;
export type ProviderId = (typeof PROVIDERS)[number];

export interface ProviderConfig {
  id: string;
  provider: ProviderId;
  name: string;
  model_id: string;
  base_url: string;
  api_key?: string | null;
  enabled: boolean;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

/** Client-safe shape — api_key is never exposed in plaintext */
export interface ProviderConfigMasked extends Omit<ProviderConfig, 'api_key'> {
  has_api_key: boolean;
  api_key_masked: string | null;
}

export function isValidProvider(v: string): v is ProviderId {
  return (PROVIDERS as readonly string[]).includes(v);
}

export function isValidHttpUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface ValidationError {
  field: string;
  message: string;
}

export function validateProviderConfigInput(input: {
  provider?: unknown;
  name?: unknown;
  model_id?: unknown;
  base_url?: unknown;
  api_key?: unknown;
  enabled?: unknown;
}): { ok: true } | { ok: false; errors: ValidationError[] } {
  const errors: ValidationError[] = [];

  const provider = String(input.provider ?? '').trim();
  if (!isValidProvider(provider)) {
    errors.push({ field: 'provider', message: `Provider must be one of: ${PROVIDERS.join(', ')}.` });
  }

  const name = String(input.name ?? '').trim();
  if (!name) errors.push({ field: 'name', message: 'Name is required.' });
  else if (name.length > 100) errors.push({ field: 'name', message: 'Name must be 1–100 characters.' });

  const modelId = String(input.model_id ?? '').trim();
  if (!modelId) errors.push({ field: 'model_id', message: 'Model ID is required.' });
  else if (modelId.length > 200) errors.push({ field: 'model_id', message: 'Model ID must be 1–200 characters.' });

  const baseUrl = String(input.base_url ?? '').trim();
  if (!baseUrl) errors.push({ field: 'base_url', message: 'Base URL is required.' });
  else if (!isValidHttpUrl(baseUrl)) errors.push({ field: 'base_url', message: 'Base URL must be a valid http:// or https:// URL.' });

  // api_key is optional — some providers may not require it, and we don't probe external APIs on CRUD
  const apiKeyRaw = input.api_key;
  if (apiKeyRaw !== undefined && apiKeyRaw !== null && typeof apiKeyRaw !== 'string') {
    errors.push({ field: 'api_key', message: 'API key must be a string.' });
  } else if (typeof apiKeyRaw === 'string' && apiKeyRaw.length > 500) {
    errors.push({ field: 'api_key', message: 'API key too long.' });
  }

  if (input.enabled !== undefined && typeof input.enabled !== 'boolean') {
    errors.push({ field: 'enabled', message: 'Enabled must be a boolean.' });
  }

  return errors.length ? { ok: false, errors } : { ok: true };
}

export function maskProviderConfig(row: ProviderConfig): ProviderConfigMasked {
  const has = typeof row.api_key === 'string' && row.api_key.length > 0;
  return {
    id: row.id,
    provider: row.provider,
    name: row.name,
    model_id: row.model_id,
    base_url: row.base_url,
    enabled: row.enabled,
    created_at: row.created_at,
    updated_at: row.updated_at,
    created_by: row.created_by,
    has_api_key: has,
    api_key_masked: has ? '••••••••••••' : null,
  };
}

// Masked placeholder that the UI sends when the key is unchanged.
// Server must treat this as "do not update api_key".
export const MASKED_PLACEHOLDER = '••••••••••••';
