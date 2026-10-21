import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import {
  validateProviderConfigInput,
  maskProviderConfig,
  MASKED_PLACEHOLDER,
  type ProviderConfig,
} from '@/lib/ai/provider-config';

export const runtime = 'nodejs';

/**
 * Admin-only single provider config
 *   PATCH /api/admin/ai-providers/:id  → update
 *   DELETE /api/admin/ai-providers/:id → delete
 *   GET /api/admin/ai-providers/:id    → get one (masked)
 */

function isValidUuid(v: string): boolean {
  return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(v);
}

export async function GET(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  if (!isValidUuid(params.id)) {
    return NextResponse.json({ error: 'Invalid provider ID.' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('ai_provider_configs')
    .select('*')
    .eq('id', params.id)
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Provider configuration not found.' }, { status: 404 });
  }

  return NextResponse.json({ provider: maskProviderConfig(data as ProviderConfig) });
}

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  if (!isValidUuid(params.id)) {
    return NextResponse.json({ error: 'Invalid provider ID.' }, { status: 400 });
  }

  const limited = await rateLimit({
    request: req,
    namespace: 'admin-ai-providers-write',
    limit: 30,
    windowMs: 60_000,
    userId: guard.user?.id ?? null,
  });
  if (limited.response) return limited.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  // Fetch existing to support partial updates and api_key masking
  const supabase = createServerSupabaseClient();
  const { data: existing, error: fetchErr } = await supabase
    .from('ai_provider_configs')
    .select('*')
    .eq('id', params.id)
    .single();

  if (fetchErr || !existing) {
    return NextResponse.json({ error: 'Provider configuration not found.' }, { status: 404 });
  }

  const existingRow = existing as ProviderConfig;

  // Normalize — support both snake_case and camelCase
  const merged = {
    provider: body.provider ?? existingRow.provider,
    name: body.name ?? existingRow.name,
    model_id: (body.model_id as string) ?? (body.modelId as string) ?? existingRow.model_id,
    base_url: (body.base_url as string) ?? (body.baseUrl as string) ?? existingRow.base_url,
    api_key: body.api_key !== undefined ? body.api_key : body.apiKey,
    enabled: body.enabled ?? existingRow.enabled,
  };

  // If api_key is masked placeholder, empty string, or undefined → keep existing
  const apiKeyRaw = merged.api_key as unknown;
  let apiKeyToStore: string | null | undefined;
  if (apiKeyRaw === undefined) {
    apiKeyToStore = undefined; // do not update
  } else if (apiKeyRaw === null || apiKeyRaw === '' || apiKeyRaw === MASKED_PLACEHOLDER) {
    apiKeyToStore = undefined; // keep existing
  } else if (typeof apiKeyRaw === 'string') {
    const trimmed = apiKeyRaw.trim();
    if (trimmed === '' || trimmed === MASKED_PLACEHOLDER) apiKeyToStore = undefined;
    else if (trimmed.length > 500) {
      return NextResponse.json({ error: 'API key too long.' }, { status: 400 });
    } else {
      apiKeyToStore = trimmed;
    }
  } else {
    return NextResponse.json({ error: 'API key must be a string.' }, { status: 400 });
  }

  const toValidate = {
    provider: merged.provider,
    name: merged.name,
    model_id: merged.model_id,
    base_url: merged.base_url,
    api_key: apiKeyToStore ?? existingRow.api_key,
    enabled: merged.enabled,
  };

  const validation = validateProviderConfigInput(toValidate);
  if (!validation.ok) {
    return NextResponse.json({ error: 'Validation failed.', details: validation.errors }, { status: 400 });
  }

  const updates: Record<string, unknown> = {
    provider: String(merged.provider).trim(),
    name: String(merged.name).trim(),
    model_id: String(merged.model_id).trim(),
    base_url: String(merged.base_url).trim(),
    enabled: Boolean(merged.enabled),
  };
  if (apiKeyToStore !== undefined) {
    updates.api_key = apiKeyToStore;
  }
  // If api_key should be explicitly cleared, allow body.api_key === null to clear
  if (body.api_key === null || (body as Record<string, unknown>).apiKey === null) {
    updates.api_key = null;
  }

  const { data, error } = await supabase
    .from('ai_provider_configs')
    .update(updates)
    .eq('id', params.id)
    .select('*')
    .single();

  if (error) {
    console.error('[admin/ai-providers] PATCH failed:', error.message);
    return NextResponse.json({ error: 'Failed to update provider configuration.' }, { status: 500 });
  }

  return NextResponse.json({ provider: maskProviderConfig(data as ProviderConfig) });
}

export async function DELETE(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  if (!isValidUuid(params.id)) {
    return NextResponse.json({ error: 'Invalid provider ID.' }, { status: 400 });
  }

  const limited = await rateLimit({
    request: req,
    namespace: 'admin-ai-providers-write',
    limit: 30,
    windowMs: 60_000,
    userId: guard.user?.id ?? null,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from('ai_provider_configs')
    .delete()
    .eq('id', params.id);

  if (error) {
    console.error('[admin/ai-providers] DELETE failed:', error.message);
    return NextResponse.json({ error: 'Failed to delete provider configuration.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
